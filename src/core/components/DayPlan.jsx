import MacroDial, { hasMacroDial } from './MacroDial';
import Icon from './Icon';
import MealIcon from './MealIcon';

// Tagesplan im Hub: DayPlanSection zeigt die heutigen Termine. Die Ernährung (NutritionBlock)
// steht als eigener Block im Hub.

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

// Der Tagesplan zeigt NUR die heutigen Termine aus dem Kalender (Google). Training,
// Gewohnheiten, Aufgaben und Zahlungen haben ihre eigenen Karten im Hub.
export function DayPlanSection({ plan }) {
  return (
    <div className="dayplan-card">
      <div className="dayplan-head">
        <h2 className="dayplan-title">Dein Tagesplan</h2>
      </div>

      {plan.events.length === 0 ? (
        <div className="dayplan-empty">Heute keine Termine.</div>
      ) : (
        <div className="dayplan-list dayplan-list--events">
          {plan.events.map((e) => (
            <div key={e.id} className="dayplan-row">
              <span className="dayplan-time">{e.time ?? 'ganztägig'}</span>
              <span className="dayplan-row-body"><span className="dayplan-row-title">{e.title}</span></span>
              <span className="dayplan-chip tone-n">Termin</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
