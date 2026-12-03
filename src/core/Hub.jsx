import { useCallback, useEffect, useState } from 'react';
import { useAuth } from './lib/AuthContext';
import { getMonthSum } from './lib/measurementsData';
import { useHideAmounts } from './lib/privacyStore';
import EyeToggle from './components/EyeToggle';
import Money from './components/Money';
import { getSupabase } from './lib/supabaseClient';
import { getTodos, toggleTodo, deleteTodo } from './lib/todoData';
import { getCalendarEvents, setEventDone } from './lib/calendarData';
import { loadGarage } from './lib/vehiclesData';
import { garageSummary, DEADLINE_KINDS } from './lib/vehiclesLogic';
import { getGoogleCalendars } from './lib/googleCalendar';
import { GOOGLE_FALLBACK_COLOR } from './lib/calendarUtils';
import { buildDayPlan, setWorkoutDone, setEntryPaid } from './lib/dayPlan';
import { useGamificationStore } from './lib/gamificationStore.js';
import { openAmount, isOpenExpense } from './lib/paymentParts';
import { loadAvailable } from './lib/finAvailable';
import { HUB_CACHE_KEY } from './lib/hubCache';
import { DayPlanSection, NutritionBlock } from './components/DayPlan';
import { HabitTile, TrainingTile } from './components/HubTiles';
import { loadNutritionDay } from './lib/nutritionDay';
import ModuleTopBar from './components/ModuleTopBar';
import AvailableCard from './components/AvailableCard';
import AreaList from './components/AreaList';
import AreaRow from './components/AreaRow';
import TodoSheet from './components/TodoSheet';
import SwipeRow from './components/SwipeRow';
import HubCalendar from './components/HubCalendar'; // ⚠️ von bereich 'kalender' abgelöst durch CalendarView (Tag/Woche/Monat) — Datei bewusst nicht gelöscht, falls die Wochenstreifen-Optik nochmal gebraucht wird (analog ModuleTabs.jsx)
import CalendarView from './components/CalendarView';
import { fb } from './lib/feedback';
import { syncActivePlan } from './lib/sportPlanSync.js';
import { useHabitsStore, loadHabitsData, toggleHabitOn, getDueToday, isDone, todayStr as habTodayStr } from './lib/habitsStore.js';
import { awardPoints } from './lib/gamificationData.js';
import { optimisticUpdate, refreshStore } from './lib/gamificationStore.js';
import Icon from './components/Icon';

// NEU (UMBAU-PLAN.md Schritt 10): der Hub folgt jetzt derselben Struktur
// wie die fünf Module — Fokuskarte mit dem Jetzt-Zustand, ein bis zwei
// helle Karten, alles Weitere auf eigenen Screens. Auf die Hauptansicht
// passt damit ohne Scrollen: Begrüßung, Saldo-Fokuskarte, "Heute" mit
// zwei Kacheln, "Aufgaben" mit den drei nächsten Punkten.
//
// Verschoben statt entfernt:
//   HubCalendar                → Bereich "Kalender"     (über "Kalender ›")
//   abhakbare Habit-Liste      → Tagesplan; Kachel "Gewohnheiten" öffnet direkt das Modul
//   Todo-Filterchips + Liste   → Bereich "Aufgaben"     (über "Alle N ›")
//   vollständige offene Posten → Finanzen, #/finance/offen (Pille "Ansehen")
//
// Die Bereiche laufen NICHT über den Hash: der Hub ist in useRoute.js die
// Route ohne Modul-Id (#/), ein "#/hub/aufgaben" gäbe es dort nicht und
// würde außerdem den aktiven Punkt der Bottom-Nav verwirren. Sie liegen
// deshalb als lokaler `bereich`-Zustand vor — dasselbe Muster, mit dem
// ShoppingModule seine Artikelansicht öffnet.
//
// Habit-Abhaken und Todo-Toggle inklusive awardPoints() bleiben in dieser
// Datei: laut Gamification.md ist der Hub die einzige Stelle, die für
// Gewohnheiten und ToDos Punkte vergibt (die Modul-Chats verdrahten
// awardPoints erst noch). Sie sind nur woanders gerendert.
//
// Der Hub rendert seit diesem Schritt seine eigene ModuleTopBar — sonst
// könnte er auf einem Bereich keinen Zurück-Pfeil zeigen. App.jsx rendert
// die globale TopBar deshalb nur noch für die Profilseite.

// v4: Struktur geändert — openPosten ist jetzt die vollständige Liste
// offener Ausgaben statt der auf drei begrenzten Fixkosten, damit die
// Zahl in der Fokuskarte zu der in Finanzen passt. Ein alter v3-Eintrag
// würde dort eine zu kleine Zahl zeigen, deshalb neuer Schlüssel.
// v5: openPosten enthält zusätzlich due_date (Tagesplan zeigt nur Posten
// mit Fälligkeit heute/überfällig) — v4-Einträge hätten kein Datum.
// v6: openPosten-amount ist jetzt der noch offene Teil (nicht der Gesamtbetrag).
const CACHE_KEY = HUB_CACHE_KEY; // Schlüssel/Version: core/lib/hubCache.js

// Älteres verwerfen: sonst zeigt der Hub am Monatsersten kurz den Saldo
// des Vormonats, und das fällt niemandem auf.
const CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

const BEREICH_TITEL = {
  aufgaben:     'Aufgaben',
  kalender:     'Diese Woche',
};

// Erledigte Aufgaben: die zuletzt erledigte steht oben, behalten werden nur die letzten 10;
// ältere werden gelöscht (Soft-Delete), sobald neue dazukommen.
const KEEP_DONE = 10;
const doneTime = (t) => (t.done_at ? Date.parse(t.done_at) || 0 : 0);
function doneNewestFirst(list) {
  return list.filter((t) => t.done).sort((a, b) => doneTime(b) - doneTime(a));
}
function splitDone(list) {
  const excess = doneNewestFirst(list).slice(KEEP_DONE);
  const ids = new Set(excess.map((t) => t.id));
  return { kept: list.filter((t) => !ids.has(t.id)), excess };
}

function formatDueDate(dueDateStr, todayStr) {
  if (!dueDateStr) return null;
  const diff = Math.round((new Date(dueDateStr) - new Date(todayStr)) / 86400000);
  if (diff < 0)  return '⚠ überfällig';
  if (diff === 0) return 'Heute';
  if (diff === 1) return 'Morgen';
  return new Date(dueDateStr).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' });
}

// Kurzform für die Statusspalte der Aufgaben-Karte auf der Übersicht
function todoStatus(todo, todayStr) {
  if (!todo.due_date) return todo.priority ? 'Wichtig' : null;
  if (todo.due_date < todayStr)   return 'überfällig';
  if (todo.due_date === todayStr) return 'Heute';
  return formatDueDate(todo.due_date, todayStr);
}

function greeting() {
  const h = new Date().getHours();
  if (h < 5)  return 'Gute Nacht';
  if (h < 11) return 'Guten Morgen';
  if (h < 18) return 'Guten Tag';
  return 'Guten Abend';
}

function readCache({ ignoreAge = false } = {}) {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!ignoreAge && data.savedAt) {
      if (Date.now() - new Date(data.savedAt).getTime() > CACHE_MAX_AGE_MS) return null;
    }
    return data;
  } catch { return null; }
}
function writeCache(data) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify({ ...data, savedAt: new Date().toISOString() })); } catch { /* egal */ }
}

async function loadTodaySport(session) {
  // Dauerplan: erst auffüllen, damit die Training-Kachel nie leer ist, wenn ein
  // Plan läuft (schlägt nie fehl, ohne Plan ein einziger kleiner Abruf).
  await syncActivePlan(session);
  const sb = getSupabase();
  // kein toISOString() für lokale Kalendertage — s. habitsStore.js localDateStr()
  const todayStr = habTodayStr();
  const { data, error } = await sb
    .from('spo_workouts')
    .select('id, type_key, title, duration_min, status, is_rest')
    .eq('occurred_on', todayStr)
    .is('deleted_at', null)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

// Offene Posten des laufenden Monats — dieselbe Abgrenzung wie im
// Finanzen-Modul ("nicht bezahlt, keine Einnahme"), damit Hub und
// Finanzen nicht zwei verschiedene Zahlen für dasselbe zeigen. Früher
// waren es nur Fixkosten/Sonstiges, begrenzt auf drei Zeilen — die
// vollständige Liste steht jetzt ohnehin unter #/finance/offen.
async function loadOpenPosten() {
  const sb = getSupabase();
  const now = new Date();
  const { data, error } = await sb
    .from('fin_entries')
    .select('id, name, amount, category, paid, due_date, payment, payments')
    .eq('year', now.getFullYear())
    .eq('month', now.getMonth() + 1)
    .eq('paid', false)
    .in('category', ['fixkosten', 'variable_kosten', 'sonstige_ausgaben'])
    .is('deleted_at', null);
  if (error) throw error;
  // Offen ist nur der noch nicht bezahlte Teil: bei geteilter Zahlung zählen
  // Bar-/Gutschein-/Sparschwein-Anteile nicht mit (core/lib/paymentParts.js).
  return (data ?? [])
    .filter(isOpenExpense)
    .map((e) => ({ id: e.id, name: e.name, amount: openAmount(e), category: e.category, paid: e.paid, due_date: e.due_date }))
    .sort((a, b) => b.amount - a.amount);
}

export default function Hub({ onOpenModule, hasWarnings }) {
  const { session } = useAuth();

  // Beim ersten Rendern gleich aus dem Cache füllen (stale-while-revalidate):
  // sichtbarer Hub sofort, frische Zahlen ersetzen ihn ein paar hundert
  // Millisekunden später. Nur wenn nichts Brauchbares im Cache liegt, wird
  // das Skelett gezeigt.
  const [initialCache] = useState(() => readCache());
  const [status, setStatus]       = useState(initialCache ? 'daten' : 'laedt');
  const [income, setIncome]       = useState(initialCache?.income ?? 0);
  const [expense, setExpense]     = useState(initialCache?.expense ?? 0);
  const [stand, setStand]       = useState(initialCache?.stand ?? null); // Verfügbar jetzt (core/lib/finAvailable.js)
  const [cacheZeit, setCacheZeit] = useState(null);

  // Welcher Bereich als Vollbild-Screen offen ist (null = Übersicht)
  const [bereich, setBereich] = useState(null);

  // Gemeinsamer Habits-Store — dieselben Daten wie im Habits-Modul.
  // Abhaken hier ist sofort im Modul sichtbar und umgekehrt.
  const { current_streak: streak } = useGamificationStore();
  const [hideAmounts, toggleHideAmounts] = useHideAmounts();
  const { habits: allHabits, entries: habEntries } = useHabitsStore();
  const habHabits = getDueToday(allHabits, habEntries);
  const habTotal  = habHabits.length;
  const habDone   = habHabits.filter(
    (h) => isDone(habEntries, h.id, habTodayStr(), h.target_count)
  ).length;

  const [todaySport, setTodaySport] = useState(initialCache?.todaySport ?? []);
  const [openPosten, setOpenPosten] = useState(initialCache?.openPosten ?? []);
  const [todos, setTodos]           = useState(initialCache?.todos ?? []);
  const [todoSheet, setTodoSheet]   = useState(false);
  const [editTodo, setEditTodo]     = useState(null);
  const [todoView, setTodoView]     = useState('alle');
  const [events, setEvents]         = useState([]);
  const [calColors, setCalColors]   = useState({}); // google_calendar_id → Farbe (Streifen an den Terminen im Tagesplan)
  const [calDetail, setCalDetail]   = useState(null); // Termin, dessen Detailansicht der Kalender beim Öffnen zeigt

  // Heutige Termine separat und fehlertolerant: ein Kalenderfehler darf
  // den Hub nicht in den Fehlerzustand schicken.
  // Beim Zurückkommen aus dem Kalender neu laden: dort können eigene Einträge entstanden sein.
  useEffect(() => {
    if (bereich !== null) return;
    const t = habTodayStr();
    getCalendarEvents(t, t).then((m) => setEvents(m[t] ?? [])).catch(() => {});
    getGoogleCalendars()
      .then((list) => setCalColors(Object.fromEntries(list.map((c) => [c.google_calendar_id, c.color || GOOGLE_FALLBACK_COLOR]))))
      .catch(() => {}); // ohne Liste bekommen die Termine die Ersatzfarbe
  }, [bereich]);

  // Fahrzeug-Kachel: schlechteste Frist (fehlertolerant, ohne Tabellen bleibt die Kachel beim Anlegen-Text)
  const [garage, setGarage] = useState(null);
  useEffect(() => {
    if (bereich !== null) return;
    loadGarage().then(setGarage).catch(() => setGarage(null));
  }, [bereich]);
  const vehSummary = garage && garage.vehicles.length > 0 ? garageSummary(garage.vehicles, garage.deadlines, garage.odometer) : null;
  const vehValue = !vehSummary ? 'Fahrzeug anlegen'
    : vehSummary.overdue > 0 ? `${vehSummary.overdue} überfällig`
    : vehSummary.next ? `${DEADLINE_KINDS[vehSummary.next.deadline.kind].label} ${vehSummary.next.st.short}`
    : vehSummary.tires > 0 ? 'Reifen wechseln?'
    : 'Alles in Ordnung';

  // Termin im Tagesplan abhaken (Spalte calendar_events.done), optimistisch.
  async function handleToggleEvent(ev) {
    const next = !ev.done;
    const setDone = (v) => setEvents((prev) => prev.map((e) => (e.id === ev.id ? { ...e, done: v } : e)));
    setDone(next);
    if (next) fb.todoCheck();
    try { await setEventDone(ev.id, next); }
    catch (e) { console.error('[Hub] Termin abhaken fehlgeschlagen:', e); setDone(!next); }
  }

  // "Bearbeiten" am Termin: Kalender öffnen, direkt mit der Detailansicht des Eintrags.
  function openEventInCalendar(ev) {
    setCalDetail(ev);
    setBereich('kalender');
  }

  // Ernährungsstand von heute (Tagesplan). Fehlertolerant wie die Termine: bei
  // einem Fehler (z. B. Tabelle noch nicht migriert) fehlt nur der Block.
  // Neu laden, wenn die App wieder in den Vordergrund kommt — gegessen wird
  // zwischendurch, der Hub bleibt oft lange offen.
  const [nutrition, setNutrition] = useState(null);
  useEffect(() => {
    let aktiv = true;
    const lade = () => {
      loadNutritionDay(session)
        .then((d) => { if (aktiv) setNutrition(d); })
        .catch(() => { if (aktiv) setNutrition(null); });
    };
    lade();
    const onVisible = () => { if (document.visibilityState === 'visible') lade(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { aktiv = false; document.removeEventListener('visibilitychange', onVisible); };
  }, [session]);

  const load = useCallback(async (opts = {}) => {
    // Beim Hintergrund-Aktualisieren bleibt der gecachte Stand stehen —
    // sonst würde der sichtbare Hub kurz durch das Skelett ersetzt, was
    // schlechter aussieht als vorher.
    if (!opts.imHintergrund) setStatus('laedt');
    const now = new Date();
    try {
      const [inc, exp, , sport, posten, todoList, verfuegbar] = await Promise.all([
        getMonthSum(session, 'finance.income',  now.getFullYear(), now.getMonth() + 1),
        getMonthSum(session, 'finance.expense', now.getFullYear(), now.getMonth() + 1),
        // Habits kommen aus dem gemeinsamen Store (force = frischer Stand)
        loadHabitsData({ force: true }).catch(() => null),
        loadTodaySport(session),
        loadOpenPosten(),
        getTodos(session),
        loadAvailable(session, habTodayStr()).catch(() => null),
      ]);
      setStand(verfuegbar);
      setIncome(inc);
      setExpense(exp);
      setTodaySport(sport);
      setOpenPosten(posten);
      const { kept: todosKept, excess: todosAlt } = splitDone(todoList);
      todosAlt.forEach((t) => deleteTodo(t.id).catch(() => {}));
      setTodos(todosKept);
      writeCache({ income: inc, expense: exp, stand: verfuegbar, todaySport: sport, openPosten: posten, todos: todosKept });
      setCacheZeit(null);
      setStatus(inc > 0 || exp > 0 || sport.length > 0 || todoList.length > 0 ? 'daten' : 'leer');
    } catch (e) {
      console.error('[Hub] Laden fehlgeschlagen:', e);
      // Mit gecachtem Stand auf dem Schirm ist ein Fehlerscreen die falsche
      // Antwort — dann bleibt das Bild stehen und bekommt oben nur einen
      // Hinweis, dass es nicht der aktuelle Stand ist.
      if (opts.imHintergrund) {
        setCacheZeit(initialCache?.savedAt ?? null);
        setStatus('veraltet');
      } else {
        setStatus('fehler');
      }
    }
  }, [session, initialCache]);

  useEffect(() => {
    let aktiv = true;
    load({ imHintergrund: Boolean(initialCache) }).catch(() => {
      if (aktiv) setStatus(initialCache ? 'veraltet' : 'fehler');
    });
    return () => { aktiv = false; };
  }, [load]);

  function letztenStandAnsehen() {
    const cached = readCache({ ignoreAge: true });
    if (!cached) return;
    setIncome(cached.income ?? 0);
    setExpense(cached.expense ?? 0);
    setStand(cached.stand ?? null);
    setTodaySport(cached.todaySport ?? []);
    setOpenPosten(cached.openPosten ?? []);
    setTodos(cached.todos ?? []);
    setCacheZeit(cached.savedAt);
    setStatus('veraltet');
  }

  const monatsname = new Date().toLocaleDateString('de-DE', { month: 'long' });
  const datumLang  = new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });

  // ── Habit-Toggle ──
  // Läuft über den gemeinsamen Store — das Habits-Modul sieht die
  // Änderung sofort, ohne Reload.
  async function handleToggleHabit(habit) {
    const wasDone = isDone(habEntries, habit.id, habTodayStr(), habit.target_count);
    try {
      await toggleHabitOn(habit);
      // Feedback nur beim Abhaken, nicht beim Rückgängigmachen
      if (!wasDone) {
        if (habDone + 1 === habTotal) fb.habitAllDone();
        else                          fb.habitCheck();

        // ── Gamification ──
        // habit_check: 5 Punkte, max 8x täglich, Dedup über entity_id=habit.id
        awardPoints('habit_check', habit.id)
          .then((result) => {
            if (result.awarded) {
              optimisticUpdate(result);
              refreshStore();
              // Bonus wenn alle Habits des Tages erledigt
              if (habDone + 1 === habTotal) {
                awardPoints('habit_all_done_bonus', `bonus_${habTodayStr()}`)
                  .then((r) => { if (r.awarded) { optimisticUpdate(r); refreshStore(); } })
                  .catch(() => {});
              }
            }
          })
          .catch(() => {}); // Gamification-Fehler nie die Haupt-Funktion blockieren
      }
    } catch (e) {
      console.error('[Hub] Habit-Toggle fehlgeschlagen:', e);
    }
  }

  // ── Todo-Handler ──
  async function handleToggleTodo(id, currentDone) {
    const next = !currentDone;
    const updatedTodos = todos.map((t) => t.id === id ? { ...t, done: next, done_at: next ? new Date().toISOString() : null } : t);
    const { kept, excess } = splitDone(updatedTodos);
    setTodos(kept);
    excess.forEach((t) => deleteTodo(t.id).catch(() => {}));
    if (!currentDone) {
      const offeneNachToggle = updatedTodos.filter((t) => !t.done);
      if (offeneNachToggle.length === 0) {
        fb.todoAllDone(); // ziel_erreicht.mp3 — alle erledigt
      } else {
        fb.todoCheck();   // click.mp3 — einzelnes ToDo
      }

      // ── Gamification ──
      // todo_check: 5 Punkte, max 8x täglich, Dedup über entity_id=todo.id
      awardPoints('todo_check', id)
        .then((result) => {
          if (result.awarded) {
            optimisticUpdate(result);
            refreshStore();
          }
        })
        .catch(() => {}); // Gamification-Fehler nie die Haupt-Funktion blockieren
    }
    try { await toggleTodo(id, next); }
    catch { setTodos((prev) => prev.map((t) => t.id === id ? { ...t, done: currentDone } : t)); }
  }

  // Training abhaken — gleiche Zeile wie im Sport-Modul (spo_workouts.status)
  async function handleToggleWorkout(workout) {
    const wirdErledigt = workout.status !== 'done';
    const setStatus_ = (st) => setTodaySport((prev) => prev.map((w) => w.id === workout.id ? { ...w, status: st } : w));
    setStatus_(wirdErledigt ? 'done' : 'planned');
    try {
      await setWorkoutDone(workout.id, wirdErledigt);
      if (wirdErledigt) fb.workoutDone();
    } catch (e) {
      console.error('[Hub] Training-Toggle fehlgeschlagen:', e);
      setStatus_(workout.status);
    }
  }

  // Posten im Tagesplan als bezahlt abhaken — verschwindet damit auch aus
  // Fokuskarte (offene Posten) und Finanzen-Liste "offen".
  async function handlePayPosten(id) {
    const vorher = openPosten;
    const neu = openPosten.filter((p) => p.id !== id);
    setOpenPosten(neu);
    fb.todoCheck();
    try {
      await setEntryPaid(id, true);
      writeCache({ income, expense, stand, todaySport, openPosten: neu, todos });
      // bezahlt ändert "Verfügbar jetzt" und die offenen Zahlungen
      loadAvailable(session, habTodayStr()).then(setStand).catch(() => {});
    } catch (e) {
      console.error('[Hub] Posten als bezahlt markieren fehlgeschlagen:', e);
      setOpenPosten(vorher);
    }
  }


  // Wisch-Knöpfe einer Aufgabe: Bearbeiten (TodoSheet), Erledigt / Wiederherstellen, Löschen.
  // Der zweite Wisch löst Erledigt aus (nicht Löschen).
  function todoActions(todo) {
    return [
      { key: 'edit', icon: 'edit', label: `${todo.title} bearbeiten`, onPress: () => openEditTodo(todo) },
      { key: 'ok', tone: 'ok', icon: todo.done ? 'restore' : 'check',
        label: todo.done ? `${todo.title} wiederherstellen` : `${todo.title} als erledigt markieren`,
        onPress: () => handleToggleTodo(todo.id, todo.done) },
      { key: 'del', tone: 'danger', icon: 'trash', label: `${todo.title} löschen`, onPress: () => handleDeleteTodo(todo.id) },
    ];
  }

  async function handleDeleteTodo(id) {
    setTodos((prev) => prev.filter((t) => t.id !== id));
    try { await deleteTodo(id); }
    catch { const all = await getTodos(session); setTodos(all); }
  }

  function openNewTodo() { setEditTodo(null); setTodoSheet(true); }
  function openEditTodo(todo) { setEditTodo(todo); setTodoSheet(true); }

  function handleTodoSaved(saved) {
    setTodos((prev) => {
      const exists = prev.find((t) => t.id === saved.id);
      if (exists) return prev.map((t) => t.id === saved.id ? saved : t);
      return [...prev, saved].sort((a, b) => {
        if (!a.due_date && !b.due_date) return 0;
        if (!a.due_date) return 1;
        if (!b.due_date) return -1;
        const dateDiff = a.due_date.localeCompare(b.due_date);
        if (dateDiff !== 0) return dateDiff;
        return b.priority - a.priority;
      });
    });
  }

  // kein toISOString() für lokale Kalendertage — s. habitsStore.js localDateStr()
  const todayStr = habTodayStr();
  const todosHeute = todos.filter((t) => !t.done && (
    (t.due_date && t.due_date <= todayStr) ||
    (!t.due_date && t.priority)
  ));
  const todosAlle     = todos.filter((t) => !t.done);
  const todosWichtig  = todos.filter((t) => !t.done && t.priority);
  const todosErledigt = doneNewestFirst(todos);
  const visibleTodos =
    todoView === 'heute'    ? todosHeute   :
    todoView === 'wichtig'  ? todosWichtig :
    todoView === 'erledigt' ? todosErledigt :
    todosAlle;

  // Die drei nächsten Punkte für die Übersicht: fällig zuerst (frühestes
  // Datum vorn), bei gleichem Datum wichtige zuerst, Undatiertes zuletzt.
  const naechsteTodos = todosAlle.slice().sort((a, b) => {
    const da = a.due_date ?? '9999-99-99';
    const db = b.due_date ?? '9999-99-99';
    if (da !== db) return da.localeCompare(db);
    return (b.priority ? 1 : 0) - (a.priority ? 1 : 0);
  }).slice(0, 3);


  const dayPlan = buildDayPlan({
    habits: habHabits, habEntries, workouts: todaySport, events, calColors, openPosten, today: todayStr,
  });

  // ---- Ladestate ----
  if (status === 'laedt') {
    return (
      <>
        <ModuleTopBar hasWarnings={hasWarnings} status />
        <div className="hub with-topbar-space">
          <div className="hub-skeleton-block" style={{ width: 168, height: 24 }} />
          <div className="hub-skeleton-block" style={{ width: 132, height: 11, marginTop: 8 }} />
          <div className="hub-skeleton-block" style={{ width: '100%', height: 150, marginTop: 18, borderRadius: 18 }} />
          <div style={{ display: 'flex', gap: 12, marginTop: 22 }}>
            <div className="hub-skeleton-block" style={{ flex: 1, height: 86, borderRadius: 18 }} />
            <div className="hub-skeleton-block" style={{ flex: 1, height: 86, borderRadius: 18 }} />
          </div>
          <div className="hub-skeleton-block" style={{ width: '100%', height: 156, marginTop: 22, borderRadius: 18 }} />
        </div>
      </>
    );
  }

  // ---- Fehlerstate ----
  if (status === 'fehler') {
    return (
      <>
        <ModuleTopBar hasWarnings={hasWarnings} status />
        <div className="hub with-topbar-space">
          <div className="hub-error">
            <div className="hub-error-headline">{monatsname} lässt sich gerade nicht laden.</div>
            <p className="hub-error-sub">Keine Verbindung zur Datenbank. Deine Daten sind da — sie kommen hier nur nicht an.</p>
            <div className="auth-actions" style={{ marginTop: 20 }}>
              <button className="btn btn-primary btn-block" onClick={load}>Nochmal versuchen</button>
              {readCache({ ignoreAge: true }) && (
                <button className="btn-outline-block" onClick={letztenStandAnsehen}>Letzten Stand ansehen</button>
              )}
            </div>
            <div className="hub-empty-note" style={{ marginTop: 18 }}>
              Liegt&apos;s am Gerät? Prüf kurz die Internetverbindung — an den Daten selbst hat sich nichts geändert.
            </div>
          </div>
        </div>
      </>
    );
  }

  // ── Bereich: Kalender (Tag/Woche/Monat, inkl. Google-Kalender-Termine) ──
  if (bereich === 'kalender') {
    return (
      <>
        <ModuleTopBar onBack={() => { setBereich(null); setCalDetail(null); }} title={BEREICH_TITEL.kalender} hasWarnings={hasWarnings} />
        <div className="hub with-topbar-space">
          <CalendarView session={session} initialDetail={calDetail} todos={todos} onToggleTodo={handleToggleTodo} onEditTodo={openEditTodo} />
        </div>

        {todoSheet && (
          <TodoSheet
            onClose={() => setTodoSheet(false)}
            onSaved={handleTodoSaved}
            editTodo={editTodo}
          />
        )}
      </>
    );
  }

  // ── Bereich: Aufgaben (Filterchips + vollständige Liste) ────────
  if (bereich === 'aufgaben') {
    return (
      <>
        <ModuleTopBar onBack={() => setBereich(null)} title={BEREICH_TITEL.aufgaben} hasWarnings={hasWarnings} />
        <div className="hub with-topbar-space">
          <div className="hub-todo-chips">
            {[
              { key: 'alle',     label: 'Alle',     count: todosAlle.length     },
              { key: 'heute',    label: 'Heute',    count: todosHeute.length    },
              { key: 'wichtig',  label: 'Wichtig',  count: todosWichtig.length  },
              { key: 'erledigt', label: 'Erledigt', count: todosErledigt.length },
            ].map(({ key, label, count }) => (
              <button
                key={key}
                className={`hub-todo-chip${todoView === key ? ' active' : ''}`}
                onClick={() => setTodoView(key)}
              >
                {label}
                {count > 0 && (
                  <span className="hub-todo-chip-badge">{count}</span>
                )}
              </button>
            ))}
          </div>

          <button className="hub-todo-add-bar" onClick={openNewTodo}>
            <span className="hub-todo-add-plus"><Icon name="plus" size={null} className="glyph" /></span>
            <span>Neue Aufgabe</span>
          </button>

          {todoView !== 'erledigt' && visibleTodos.length === 0 && (
            <div className="hub-todo-empty">
              {todoView === 'heute'   ? 'Nichts für heute — gut so.' :
               todoView === 'wichtig' ? 'Keine wichtigen Aufgaben.' :
               'Keine offenen Aufgaben.'}
            </div>
          )}

          {todoView !== 'erledigt' && (
            <div className="hub-todo-list">
              {visibleTodos.map((todo) => (
                <SwipeRow key={todo.id} rowClassName="hub-todo-row" actions={todoActions(todo)} commit="ok">
                  <button
                    className={`hub-todo-check ${todo.done ? 'checked' : ''}`}
                    onClick={() => handleToggleTodo(todo.id, todo.done)}
                    aria-label="Erledigt"
                  />
                  <div className="hub-todo-content" onClick={() => openEditTodo(todo)}>
                    <span className={`hub-todo-title ${todo.priority ? 'important' : ''}`}>
                      {todo.title}
                      {todo.priority && <span className="hub-todo-prio">!</span>}
                    </span>
                    {(todo.due_date || todo.note) && (
                      <span className="hub-todo-meta">
                        {todo.due_date && formatDueDate(todo.due_date, todayStr)}
                        {todo.due_date && todo.note && ' · '}
                        {todo.note}
                      </span>
                    )}
                  </div>
                </SwipeRow>
              ))}
            </div>
          )}

          {todoView === 'erledigt' && (
            <div className="hub-todo-list">
              {todosErledigt.length === 0 ? (
                <div className="hub-todo-empty">Noch nichts erledigt.</div>
              ) : (
                todosErledigt.map((todo) => (
                  <SwipeRow key={todo.id} rowClassName="hub-todo-row done" actions={todoActions(todo)} commit="ok">
                    <button
                      className="hub-todo-check checked"
                      onClick={() => handleToggleTodo(todo.id, todo.done)}
                      aria-label="Wiederherstellen"
                    />
                    <div className="hub-todo-content" onClick={() => openEditTodo(todo)}>
                      <span className="hub-todo-title done">{todo.title}</span>
                      {todo.due_date && (
                        <span className="hub-todo-meta">{formatDueDate(todo.due_date, todayStr)}</span>
                      )}
                    </div>
                  </SwipeRow>
                ))
              )}
            </div>
          )}
        </div>

        {todoSheet && (
          <TodoSheet
            onClose={() => setTodoSheet(false)}
            onSaved={handleTodoSaved}
            editTodo={editTodo}
          />
        )}
      </>
    );
  }

  // ── Übersicht ───────────────────────────────────────────────────
  return (
    <>
      <ModuleTopBar hasWarnings={hasWarnings} status />
      <div className="hub with-topbar-space">
        {status === 'veraltet' && (
          <div className="hub-stale-bar">
            <span className="hub-stale-dot" />
            <span>Stand von {cacheZeit ? new Date(cacheZeit).toLocaleString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '—'} — gerade nicht aktualisierbar</span>
            <button className="hub-stale-login" onClick={() => load()}>Neu laden</button>
          </div>
        )}

        {/* 'leer' (noch keine Daten) zeigt bewusst dieselbe Übersicht: der Einstieg läuft über die Modul-Tutorials (ModuleTutorial.jsx), nicht über einen Leerzustand. */}
        {(status === 'daten' || status === 'veraltet' || status === 'leer') && (
          <>
            <h1 className="overview-page-title">{greeting()}</h1>
            <div className="hub-date">{datumLang}</div>

            {/* Tagesplan — ganz oben, immer sichtbar */}
            <section className="page-section">
              <DayPlanSection
                plan={dayPlan}
                onToggleWorkout={handleToggleWorkout}
                onToggleHabit={handleToggleHabit}
                onPayPosten={handlePayPosten}
                onToggleEvent={handleToggleEvent}
                onEditEvent={openEventInCalendar}
                onOpenFinance={() => onOpenModule('finance/offen')}
                hideAmounts={hideAmounts}
              />
            </section>

            {/* Saldo (Kachel, links hoch) + Gewohnheiten + Training */}
            <div className="hub-grid">
              <AvailableCard
                className="hub-saldo"
                stand={stand}
                loading={status === 'laedt'}
                hide={hideAmounts}
                right={<EyeToggle hidden={hideAmounts} onToggle={toggleHideAmounts} />}
                onOpenPosten={() => onOpenModule('finance/offen')}
              />
              <HabitTile done={habDone} total={habTotal} streak={streak} onPress={() => onOpenModule('habits')} />
              <TrainingTile
                workout={dayPlan.workouts[0] ?? null}
                rest={dayPlan.restDay}
                onPress={() => onOpenModule('sport')}
              />
            </div>

            {/* Ernährung — Tagesstand als eigener Block */}
            {nutrition && (
              <section className="page-section">
                <NutritionBlock data={nutrition} onOpen={onOpenModule} />
              </section>
            )}

            {/* Aufgaben — die drei nächsten Punkte, direkt abhakbar */}
            <section className="page-section">
              <div className="hub-task-card">
                <div className="hub-task-head">
                  <h2 className="hub-task-label">Aufgaben</h2>
                  {todosAlle.length > 0 && (
                    <button className="hub-task-all" onClick={() => setBereich('aufgaben')}>Alle {todosAlle.length} <Icon name="open" size={null} className="glyph" /></button>
                  )}
                </div>
                {naechsteTodos.length === 0 && (
                  <div className="hub-task-empty">Keine offenen Aufgaben.</div>
                )}
                {naechsteTodos.map((todo) => {
                  const label = todoStatus(todo, todayStr);
                  const kritisch = Boolean(todo.due_date && todo.due_date < todayStr);
                  return (
                    <SwipeRow key={todo.id} rowClassName="hub-task-row" actions={todoActions(todo)} commit="ok">
                      <button
                        className="hub-task-check"
                        onClick={() => handleToggleTodo(todo.id, todo.done)}
                        aria-label="Erledigt"
                      />
                      <span className="hub-task-title" onClick={() => openEditTodo(todo)}>
                        {todo.title}
                      </span>
                      {label && (
                        <span className={`hub-task-status ${kritisch ? 'hub-task-status--critical' : ''}`}>
                          {label}
                        </span>
                      )}
                    </SwipeRow>
                  );
                })}
                <button className="hub-task-row hub-task-add" onClick={openNewTodo}>
                  <span className="hub-task-add-plus"><Icon name="plus" size={null} className="glyph" /></span>
                  <span className="hub-task-title">Neue Aufgabe</span>
                </button>
              </div>
            </section>

            {/* Kalender (Tag/Woche/Monat, inkl. Google-Kalender falls verbunden) und
                Statistiken (Auswahl Wochen-/Monatsüberblick, eigene Route #/statistiken,
                damit die Rückblick-Pushes direkt verlinken können). */}
            <section className="page-section">
              <AreaList variant="tiles">
                <AreaRow label="Kalender" icon="calendar" value="Alle Termine ansehen" onPress={() => setBereich('kalender')} />
                <AreaRow label="Statistiken" icon="chart" value="Wochen- und Monatsüberblick" onPress={() => onOpenModule('statistiken')} />
                <AreaRow label="Fahrzeuge" icon="vehicles" family="car" value={vehValue} tone={vehSummary?.overdue > 0 ? 'critical' : vehSummary?.soon > 0 ? 'caution' : 'neutral'} onPress={() => onOpenModule('vehicles')} />
              </AreaList>
            </section>
          </>
        )}
      </div>

      {todoSheet && (
        <TodoSheet
          onClose={() => setTodoSheet(false)}
          onSaved={handleTodoSaved}
          editTodo={editTodo}
        />
      )}
    </>
  );
}
