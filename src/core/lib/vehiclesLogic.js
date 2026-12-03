// src/core/lib/vehiclesLogic.js
// Reine Rechenlogik der Fahrzeuge (ohne Datenbank): Fristen-Ampel, Kilometer-
// Hochrechnung, Verbrauch, Kosten. Liegt in core/lib, weil auch der Hub (Kachel,
// Tagesplan) die Ampel braucht. Alle Daten LOKAL (nie toISOString für Kalendertage).

export const FUEL_OPTIONS = [
  'Benzin', 'Diesel', 'Elektro', 'Hybrid', 'Hybrid (Diesel)', 'Hybrid (Benzin)',
  'Plug-in-Hybrid', 'Autogas', 'Wasserstoff',
];
// Elektrisch: Laden statt Tanken, kWh statt Liter
export const isElectric = (fuel) => fuel === 'Elektro' || fuel === 'Plug-in-Hybrid';

// Die vier Fristen. months/km: Vorschlag beim Anlegen, danach frei änderbar.
export const DEADLINE_KINDS = {
  tuev:       { label: 'TÜV / HU',   icon: 'shield', months: 24, km: null },
  inspektion: { label: 'Inspektion', icon: 'wrench', months: 12, km: 15000 },
  oel:        { label: 'Ölwechsel',  icon: 'drop',    months: 12, km: 15000 },
};
export const DEADLINE_ORDER = ['tuev', 'inspektion', 'oel'];

// Reifen: keine Frist, nur die aktuelle Reifenart. Winterreifen → ab 1. April Hinweis
// "Sommerreifen aufziehen?", Sommerreifen → ab 1. Oktober Hinweis "Winterreifen aufziehen?".
// Allwetterreifen: kein Hinweis. Die Reifenart ändert sich nur durch Tippen auf "Gewechselt".
export const TIRE_TYPES = [
  { value: 'sommer', label: 'Sommerreifen' },
  { value: 'winter', label: 'Winterreifen' },
  { value: 'allwetter', label: 'Allwetterreifen' },
];
export const tireLabel = (t) => TIRE_TYPES.find((x) => x.value === t)?.label || null;
export function tireHint(vehicle, today = todayIso()) {
  const month = Number(today.slice(5, 7));
  if (vehicle?.tire_type === 'winter' && month >= 4 && month <= 9) return { text: 'Sommerreifen aufziehen?', switchTo: 'sommer' };
  if (vehicle?.tire_type === 'sommer' && (month >= 10 || month <= 3)) return { text: 'Winterreifen aufziehen?', switchTo: 'winter' };
  return null;
}

export const LOG_KINDS = {
  tanken: 'Tanken', laden: 'Laden', tuev: 'TÜV / HU', inspektion: 'Inspektion',
  oel: 'Ölwechsel', reifen: 'Reifen', sonstiges: 'Sonstiges',
};

const pad = (n) => (n < 10 ? `0${n}` : String(n));
export const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayIso = () => isoOf(new Date());
export function parseIso(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}
export function daysBetween(fromIso, toIso) {
  const a = parseIso(fromIso); const b = parseIso(toIso);
  return Math.round((b - a) / 86400000);
}
// Monate addieren, Monatsende bleibt Monatsende (31.01. + 1 Monat = 28./29.02.)
export function addMonthsIso(iso, n) {
  const d = parseIso(iso);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return isoOf(d);
}

export const fmtKm = (n) => (n == null ? '–' : `${Math.round(n).toLocaleString('de-DE')} km`);
export const fmtEur = (n) => `${Number(n || 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
export const fmtEur0 = (n) => `${Math.round(Number(n || 0)).toLocaleString('de-DE')} €`;
export function fmtDateDe(iso) {
  if (!iso) return '';
  const d = parseIso(iso);
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
}
export function fmtMonthYear(iso) {
  if (!iso) return '';
  const d = parseIso(iso);
  return `${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

// ── Kilometer ────────────────────────────────────────────────
export function currentKm(rows) {
  let max = null;
  for (const r of rows || []) if (max === null || r.km > max) max = r.km;
  return max;
}
export function lastReading(rows) {
  let best = null;
  for (const r of rows || []) if (!best || r.read_date > best.read_date || (r.read_date === best.read_date && r.km > best.km)) best = r;
  return best;
}
// km pro Jahr aus dem Verlauf (mind. 2 Stände, mind. 30 Tage Abstand); sonst null
export function estimateKmPerYear(rows) {
  if (!rows || rows.length < 2) return null;
  const sorted = [...rows].sort((a, b) => (a.read_date < b.read_date ? -1 : 1));
  const first = sorted[0]; const last = sorted[sorted.length - 1];
  const days = daysBetween(first.read_date, last.read_date);
  if (days < 30 || last.km <= first.km) return null;
  return Math.round(((last.km - first.km) / days) * 365);
}

// ── Fristen: Ampel ───────────────────────────────────────────
// state: 'overdue' | 'soon' | 'ok' | 'none'. "bald" = 30 Tage oder 1.000 km.
export const SOON_DAYS = 30;
export const SOON_KM = 1000;
const STATE_RANK = { overdue: 0, soon: 1, ok: 2, none: 3 };

function plural(n, one, many) { return `${n} ${n === 1 ? one : many}`; }
function daysText(days) {
  if (days >= 60) return `in ${Math.round(days / 30.44)} Monaten`;
  if (days === 0) return 'heute';
  if (days === 1) return 'morgen';
  return `in ${days} Tagen`;
}
function overdueDaysText(days) {
  const n = Math.abs(days);
  if (n >= 60) return `seit ${Math.round(n / 30.44)} Monaten überfällig`;
  return `seit ${plural(n, 'Tag', 'Tagen')} überfällig`;
}

export function deadlineStatus(d, km, kmPerYear, today = todayIso()) {
  const hasDate = Boolean(d?.due_date);
  const hasKm = d?.due_km != null && km != null;
  if (!hasDate && !hasKm) return { state: 'none', short: 'Kein Termin', detail: '', progress: 0, daysLeft: null, kmLeft: null };

  const daysLeft = hasDate ? daysBetween(today, d.due_date) : null;
  const kmLeft = hasKm ? d.due_km - km : null;
  const perDay = (kmPerYear || 12000) / 365;

  const dateState = daysLeft == null ? 'ok' : daysLeft < 0 ? 'overdue' : daysLeft <= SOON_DAYS ? 'soon' : 'ok';
  const kmState = kmLeft == null ? 'ok' : kmLeft <= 0 ? 'overdue' : kmLeft <= SOON_KM ? 'soon' : 'ok';
  const state = STATE_RANK[dateState] <= STATE_RANK[kmState] ? dateState : kmState;

  // Was zählt: das, was zuerst eintritt (km in Tage umgerechnet)
  const kmDays = kmLeft == null ? Infinity : kmLeft / perDay;
  const dateDays = daysLeft == null ? Infinity : daysLeft;
  const byKm = kmDays < dateDays;

  let short;
  if (state === 'overdue') {
    short = byKm && kmState === 'overdue' ? `${Math.abs(kmLeft).toLocaleString('de-DE')} km drüber` : overdueDaysText(daysLeft ?? 0);
  } else {
    short = byKm ? `noch ${Math.max(0, kmLeft).toLocaleString('de-DE')} km` : daysText(daysLeft);
  }

  // Fortschritt = wie viel der Frist ist verbraucht (0..1)
  const totalDays = d.interval_months ? d.interval_months * 30.44 : 365;
  const totalKm = d.interval_km || 15000;
  const dateP = daysLeft == null ? 0 : 1 - daysLeft / totalDays;
  const kmP = kmLeft == null ? 0 : 1 - kmLeft / totalKm;
  const progress = Math.max(0, Math.min(1, state === 'overdue' ? 1 : Math.max(dateP, kmP)));

  const parts = [];
  if (hasDate) parts.push(d.due_date);
  if (d.due_km != null) parts.push(d.due_km);
  return { state, short, progress, daysLeft, kmLeft, byKm, urgencyDays: Math.min(dateDays, kmDays) };
}

// Frist nach dem Erledigen: nächster Termin aus Intervall (Monate) und/oder Kilometer
export function rollDeadline(d, doneDate, km) {
  let nextDate = d.interval_months ? addMonthsIso(doneDate, d.interval_months) : null;
  // TÜV/HU gilt bis Monatsende: der nächste Termin ist der letzte Tag des Monats
  if (nextDate && d.kind === 'tuev') { const t = parseIso(nextDate); nextDate = isoOf(new Date(t.getFullYear(), t.getMonth() + 1, 0)); }
  return {
    due_date: nextDate,
    due_km: d.interval_km && km != null ? km + d.interval_km : (d.interval_km ? null : d.due_km ?? null),
    last_done_date: doneDate,
  };
}

// ── Verbrauch und Kosten ─────────────────────────────────────
// Annahme: jede Tankung bis voll. Verbrauch = Menge ab der 2. Tankung / gefahrene km dazwischen.
export function avgConsumption(logs, kinds = ['tanken', 'laden']) {
  const rows = (logs || []).filter((l) => kinds.includes(l.kind) && l.km != null && l.amount != null)
    .sort((a, b) => a.km - b.km);
  if (rows.length < 2) return null;
  const km = rows[rows.length - 1].km - rows[0].km;
  if (km <= 0) return null;
  let amount = 0;
  for (let i = 1; i < rows.length; i++) amount += Number(rows[i].amount);
  return (amount / km) * 100;
}

export function yearCosts(logs, fixTemplates, year) {
  const inYear = (logs || []).filter((l) => l.log_date?.startsWith(String(year)));
  const fuel = inYear.filter((l) => l.kind === 'tanken' || l.kind === 'laden').reduce((s, l) => s + Number(l.cost || 0), 0);
  const service = inYear.filter((l) => !['tanken', 'laden', 'sonstiges', 'reifen'].includes(l.kind)).reduce((s, l) => s + Number(l.cost || 0), 0);
  const other = inYear.filter((l) => l.kind === 'sonstiges' || l.kind === 'reifen').reduce((s, l) => s + Number(l.cost || 0), 0);
  const fix = (fixTemplates || []).reduce((s, t) => s + yearlyAmount(t, year), 0);
  return { fuel, service, other, fix, total: fuel + service + other + fix };
}
export const INTERVAL_MONTHS = { monthly: 1, quarterly: 3, biannually: 6, annually: 12 };
// Jahresbetrag einer Fixkosten-Vorlage (Beginn/Ende des Jahres berücksichtigt)
export function yearlyAmount(t, year) {
  const per = INTERVAL_MONTHS[t.interval] || (t.quarterly ? 3 : 1);
  const startIdx = t.start_date ? parseIso(t.start_date).getFullYear() * 12 + parseIso(t.start_date).getMonth() : -Infinity;
  const endIdx = !t.is_open && t.end_date ? parseIso(t.end_date).getFullYear() * 12 + parseIso(t.end_date).getMonth() : Infinity;
  const from = Math.max(year * 12, startIdx);
  const to = Math.min(year * 12 + 11, endIdx);
  if (to < from) return 0;
  const months = to - from + 1;
  return (Number(t.amount) / per) * months;
}

// Kachel/Tagesplan: schlechteste Frist über alle Fahrzeuge
export function garageSummary(vehicles, deadlines, odometerByVehicle, today = todayIso()) {
  let overdue = 0; let soon = 0; let tires = 0; let next = null;
  for (const v of vehicles) {
    const rows = odometerByVehicle[v.id] || [];
    const km = currentKm(rows); const kpy = estimateKmPerYear(rows);
    if (tireHint(v, today)) tires++;
    for (const d of deadlines.filter((x) => x.vehicle_id === v.id && DEADLINE_KINDS[x.kind])) {
      const st = deadlineStatus(d, km, kpy, today);
      if (st.state === 'overdue') overdue++;
      else if (st.state === 'soon') soon++;
      if (st.state !== 'none' && (!next || st.urgencyDays < next.st.urgencyDays)) next = { vehicle: v, deadline: d, st };
    }
  }
  return { overdue, soon, tires, next };
}
