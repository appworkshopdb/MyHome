// src/core/components/CalendarEntryWizard.jsx
// Eigene Kalendereinträge anlegen und bearbeiten (Aufruf: +-Knopf im Kalender) — drei Schritte im
// gemeinsamen Wizard-Rahmen (core/components/wizard/WizardKit.jsx):
//   1 Was (Titel, Ort)   2 Wann (Tag/Tage, ganztägig oder Uhrzeit)   3 Details (Vorschau, Erinnerung, Farbe, Notiz)
// Gespeichert wird in calendar_events (source_module 'own'), siehe calendarData.saveOwnEntry.
// Uhrzeiten wählt man mit den Wechselreglern (WheelPicker), Tage im Monatskalender; die Erinnerung
// (benutzerdefiniert) bekommt Kalender + Regler und darf nicht nach dem Beginn des Termins liegen.
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../lib/AuthContext';
import { useUi } from '../lib/UiContext';
import { saveOwnEntry } from '../lib/calendarData';
import { OWN_COLORS, OWN_DEFAULT_COLOR, ownColorVar } from '../lib/calendarUtils';
import { MONTHS_FULL, isoLocal, parseIso, todayIso } from '../lib/wizardDates';
import { fb } from '../lib/feedback';
import SheetShell from './SheetShell';
import Icon from './Icon';
import { WheelPicker, WizardFoot, WizardFrame, missingHint } from './wizard/WizardKit';

const WD_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const MON_SHORT = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sept.', 'Okt.', 'Nov.', 'Dez.'];
const PRESETS = [
  { min: 15, label: '15 Minuten vorher' },
  { min: 60, label: '1 Stunde vorher' },
  { min: 1440, label: '1 Tag vorher' },
];
const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'));

const pad = (n) => String(n).padStart(2, '0');
const hm = (min) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
const toMin = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };
const fmtDay = (iso) => { const d = parseIso(iso); return `${WD_SHORT[d.getDay()]}, ${d.getDate()}. ${MON_SHORT[d.getMonth()]}`; };
const dateAt = (iso, min) => { const d = parseIso(iso); d.setHours(Math.floor(min / 60), min % 60, 0, 0); return d; };

// ── Fenster von unten (über dem Wizard) ──────────────────────
function Popup({ title, onClose, footer, children }) {
  useEffect(() => {
    function onKey(e) { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  return createPortal(
    <div className="cw-ov" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="cw-sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="cw-grab" aria-hidden="true" />
        <h3 className="cw-sheet-title">{title}</h3>
        <div className="cw-sheet-body">{children}</div>
        <div className="cw-sheet-foot">{footer}</div>
      </div>
    </div>,
    document.body,
  );
}

// ── Monatskalender (Tag oder Zeitraum) ───────────────────────
function MonthGrid({ from, to, onPick, maxIso }) {
  const first = parseIso(from);
  const [view, setView] = useState(new Date(first.getFullYear(), first.getMonth(), 1));
  const y = view.getFullYear();
  const m = view.getMonth();
  const offset = (new Date(y, m, 1).getDay() + 6) % 7; // Montag zuerst
  const cells = Array.from({ length: 42 }, (_, i) => new Date(y, m, 1 - offset + i));
  const today = todayIso();
  return (
    <div className="cw-mg">
      <div className="cw-mg-head">
        <button type="button" onClick={() => setView(new Date(y, m - 1, 1))} aria-label="Vorheriger Monat"><Icon name="back" size={null} className="glyph" /></button>
        <b>{MONTHS_FULL[m]} {y}</b>
        <button type="button" onClick={() => setView(new Date(y, m + 1, 1))} aria-label="Nächster Monat"><Icon name="open" size={null} className="glyph" /></button>
      </div>
      <div className="cw-mg-wd">{['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((d) => <span key={d}>{d}</span>)}</div>
      <div className="cw-mg-grid">
        {cells.map((d) => {
          const iso = isoLocal(d);
          const off = Boolean(maxIso && iso > maxIso);
          const cls = ['cw-mg-d',
            d.getMonth() !== m && 'out', iso === today && 'today', off && 'off',
            (iso === from || iso === to) && 'sel', iso > from && iso < to && 'in'].filter(Boolean).join(' ');
          return (
            <button key={iso} type="button" className={cls} disabled={off} aria-pressed={iso === from || iso === to}
              aria-label={`${d.getDate()}. ${MONTHS_FULL[d.getMonth()]}`} onClick={() => onPick(iso)}>
              {d.getDate()}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ── Uhrzeit: zwei Wechselregler ──────────────────────────────
function TimeWheels({ value, onChange }) {
  const h = pad(Math.floor(value / 60));
  const m = pad(Math.round((value % 60) / 5) * 5 % 60);
  return (
    <div className="cw-wheels">
      <WheelPicker items={HOURS} value={h} onChange={(v) => onChange(Number(v) * 60 + Number(m))} label="Stunde" />
      <b className="cw-colon" aria-hidden="true">:</b>
      <WheelPicker items={MINUTES} value={m} onChange={(v) => onChange(Number(h) * 60 + Number(v))} label="Minute" />
    </div>
  );
}

function TimeSheet({ title, value, onSave, onClose }) {
  const [v, setV] = useState(value);
  return (
    <Popup title={title} onClose={onClose} footer={(
      <>
        <button type="button" className="btn btn-secondary" onClick={onClose}>Abbrechen</button>
        <button type="button" className="btn btn-primary" onClick={() => onSave(v)}>Übernehmen</button>
      </>
    )}>
      <TimeWheels value={v} onChange={setV} />
    </Popup>
  );
}

// ── Erinnerung ───────────────────────────────────────────────
function ReminderSheet({ startIso, startMin, initial, onSave, onClose }) {
  const start = dateAt(startIso, startMin);
  const [mode, setMode] = useState(initial ? (initial.kind === 'custom' ? 'custom' : initial.min) : 15);
  const [day, setDay] = useState(initial?.kind === 'custom' ? initial.iso : (startMin === 0 ? isoLocal(new Date(start.getTime() - 86400000)) : startIso));
  const [time, setTime] = useState(initial?.kind === 'custom' ? initial.time : (startMin === 0 ? 18 * 60 : Math.max(0, startMin - 60)));
  const custom = mode === 'custom';
  const bad = custom && dateAt(day, time).getTime() >= start.getTime();
  return (
    <Popup title="Erinnerung" onClose={onClose} footer={(
      <>
        <button type="button" className="btn btn-secondary" onClick={onClose}>Abbrechen</button>
        <button type="button" className="btn btn-primary" disabled={bad}
          onClick={() => onSave(custom ? { kind: 'custom', iso: day, time } : { kind: 'preset', min: mode })}>Übernehmen</button>
      </>
    )}>
      <div className="cw-opts" role="radiogroup" aria-label="Zeitpunkt der Erinnerung">
        {PRESETS.map((p) => (
          <button key={p.min} type="button" role="radio" aria-checked={mode === p.min} className={`cw-opt${mode === p.min ? ' on' : ''}`} onClick={() => setMode(p.min)}>
            <span>{p.label}</span><i aria-hidden="true" />
          </button>
        ))}
        <button type="button" role="radio" aria-checked={custom} className={`cw-opt${custom ? ' on' : ''}`} onClick={() => setMode('custom')}>
          <span>Benutzerdefiniert</span><i aria-hidden="true" />
        </button>
      </div>
      {custom && (
        <>
          <div className="wz-lbl">Tag</div>
          <MonthGrid from={day} to={day} maxIso={startIso} onPick={setDay} />
          <div className="wz-lbl">Uhrzeit</div>
          <TimeWheels value={time} onChange={setTime} />
          {bad && (
            <div className="cw-warn" role="alert">
              <Icon name="alert" size={null} className="glyph" />
              <span>Diese Erinnerung liegt nach dem Beginn des Termins ({fmtDay(startIso)}, {hm(startMin)}). Wähle einen früheren Zeitpunkt.</span>
            </div>
          )}
        </>
      )}
    </Popup>
  );
}

// Gespeicherte Minuten vor Beginn → Auswahlobjekt (Standardwerte oder benutzerdefiniert)
function reminderFromMinutes(minutes, startIso, startMin) {
  if (minutes == null) return null;
  if (PRESETS.some((p) => p.min === minutes)) return { kind: 'preset', min: minutes };
  const d = new Date(dateAt(startIso, startMin).getTime() - minutes * 60000);
  return { kind: 'custom', iso: isoLocal(d), time: d.getHours() * 60 + d.getMinutes() };
}

export default function CalendarEntryWizard({ onClose, onSaved, editEntry = null }) {
  const { session } = useAuth();
  const { showToast } = useUi();
  const e = editEntry;

  const nowH = Math.min(22, new Date().getHours() + 1);
  const [step, setStep] = useState(1);
  const [title, setTitle] = useState(e?.title ?? '');
  const [place, setPlace] = useState(e?.location ?? '');
  const [start, setStart] = useState(e?.event_date ?? todayIso());
  const [end, setEnd] = useState(e?.event_date_end ?? e?.event_date ?? todayIso());
  const [allDay, setAllDay] = useState(e ? !e.event_time : false);
  const [t1, setT1] = useState(e?.event_time ? toMin(e.event_time) : nowH * 60);
  const [t2, setT2] = useState(e?.event_time_end ? toMin(e.event_time_end) : nowH * 60 + 60);
  const [color, setColor] = useState(OWN_COLORS.some((c) => c.key === e?.color) ? e.color : OWN_DEFAULT_COLOR);
  const [note, setNote] = useState(e?.description ?? '');
  const [reminder, setReminder] = useState(() => reminderFromMinutes(
    e?.reminder_minutes ?? null, e?.event_date ?? todayIso(), e?.event_time ? toMin(e.event_time) : 0,
  ));
  const [timeFor, setTimeFor] = useState(null); // 'start' | 'end' | null
  const [remOpen, setRemOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const startMin = allDay ? 0 : t1;
  const multi = end !== start;

  function pickDay(iso) {
    if (start === end && iso > start) setEnd(iso);
    else { setStart(iso); setEnd(iso); }
  }

  // Minuten vor Beginn (für die Spalte reminder_minutes)
  function reminderMinutes() {
    if (!reminder) return null;
    if (reminder.kind === 'preset') return reminder.min;
    const diff = dateAt(start, startMin).getTime() - dateAt(reminder.iso, reminder.time).getTime();
    return Math.max(0, Math.round(diff / 60000));
  }
  function reminderWhen() {
    if (!reminder) return null;
    const d = reminder.kind === 'preset'
      ? new Date(dateAt(start, startMin).getTime() - reminder.min * 60000)
      : dateAt(reminder.iso, reminder.time);
    return `${WD_SHORT[d.getDay()]}, ${d.getDate()}. ${MON_SHORT[d.getMonth()]} · ${hm(d.getHours() * 60 + d.getMinutes())}`;
  }
  const reminderLabel = reminder?.kind === 'preset' ? PRESETS.find((p) => p.min === reminder.min)?.label : 'Zu einer bestimmten Zeit';

  const valid = Boolean(title.trim());

  async function submit() {
    if (!valid) { setStep(1); return showToast('Bitte einen Titel eingeben'); }
    setSaving(true);
    try {
      const saved = await saveOwnEntry(session, {
        ...(e?.id ? { id: e.id } : {}),
        title: title.trim(),
        location: place.trim() || null,
        description: note.trim() || null,
        event_date: start,
        event_date_end: multi ? end : null,
        event_time: allDay ? null : `${hm(t1)}:00`,
        event_time_end: allDay ? null : `${hm(t2)}:00`,
        reminder_minutes: reminderMinutes(),
        color,
        done: e?.done ?? false,
      });
      if (!e?.id) fb.todoCreate();
      onSaved?.(saved);
      onClose();
    } catch (err) {
      console.error('[CalendarEntryWizard]', err);
      showToast('Konnte nicht gespeichert werden');
      fb.error();
    } finally {
      setSaving(false);
    }
  }

  const footer = (
    <WizardFoot one hint={step === 1 && !valid ? missingHint([['Titel', true]]) : ''}>
      {step < 3 ? (
        <button type="button" className="btn btn-primary" disabled={step === 1 && !valid} onClick={() => setStep(step + 1)}>Weiter</button>
      ) : (
        <button type="button" className="btn btn-primary" disabled={saving || !valid} onClick={submit}>
          {saving ? 'Wird gespeichert…' : (e ? 'Änderungen speichern' : 'Eintrag speichern')}
        </button>
      )}
    </WizardFoot>
  );

  return (
    <SheetShell onClose={onClose} wizard>
      <WizardFrame
        title={e ? 'Eintrag bearbeiten' : 'Neuer Eintrag'}
        step={step} total={3} stepKey={step}
        onBack={step > 1 ? () => setStep(step - 1) : undefined}
        onClose={onClose} footer={footer}
      >
        {step === 1 && (
          <>
            <h2 className="cw-h">Was steht an?</h2>
            <label className="wz-lbl" htmlFor="cw-title">Titel</label>
            <input id="cw-title" className="wz-input hero" type="text" placeholder="z. B. Zahnarzt" value={title}
              onChange={(ev) => setTitle(ev.target.value)} maxLength={80} autoFocus autoComplete="off" enterKeyHint="next"
              onKeyDown={(ev) => ev.key === 'Enter' && valid && setStep(2)} />
            <label className="wz-lbl" htmlFor="cw-place">Ort <span className="opt">optional</span></label>
            <input id="cw-place" className="wz-input" type="text" placeholder="z. B. Praxis Dr. Meyer" value={place}
              onChange={(ev) => setPlace(ev.target.value)} autoComplete="off" />
          </>
        )}

        {step === 2 && (
          <>
            <h2 className="cw-h">Wann?</h2>
            <p className="cw-sub">Tippe einen Tag an. Für mehrere Tage tippe danach den letzten Tag an.</p>
            <MonthGrid from={start} to={end} onPick={pickDay} />
            <div className="cw-range">{multi ? `${fmtDay(start)} – ${fmtDay(end)}` : fmtDay(start)}</div>
            <button type="button" role="switch" aria-checked={allDay} className="cw-switchrow" onClick={() => setAllDay((v) => !v)}>
              <b>Ganztägig</b><span className={`cw-switch${allDay ? ' on' : ''}`} aria-hidden="true" />
            </button>
            {!allDay && (
              <div className="cw-times">
                <button type="button" className="cw-time" onClick={() => setTimeFor('start')}>
                  <small>Beginn</small><b>{hm(t1)}</b>
                </button>
                <button type="button" className="cw-time" onClick={() => setTimeFor('end')}>
                  <small>Ende</small><b>{hm(t2)}</b>
                </button>
              </div>
            )}
          </>
        )}

        {step === 3 && (
          <>
            <h2 className="cw-h">Noch etwas dazu?</h2>
            <div className="wz-lbl">So erscheint der Eintrag im Kalender</div>
            <div className="cw-preview" style={{ '--cal': ownColorVar(color) }}>{/* pruefer:ok Farbe des Eintrags */}
              <div className="cw-pv-body">
                <b>{title.trim() || 'Ohne Titel'}</b>
                <small>{multi ? `${fmtDay(start)} – ${fmtDay(end)}` : fmtDay(start)}</small>
              </div>
              {!allDay && <span className="cw-pv-time">{hm(t1)}</span>}
            </div>

            <div className="wz-lbl">Erinnerung <span className="opt">optional</span></div>
            {reminder ? (
              <div className="cw-rem">
                <span className="cw-rem-ico"><Icon name="bell" size={null} className="glyph" /></span>
                <div className="cw-rem-t"><b>{reminderLabel}</b><small>{reminderWhen()}</small></div>
                <button type="button" className="cw-lnk" onClick={() => setRemOpen(true)}>Ändern</button>
                <button type="button" className="cw-rem-x" onClick={() => setReminder(null)} aria-label="Erinnerung entfernen"><Icon name="close" size={null} className="glyph" /></button>
              </div>
            ) : (
              <button type="button" className="cw-add" onClick={() => setRemOpen(true)}>
                <Icon name="plus" size={null} className="glyph" />Erinnerung hinzufügen
              </button>
            )}

            <div className="wz-lbl">Farbe</div>
            <div className="cw-colors" role="radiogroup" aria-label="Farbe">
              {OWN_COLORS.map((c) => (
                <button key={c.key} type="button" role="radio" aria-checked={color === c.key} aria-label={c.label}
                  className={`cw-color${color === c.key ? ' on' : ''}`} style={{ '--c': ownColorVar(c.key) }} onClick={() => setColor(c.key)}>{/* pruefer:ok Auswahlfarbe */}
                  <Icon name="check" size={null} className="glyph" />
                </button>
              ))}
            </div>

            <label className="wz-lbl" htmlFor="cw-note">Notiz <span className="opt">optional</span></label>
            <textarea id="cw-note" className="wz-input" placeholder="Zum Beispiel: Versichertenkarte mitnehmen" value={note} onChange={(ev) => setNote(ev.target.value)} />
          </>
        )}
      </WizardFrame>

      {timeFor && (
        <TimeSheet
          title={timeFor === 'start' ? 'Beginn' : 'Ende'}
          value={timeFor === 'start' ? t1 : t2}
          onClose={() => setTimeFor(null)}
          onSave={(v) => {
            if (timeFor === 'start') { setT1(v); if (t2 <= v) setT2(Math.min(23 * 60 + 55, v + 60)); }
            else setT2(Math.max(v, t1 + 5));
            setTimeFor(null);
          }}
        />
      )}
      {remOpen && (
        <ReminderSheet
          startIso={start} startMin={startMin} initial={reminder}
          onClose={() => setRemOpen(false)}
          onSave={(r) => { setReminder(r); setRemOpen(false); }}
        />
      )}
    </SheetShell>
  );
}
