import Money from './Money';
import MacroDial, { hasMacroDial } from './MacroDial';
import Icon from './Icon';
import SwipeRow from './SwipeRow';
import MealIcon from './MealIcon';

// Tagesplan im Hub: DayPlanSection (der Plan selbst, abhakbar, immer sichtbar). Abhaken läuft über die
// Handler aus dem Hub — hier wird nur dargestellt.
//
// Aufbau: Kopf mit Ring, optional "Als Nächstes" (erstes offenes Training, mit
// "Erledigt"), darunter EINE Liste. Jede Zeile trägt einen Chip in der Farbfamilie
// ihres Bereichs (Training = Sport, Gewohnheit = Gewohnheiten, Zahlung = Finanzen,
// Termin/Aufgabe = neutral). Die Ernährung steht NICHT mehr in dieser Liste, sondern
// als eigener Block (NutritionBlock) darunter im Hub.

function Row({ done, onToggle, icon, title, sub, critical, family, tag }) {
  return (
    <div className={`dayplan-row ${done ? 'done' : ''}`}>
      <button className={`dayplan-check ${done ? 'checked' : ''}`} onClick={onToggle} aria-label={done ? 'Rückgängig' : 'Erledigt'}>
        {done && <Icon name="check" size={null} className="glyph" />}
      </button>
      {icon && <span className="dayplan-icon">{icon}</span>}
      <span className="dayplan-row-body">
        <span className="dayplan-row-title">{title}</span>
        {sub && <span className={`dayplan-sub ${critical ? 'critical' : ''}`}>{sub}</span>}
      </span>
      {tag && <span className={`dayplan-chip tone-${family}`}>{tag}</span>}
    </div>
  );
}

const fmtNum = (n) => Math.round(n).toLocaleString('de-DE');

// Ernährungsstand des Tages: kein Haken, zählt nicht bei "x / y erledigt".
// Ring und Mahlzeit-Marker antippen → Mahlzeiten (Verlauf + Eintragen), "Ernährung ›" → Modul;
// die vier Werte (MacroDial) wählen, was der Ring zeigt.
// Wird auch oben auf der Ernährungs-Seite gezeigt (label="Heute", hideOpen: der
// Link ins Modul entfällt dort, variant="hero": große Fokuskarte in Grün).
export function NutritionBlock({ data, onOpen, label = 'Ernährung', hideOpen = false, variant = 'tile' }) {
  const { kcal, goal, slots, count, hasEstimate, eaten, overKcal } = data;
  const approx = hasEstimate ? '≈ ' : '';
  const over = overKcal > 0;
  const openMeals = () => onOpen?.('nutrition/mahlzeiten');
  // Ring + vier Werte nur mit Tagesziel; sonst (kein Körperprofil) wie bisher eine Textzeile
  const dial = goal && hasMacroDial(data);

  let main = null;
  if (!dial) {
    if (!kcal) main = count > 0 ? <>{approx}{fmtNum(eaten.kcal)} <small>kcal gegessen</small></> : <>Noch nichts eingetragen</>;
    else if (over) main = <>{approx}{fmtNum(overKcal)} kcal drüber</>;
    else main = <>Noch {hasEstimate ? '≈ ' : ''}{fmtNum(kcal.open)} <small>kcal offen</small></>;
  }
  const side = !dial && kcal ? `${approx}${fmtNum(kcal.eaten)} / ${fmtNum(kcal.goal)}` : null;

  return (
    <div className={`dp-nut tone-food dp-nut--${variant} ${over ? 'over' : ''}`}>
      <div className="dp-nut-head">
        <div className="dp-nut-label">{label}</div>
        {!hideOpen && <button className="dp-nut-open" onClick={() => onOpen?.('nutrition')}>Ernährung <Icon name="open" size={null} className="glyph" /></button>}
      </div>
      {dial ? (
        <MacroDial data={data} approx={hasEstimate} onOpenMeals={openMeals} />
      ) : (
        <button className="dp-nut-btn" onClick={openMeals}>
          <div className="dp-nut-top">
            <div className="dp-nut-text">
              <div className="dp-nut-main">{main}</div>
              {side && <div className="dp-nut-side">{side} <Icon name="open" size={null} className="glyph" /></div>}
            </div>
          </div>
        </button>
      )}
      <button className="dp-meals" onClick={openMeals} aria-label="Mahlzeiten öffnen">
        {slots.map((s) => (
          <span key={s.key} className={`dp-meal ${s.logged ? 'on' : ''} ${s.next ? 'next' : ''}`}>
            <span aria-hidden="true"><MealIcon type={s.key} size={18} /></span>
            <span className="dp-sr">{s.label}{s.logged ? ' eingetragen' : ''}</span>
            {s.logged && <span aria-hidden="true"><Icon name="check" size={null} className="glyph" /></span>}
          </span>
        ))}
      </button>
      {count === 0 && variant === 'hero' && <div className="dp-cta">＋ Mahlzeit eintragen</div>}
      {!goal && <div className="dp-hint">Trage im Körperprofil Größe, Gewicht und Alter ein, dann zeigt dir der Plan, wie viel noch offen ist.</div>}
      {hasEstimate && count > 0 && <div className="dp-hint">≈ enthält Foto-Schätzungen.</div>}
    </div>
  );
}

// Ein Termin als eigene Karte (Wischen: Bearbeiten / Erledigt, siehe SwipeRow). Bearbeiten öffnet
// den Termin im Kalender, Erledigt (auch der zweite Wisch) hakt ihn ab bzw. öffnet ihn wieder.
// Der Streifen links trägt die Farbe des Kalenders.
function EventRow({ e, onToggle, onEdit }) {
  const actions = [
    { key: 'edit', label: `${e.title} bearbeiten`, icon: 'edit', onPress: () => onEdit(e.ev) },
    { key: 'ok', tone: 'ok', icon: e.done ? 'restore' : 'check',
      label: e.done ? `${e.title} wieder öffnen` : `${e.title} als erledigt markieren`, onPress: () => onToggle(e.ev) },
  ];
  return (
    <SwipeRow actions={actions} className={`dayplan-ev ${e.done ? 'done' : ''}`} rowClassName="dayplan-ev-row"
      cssVars={{ '--cal': e.color }} focusable>
      <span className="dayplan-time">{e.time ?? 'ganztägig'}</span>
      <span className="dayplan-row-title">{e.title}</span>
    </SwipeRow>
  );
}

export function DayPlanSection({ plan, onToggleWorkout, onToggleHabit, onPayPosten, onToggleEvent, onEditEvent, onOpenFinance, hideAmounts = false }) {
  const pct = plan.total > 0 ? plan.done / plan.total : 0;
  // Erstes noch offenes Training: eigener "Als Nächstes"-Block mit Erledigt-Knopf,
  // gleiche Aktion wie das Häkchen in der Liste (onToggleWorkout).
  const next = plan.workouts.find((w) => !w.done) ?? null;
  // Erledigte Einheiten bleiben als Training erkennbar (eigene Karte in der Sportfarbe mit
  // "Rückgängig"), statt wie eine abgehakte Gewohnheit in der Liste zu landen.
  const doneWorkouts = plan.workouts.filter((w) => w.done);
  const workouts = plan.workouts.filter((w) => w !== next && !w.done);

  return (
    <div className="dayplan-card">
      <div className="dayplan-head">
        <h2 className="dayplan-title">Dein Tagesplan</h2>
        <span className="dayplan-count" aria-hidden="true"><b>{plan.done}</b> / {plan.total} erledigt</span>
        <span className="dp-sr">{plan.done} / {plan.total} erledigt</span>
      </div>
      <div className="dayplan-bar" aria-hidden="true">
        <div className="dayplan-bar-fill" style={{ width: `${Math.round(pct * 100)}%` }} />
      </div>

      {/* Training steht immer als eigene Karte oben — Einheit ODER Restday, nie in der Liste */}
      {plan.restDay && (
        <div className="dayplan-next dayplan-next--rest tone-sport">
          <span className="dayplan-done-check" aria-hidden="true">–</span>
          <div className="dayplan-next-body">
            <span className="dayplan-next-kicker">Heute</span>
            <span className="dayplan-next-title">Restday</span>
            <span className="dayplan-next-meta">Training</span>
          </div>
        </div>
      )}

      {next && (
        <div className="dayplan-next tone-sport">
          <div className="dayplan-next-body">
            <span className="dayplan-next-kicker">Als Nächstes</span>
            <span className="dayplan-next-title">{next.title}</span>
            <span className="dayplan-next-meta">Training</span>
          </div>
          <button className="dayplan-next-btn dayplan-next-btn--open" aria-label={`${next.title} als erledigt abhaken`}
            onClick={() => onToggleWorkout(next.workout)}>Abhaken</button>
        </div>
      )}

      {doneWorkouts.map((w) => (
        <div key={w.id} className="dayplan-next dayplan-next--done tone-sport">
          <span className="dayplan-done-check" aria-hidden="true"><Icon name="check" size={null} className="glyph" /></span>
          <div className="dayplan-next-body">
            <span className="dayplan-next-kicker">Erledigt</span>
            <span className="dayplan-next-title">{w.title}</span>
            <span className="dayplan-next-meta">Training</span>
          </div>
          <button className="dayplan-next-btn" onClick={() => onToggleWorkout(w.workout)}>Rückgängig</button>
        </div>
      ))}

      {plan.isEmpty && <div className="dayplan-empty">Heute steht nichts an — freier Tag.</div>}

      {plan.events.length > 0 && (
        <div className="dayplan-events">
          {plan.events.map((e) => (
            <EventRow key={e.id} e={e} onToggle={onToggleEvent} onEdit={onEditEvent} />
          ))}
        </div>
      )}

      {(workouts.length > 0 || plan.habits.length > 0 || plan.posten.length > 0) && (
        <div className="dayplan-list">
          {workouts.map((w) => (
            <Row key={w.id} done={w.done} icon="💪" title={w.title} family="sport" tag="Training"
              onToggle={() => onToggleWorkout(w.workout)} />
          ))}

          {plan.habits.map((h) => (
            <Row key={h.id} done={h.done} icon={h.icon} title={h.title}
              onToggle={() => onToggleHabit(h.habit)} />
          ))}

          {plan.posten.map((p) => (
            <div key={p.id} className="dayplan-row">
              <button className="dayplan-check" onClick={() => onPayPosten(p.id)} aria-label="Als bezahlt markieren" />
              <span className="dayplan-row-body">
                <button className="dayplan-row-title dayplan-row-title--link" onClick={onOpenFinance}>{p.title}</button>
                <span className={`dayplan-sub ${p.overdue ? 'critical' : ''}`}><Money value={p.amount} hide={hideAmounts} /> · {p.overdue ? 'überfällig' : 'heute'}</span>
              </span>
              <span className="dayplan-chip tone-fin">Zahlung</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
