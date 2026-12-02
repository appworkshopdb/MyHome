// core/lib/dayPlan.js
// Baut aus den bereits geladenen Hub-Daten den Tagesplan. Reine Funktion,
// kein Netzwerk. Der Tagesplan im Hub zeigt nur die Termine (`events`); Training,
// Gewohnheiten und Zahlungen berechnet die Funktion weiter, weil die Hub-Kacheln
// (z. B. TrainingTile) sie brauchen.
//
// Datumsvergleiche per String (YYYY-MM-DD, lokal) — kein toISOString().

import { isDone, todayStr } from './habitsStore.js';

export function sportLabel(w) {
  if (w.is_rest) return 'Restday';
  if (w.title) return w.title;
  if (!w.type_key || w.type_key === 'sonstiges') return 'Training';
  const last = w.type_key.split('.').pop();
  return last.charAt(0).toUpperCase() + last.slice(1);
}

// Aus dem Kalender kommen nur Google-Termine in den Plan. Aufgaben haben ihre
// eigene Hub-Karte, Training einen eigenen Block — sonst stünde alles doppelt da.
function plainEvents(events) {
  return (events ?? [])
    .filter((e) => e.source_module === 'google')
    .map((e) => ({ id: e.id, title: e.title, time: e.event_time ? e.event_time.slice(0, 5) : null }));
}

export function buildDayPlan({ habits = [], habEntries = [], workouts = [], events = [], openPosten = [], today = todayStr() }) {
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

  const eventItems = plainEvents(events).sort((a, b) => (a.time ?? '').localeCompare(b.time ?? ''));
  // Offene Posten gehören nur dann in den Tagesplan, wenn ihnen ein
  // Fälligkeitsdatum gesetzt ist und es heute erreicht (oder überschritten)
  // ist — "irgendwie offen im Monat" ist kein Tagesthema.
  const postenItems = openPosten
    .filter((p) => !p.paid && p.due_date && p.due_date <= today)
    .map((p) => ({ id: p.id, title: p.name, amount: Number(p.amount || 0), overdue: p.due_date < today }))
    .sort((a, b) => (b.overdue - a.overdue) || (b.amount - a.amount));

  const all = [...workoutItems, ...habitItems];
  return {
    events: eventItems,
    workouts: workoutItems,
    restDay,
    habits: habitItems,
    posten: postenItems,
    total: all.length,
    done: all.filter((i) => i.done).length,
    isEmpty: all.length === 0 && eventItems.length === 0 && postenItems.length === 0 && !restDay,
  };
}
