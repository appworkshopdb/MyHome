// core/lib/dayPlan.js
// Baut aus den bereits geladenen Hub-Daten den Tagesplan. Reine Funktion,
// kein Netzwerk — Abhaken läuft über die Handler im Hub (eine Wahrheit für
// Habits, Workouts und Zahlungen), der Plan zeigt nur deren Zustand.
//
// Datumsvergleiche per String (YYYY-MM-DD, lokal) — kein toISOString().

import { getSupabase } from './supabaseClient';
import { isDone, todayStr } from './habitsStore.js';
import { ownColorVar } from './calendarUtils.js';

// Gleiche Schreiboperation wie modules/sport/lib/spoData.setWorkoutStatus —
// hier dupliziert, weil core nicht aus modules importieren darf. Beide
// schreiben dieselbe Zeile in spo_workouts, das Sport-Modul sieht den
// Stand beim nächsten Laden (und umgekehrt der Hub beim Öffnen).
export async function setWorkoutDone(id, done) {
  const { error } = await getSupabase()
    .from('spo_workouts')
    .update({ status: done ? 'done' : 'planned', completed_at: done ? new Date().toISOString() : null })
    .eq('id', id);
  if (error) throw error;
}

// Posten im Tagesplan als bezahlt markieren — gleiche Zeile/Spalte wie
// finData.togglePaid im Finanzen-Modul (core darf nicht aus modules importieren).
export async function setEntryPaid(id, paid) {
  const { error } = await getSupabase().from('fin_entries').update({ paid }).eq('id', id);
  if (error) throw error;
}

export function sportLabel(w) {
  if (w.is_rest) return 'Restday';
  if (w.title) return w.title;
  if (!w.type_key || w.type_key === 'sonstiges') return 'Training';
  const last = w.type_key.split('.').pop();
  return last.charAt(0).toUpperCase() + last.slice(1);
}

// Aus dem Kalender kommen Google-Termine und eigene Einträge in den Plan. Aufgaben haben ihre
// eigene Hub-Karte, Training einen eigenen Block — sonst stünde alles doppelt da.
// `ev` ist die Kalenderzeile selbst (für "Bearbeiten" → Detailansicht im Kalender),
// `color` die Farbe (Google: Farbe des Kalenders, eigene Einträge: gewählte Farbe) für den Streifen links.
function plainEvents(events, calColors) {
  return (events ?? [])
    .filter((e) => e.source_module === 'google' || e.source_module === 'own')
    .map((e) => ({
      id: e.id, title: e.title, time: e.event_time ? e.event_time.slice(0, 5) : null,
      done: Boolean(e.done), color: e.source_module === 'own' ? ownColorVar(e.color) : (calColors[e.google_calendar_id] ?? null), ev: e,
    }));
}

export function buildDayPlan({ habits = [], habEntries = [], workouts = [], events = [], calColors = {}, openPosten = [], today = todayStr() }) {
  // Aufgaben (todos) stehen bewusst NICHT im Tagesplan — sie haben ihre eigene
  // Karte "Aufgaben" im Hub.
  const workoutItems = workouts
    .filter((w) => !w.is_rest)
    .map((w) => ({ id: w.id, title: sportLabel(w), done: w.status === 'done', minutes: w.duration_min ?? null, workout: w }));
  const restDay = workouts.some((w) => w.is_rest);

  const habitItems = habits.map((h) => ({
    id: h.id, title: h.name, icon: h.icon,
    done: isDone(habEntries, h.id, today, h.target_count), habit: h,
  }));

  const eventItems = plainEvents(events, calColors).sort((a, b) => (a.time ?? '').localeCompare(b.time ?? ''));
  // Offene Posten gehören nur dann in den Tagesplan, wenn ihnen ein
  // Fälligkeitsdatum gesetzt ist und es heute erreicht (oder überschritten)
  // ist — "irgendwie offen im Monat" ist kein Tagesthema.
  const postenItems = openPosten
    .filter((p) => !p.paid && p.due_date && p.due_date <= today)
    .map((p) => ({ id: p.id, title: p.name, amount: Number(p.amount || 0), overdue: p.due_date < today }))
    .sort((a, b) => (b.overdue - a.overdue) || (b.amount - a.amount));

  const all = [...workoutItems, ...habitItems, ...eventItems];
  return {
    events: eventItems,
    workouts: workoutItems,
    restDay,
    habits: habitItems,
    posten: postenItems,
    total: all.length,
    done: all.filter((i) => i.done).length,
    isEmpty: all.length === 0 && postenItems.length === 0 && !restDay,
  };
}
