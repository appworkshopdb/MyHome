// modules/vehicles/components/sheets.jsx
// Eingabe-Fenster der Fahrzeuge: Fahrzeug anlegen/bearbeiten, Frist, Tanken/Laden und
// Werkstatt-Einträge (LogSheet), Fixkosten (Versicherung, Kfz-Steuer), Kilometerstand.
// Gleiche Bauweise wie die anderen Wizards (SheetShell wizard + WizardFrame).

import { useMemo, useState } from 'react';
import SheetShell from '../../../core/components/SheetShell';
import { ChipGroup, DateButton, SegGroup, WheelPicker, WizardFoot, WizardFrame } from '../../../core/components/wizard/WizardKit';
import { Button } from '../../../core/components/ui';
import { confirmDialog } from '../../../core/components/ui';
import Icon from '../../../core/components/Icon';
import { MONTHS_FULL, parseIso as parseIsoDate, parseMoney } from '../../../core/lib/wizardDates';
import {
  DEADLINE_KINDS, DEADLINE_ORDER, FUEL_OPTIONS, LOG_KINDS, TIRE_TYPES, fmtEur, isElectric, addMonthsIso, fmtDateDe, fmtKm, isoOf, rollDeadline, todayIso,
} from '../../../core/lib/vehiclesLogic';
import {
  addLog, addOdometer, deleteFixCost, deleteVehicle, saveDeadline, saveFixCost, saveVehicle,
} from '../../../core/lib/vehiclesData';

const PAYMENTS = ['Bank', 'Bar', 'Paypal', 'SEPA', 'Gutschein', 'Klarna', 'Sparschwein'];
const FIX_PAYMENTS = ['Bank', 'SEPA', 'Bar', 'Paypal'];
const FIX_INTERVALS = [
  { value: 'monthly', label: 'Monatlich' }, { value: 'quarterly', label: 'Quartal' },
  { value: 'biannually', label: 'Halbjahr' }, { value: 'annually', label: 'Jahr' },
];
const PER_MONTHS = { monthly: 1, quarterly: 3, biannually: 6, annually: 12 };

const num = (v) => (v === '' || v == null ? null : parseMoney(v));
const intOrNull = (v) => { const n = parseInt(String(v).replace(/\D/g, ''), 10); return Number.isNaN(n) ? null : n; };
const fmtNum = (v) => (v == null ? '' : String(v).replace('.', ','));

function Switch({ label, sub, on, onChange }) {
  return (
    <div className="rf-sw">
      <span className="rf-sw-t"><b>{label}</b>{sub ? <small>{sub}</small> : null}</span>
      <button type="button" role="switch" aria-checked={on} aria-label={label} className={`rf-switch${on ? ' on' : ''}`} onClick={() => onChange(!on)}><i /></button>
    </div>
  );
}

// Fällig im Monat (TÜV/HU: die Plakette gilt bis Monatsende, einen Tag gibt es nicht).
// Gespeichert wird der letzte Tag des Monats; überfällig ist die Frist also erst nach dem Monat.
function MonthSelect({ value, onChange, label }) {
  const now = new Date();
  const cur = value ? parseIsoDate(value) : null;
  const month = cur ? cur.getMonth() + 1 : '';
  const year = cur ? cur.getFullYear() : '';
  const years = Array.from({ length: 8 }, (_, i) => now.getFullYear() - 1 + i);
  if (year && !years.includes(year)) years.push(year);
  const emit = (m, y) => onChange(m && y ? isoOf(new Date(Number(y), Number(m), 0)) : '');
  return (
    <div className="veh-two">
      <select className="wz-input" aria-label={`${label}: Monat`} value={month} onChange={(e) => emit(e.target.value, year || now.getFullYear())}>
        <option value="">Monat</option>
        {MONTHS_FULL.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
      </select>
      <select className="wz-input" aria-label={`${label}: Jahr`} value={year} onChange={(e) => emit(month, e.target.value)} disabled={!month}>
        <option value="">Jahr</option>
        {years.sort().map((y) => <option key={y} value={y}>{y}</option>)}
      </select>
    </div>
  );
}

// Inspektion: statt "fällig am" trägt man die letzte Inspektion (Datum, Kilometerstand) und das
// Intervall ein. Die nächste ergibt sich daraus: Kilometerstand + Intervall (und Datum + Monate).
// Inspektion und Ölwechsel: "letzte(r) …" statt "fällig am"
const LAST_KINDS = {
  inspektion: { last: 'Letzte Inspektion', next: 'Nächste Inspektion', after: 'Nächste Inspektion nach' },
  oel: { last: 'Letzter Ölwechsel', next: 'Nächster Ölwechsel', after: 'Nächster Ölwechsel nach' },
};
const INSPECTION_DEFAULT = { last: '', lastKm: '', ikm: '15000', months: '12' };
function inspectionNext(v) {
  const lastKm = intOrNull(v.lastKm); const ikm = intOrNull(v.ikm); const months = intOrNull(v.months);
  return {
    due_date: v.last && months ? addMonthsIso(v.last, months) : null,
    due_km: lastKm != null && ikm ? lastKm + ikm : null,
    interval_months: months, interval_km: ikm, last_done_date: v.last || null,
  };
}
const inspectionValid = (v) => Boolean(v.last || intOrNull(v.lastKm) != null) && Boolean(intOrNull(v.ikm) || intOrNull(v.months));
function inspectionFromDeadline(d) {
  return {
    last: d?.last_done_date || '',
    lastKm: d?.due_km != null && d?.interval_km ? String(d.due_km - d.interval_km) : '',
    ikm: String(d?.interval_km ?? 15000),
    months: d?.interval_months != null ? String(d.interval_months) : '12',
  };
}
function InspectionFields({ kind, value, onChange }) {
  const t = LAST_KINDS[kind];
  const set = (patch) => onChange({ ...value, ...patch });
  const next = inspectionNext(value);
  return (
    <>
      <div className="veh-two">
        <div><div className="wz-lbl">{t.last}</div><DateButton value={value.last} onChange={(last) => set({ last })} optional placeholder="Datum" label={t.last} /></div>
        <div><label className="wz-lbl" htmlFor="in-km">Kilometerstand dabei</label>
          <input id="in-km" className="wz-input" inputMode="numeric" value={value.lastKm} onChange={(e) => set({ lastKm: e.target.value.replace(/\D/g, '').slice(0, 7) })} placeholder="45000" autoComplete="off" /></div>
      </div>
      <div className="wz-lbl">{t.after}</div>
      <div className="veh-two">
        <div><label className="rf-hint" htmlFor="in-ikm">… km</label>
          <input id="in-ikm" className="wz-input" inputMode="numeric" value={value.ikm} onChange={(e) => set({ ikm: e.target.value.replace(/\D/g, '').slice(0, 6) })} placeholder="15000" autoComplete="off" /></div>
        <div><label className="rf-hint" htmlFor="in-mon">… Monaten <span className="opt">optional</span></label>
          <input id="in-mon" className="wz-input" inputMode="numeric" value={value.months} onChange={(e) => set({ months: e.target.value.replace(/\D/g, '').slice(0, 3) })} placeholder="12" autoComplete="off" /></div>
      </div>
      <div className="rf-hint">
        {next.due_km != null || next.due_date
          ? `${t.next}: ${[next.due_km != null ? `bei ${fmtKm(next.due_km)}` : null, next.due_date ? `spätestens ${fmtDateDe(next.due_date)}` : null].filter(Boolean).join(' oder ')}`
          : `Trage Datum oder Kilometerstand ein (${t.last.toLowerCase()}), dann rechne ich die nächste aus.`}
      </div>
    </>
  );
}

// Antrieb: Dropdown mit Suche
function FuelSelect({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const list = useMemo(() => FUEL_OPTIONS.filter((f) => f.toLowerCase().includes(q.trim().toLowerCase())), [q]);
  return (
    <div className="veh-dd">
      <button type="button" className="wz-input veh-dd-btn" aria-haspopup="listbox" aria-expanded={open} onClick={() => { setOpen((o) => !o); setQ(''); }}>
        <span className={value ? '' : 'ph'}>{value || 'Antrieb wählen'}</span>
        <Icon name="expand" size={18} />
      </button>
      {open && (
        <div className="veh-dd-pop" role="listbox">
          <input className="wz-input veh-dd-q" type="search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Suchen…" aria-label="Antrieb suchen" />
          {list.length === 0 && <div className="veh-dd-empty">Nichts gefunden</div>}
          {list.map((f) => (
            <button key={f} type="button" role="option" aria-selected={f === value} className={`veh-dd-opt${f === value ? ' on' : ''}`}
              onClick={() => { onChange(f); setOpen(false); }}>{f}</button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Fahrzeug anlegen / bearbeiten ───────────────────────────────────────
export function VehicleWizard({ onClose, onSaved, editVehicle = null, showToast }) {
  const edit = Boolean(editVehicle);
  const [step, setStep] = useState(1);
  const [name, setName] = useState(editVehicle?.name || '');
  const [brand, setBrand] = useState(editVehicle?.brand || '');
  const [model, setModel] = useState(editVehicle?.model || '');
  const [plate, setPlate] = useState(editVehicle?.plate || '');
  const [year, setYear] = useState(editVehicle?.build_year ? String(editVehicle.build_year) : '');
  const [fuel, setFuel] = useState(editVehicle?.fuel || '');
  const [tire, setTire] = useState(editVehicle?.tire_type || '');
  const [km, setKm] = useState('');
  // Schritt 2: die vier Fristen, vorgeschlagen und ausschaltbar
  const [dl, setDl] = useState(() => Object.fromEntries(DEADLINE_ORDER.map((k) => [k, LAST_KINDS[k] ? { on: true, ...INSPECTION_DEFAULT } : { on: true, date: '' }])));
  const [busy, setBusy] = useState(false);

  const nameOk = name.trim().length > 0;
  const toast = (m) => (showToast ? showToast(m) : null);

  async function save() {
    if (!nameOk) return;
    setBusy(true);
    try {
      const v = await saveVehicle({
        ...(edit ? { id: editVehicle.id } : {}),
        name: name.trim(), brand: brand.trim() || null, model: model.trim() || null,
        plate: plate.trim().toUpperCase() || null, build_year: intOrNull(year), fuel: fuel || null, tire_type: tire || null,
      });
      if (!edit) {
        const kmNum = intOrNull(km);
        if (kmNum != null) await addOdometer(v.id, kmNum);
        for (const k of DEADLINE_ORDER) {
          if (!dl[k].on) continue;
          const kind = DEADLINE_KINDS[k];
          if (LAST_KINDS[k]) {
            if (!inspectionValid(dl[k])) continue;
            await saveDeadline({ vehicle_id: v.id, kind: k, ...inspectionNext(dl[k]) });
            continue;
          }
          if (!dl[k].date) continue;
          await saveDeadline({ vehicle_id: v.id, kind: k, due_date: dl[k].date, interval_months: kind.months, interval_km: kind.km });
        }
      }
      onSaved?.(v);
      onClose();
    } catch (e) {
      console.error('[VehicleWizard]', e);
      toast(e.message || 'Speichern fehlgeschlagen');
      setBusy(false);
    }
  }

  async function remove() {
    if (!(await confirmDialog({ title: 'Fahrzeug löschen?', message: 'Fristen und Logbuch verschwinden. Fixkosten bleiben in Finanzen bestehen.' }))) return;
    try { await deleteVehicle(editVehicle.id); onSaved?.(null); onClose(); } catch (e) { toast('Konnte nicht gelöscht werden'); }
  }

  const two = !edit;
  const foot = step === 1 && two ? (
    <WizardFoot hint={nameOk ? null : 'Noch nötig: Name'}><Button onClick={() => setStep(2)} disabled={!nameOk}>Weiter</Button></WizardFoot>
  ) : edit ? (
    <WizardFoot><Button variant="danger" onClick={remove}>Löschen</Button><Button onClick={save} disabled={!nameOk || busy}>Speichern</Button></WizardFoot>
  ) : (
    <WizardFoot one><Button onClick={save} disabled={busy}>Fahrzeug speichern</Button></WizardFoot>
  );

  return (
    <SheetShell onClose={onClose} wizard>
      <WizardFrame
        title={edit ? 'Fahrzeug bearbeiten' : step === 1 ? 'Fahrzeug anlegen' : 'Fristen'}
        sub={step === 2 ? 'Wann sind sie fällig? Leer lassen = später' : undefined}
        step={step} total={two ? 2 : 0} stepKey={step}
        onBack={step === 2 ? () => setStep(1) : undefined} onClose={onClose} footer={foot}
      >
        {step === 1 ? (
          <div className="rf-form">
            <label className="wz-lbl" htmlFor="vw-name">Name</label>
            <input id="vw-name" className="wz-input hero" value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Golf" autoComplete="off" />
            <div className="veh-two">
              <div><label className="wz-lbl" htmlFor="vw-brand">Marke <span className="opt">optional</span></label>
                <input id="vw-brand" className="wz-input" value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="VW" autoComplete="off" /></div>
              <div><label className="wz-lbl" htmlFor="vw-model">Modell <span className="opt">optional</span></label>
                <input id="vw-model" className="wz-input" value={model} onChange={(e) => setModel(e.target.value)} placeholder="Golf 8" autoComplete="off" /></div>
            </div>
            <div className="veh-two">
              <div><label className="wz-lbl" htmlFor="vw-plate">Kennzeichen <span className="opt">optional</span></label>
                <input id="vw-plate" className="wz-input" value={plate} onChange={(e) => setPlate(e.target.value)} placeholder="B-AB 1234" autoCapitalize="characters" autoComplete="off" /></div>
              <div><label className="wz-lbl" htmlFor="vw-year">Baujahr <span className="opt">optional</span></label>
                <input id="vw-year" className="wz-input" inputMode="numeric" value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="2021" autoComplete="off" /></div>
            </div>
            <div className="wz-lbl">Antrieb <span className="opt">optional</span></div>
            <FuelSelect value={fuel} onChange={setFuel} />
            <div className="wz-lbl">Aktuelle Reifen <span className="opt">optional</span></div>
            <ChipGroup options={TIRE_TYPES} value={tire} onChange={setTire} optional label="Aktuelle Reifen" />
            <div className="rf-hint">Bei Sommer- oder Winterreifen erinnert dich die App zur passenden Zeit ans Wechseln. Allwetterreifen brauchen keinen Hinweis.</div>
            {!edit && (
              <>
                <label className="wz-lbl" htmlFor="vw-km">Aktueller Kilometerstand <span className="opt">optional</span></label>
                <input id="vw-km" className="wz-input" inputMode="numeric" value={km} onChange={(e) => setKm(e.target.value.replace(/\D/g, '').slice(0, 7))} placeholder="48320" autoComplete="off" />
              </>
            )}
          </div>
        ) : (
          <div className="rf-form">
            {DEADLINE_ORDER.map((k) => (
              <div key={k} className="rf-card">
                <Switch label={DEADLINE_KINDS[k].label} on={dl[k].on} onChange={(on) => setDl((s) => ({ ...s, [k]: { ...s[k], on } }))} />
                {dl[k].on && (
                  <>
                    {!LAST_KINDS[k] && <div className="wz-lbl">{k === 'tuev' ? 'Fällig im Monat' : 'Fällig am'}</div>}
                    {LAST_KINDS[k]
                      ? <InspectionFields kind={k} value={dl[k]} onChange={(v) => setDl((s) => ({ ...s, [k]: { ...s[k], ...v } }))} />
                      : k === 'tuev'
                      ? <MonthSelect value={dl[k].date} onChange={(date) => setDl((s) => ({ ...s, [k]: { ...s[k], date } }))} label="TÜV / HU fällig im" />
                      : <DateButton value={dl[k].date} onChange={(date) => setDl((s) => ({ ...s, [k]: { ...s[k], date } }))} optional placeholder="Datum wählen" label={`${DEADLINE_KINDS[k].label} fällig am`} />}
                  </>
                )}
              </div>
            ))}
            <div className="rf-hint">Wiederholung und Kilometer stellst du später je Frist ein.</div>
          </div>
        )}
      </WizardFrame>
    </SheetShell>
  );
}

// ── Frist bearbeiten ────────────────────────────────────────────────────
export function DeadlineSheet({ vehicle, kind, deadline, onClose, onSaved, onDone, showToast }) {
  const meta = DEADLINE_KINDS[kind];
  const tuev = kind === 'tuev';
  const insp = Boolean(LAST_KINDS[kind]);
  const [ins, setIns] = useState(() => (deadline ? inspectionFromDeadline(deadline) : INSPECTION_DEFAULT));
  const [date, setDate] = useState(deadline?.due_date || '');
  const [km, setKm] = useState(deadline?.due_km != null ? String(deadline.due_km) : '');
  const [months, setMonths] = useState(String(deadline?.interval_months ?? meta.months ?? ''));
  const [ikm, setIkm] = useState(String(deadline?.interval_km ?? meta.km ?? ''));
  const [note, setNote] = useState(deadline?.note || '');
  const [busy, setBusy] = useState(false);

  async function save() {
    if (insp) {
      if (!inspectionValid(ins)) { showToast?.('Bitte den letzten Termin (Datum oder Kilometerstand) und das Intervall angeben'); return; }
      setBusy(true);
      try {
        await saveDeadline({ ...(deadline ? { id: deadline.id } : {}), vehicle_id: vehicle.id, kind, ...inspectionNext(ins), note: note.trim() || null });
        onSaved?.(); onClose();
      } catch (e) { showToast?.(e.message || 'Speichern fehlgeschlagen'); setBusy(false); }
      return;
    }
    if (!date && !km) { showToast?.(tuev ? 'Bitte den Monat wählen' : 'Bitte Datum oder Kilometer angeben'); return; }
    setBusy(true);
    try {
      await saveDeadline({
        ...(deadline ? { id: deadline.id } : {}), vehicle_id: vehicle.id, kind,
        due_date: date || null, due_km: tuev ? null : intOrNull(km), interval_months: intOrNull(months), interval_km: tuev ? null : intOrNull(ikm), note: note.trim() || null,
      });
      onSaved?.(); onClose();
    } catch (e) { showToast?.(e.message || 'Speichern fehlgeschlagen'); setBusy(false); }
  }
  async function remove() {
    const { deleteDeadline } = await import('../../../core/lib/vehiclesData');
    if (!(await confirmDialog({ title: `${meta.label} entfernen?` }))) return;
    await deleteDeadline(deadline.id); onSaved?.(); onClose();
  }

  return (
    <SheetShell onClose={onClose} wizard>
      <WizardFrame title={meta.label} sub={vehicle.name} onClose={onClose} stepKey={kind}
        footer={(
          <WizardFoot>
            {deadline ? <Button variant="danger" onClick={remove}>Entfernen</Button> : <span />}
            <Button onClick={save} disabled={busy}>Speichern</Button>
          </WizardFoot>
        )}>
        <div className="rf-form">
          {deadline && <Button onClick={() => onDone(kind, deadline)}>Als erledigt eintragen</Button>}
          {insp ? (
            <>
              <InspectionFields kind={kind} value={ins} onChange={setIns} />
              <div className="rf-hint">Wenn du das als erledigt einträgst, rechne ich den nächsten Termin aus Kilometerstand und Datum.</div>
            </>
          ) : tuev ? (
            <>
              <div className="wz-lbl">Fällig im Monat</div>
              <MonthSelect value={date} onChange={setDate} label="Fällig im" />
              <div className="rf-hint">Die Plakette gilt bis zum Ende des Monats, ein Tag ist nicht nötig.</div>
              <label className="wz-lbl" htmlFor="dl-mon">Wiederholen alle … Monate</label>
              <input id="dl-mon" className="wz-input" inputMode="numeric" value={months} onChange={(e) => setMonths(e.target.value.replace(/\D/g, '').slice(0, 3))} placeholder="24" autoComplete="off" />
            </>
          ) : (
            <>
              <div className="veh-two">
                <div><div className="wz-lbl">Fällig am</div><DateButton value={date} onChange={setDate} optional placeholder="Datum" label="Fällig am" /></div>
                <div><label className="wz-lbl" htmlFor="dl-km">oder bei km</label>
                  <input id="dl-km" className="wz-input" inputMode="numeric" value={km} onChange={(e) => setKm(e.target.value.replace(/\D/g, '').slice(0, 7))} placeholder="60000" autoComplete="off" /></div>
              </div>
              <div className="wz-lbl">Wiederholen</div>
              <div className="veh-two">
                <div><label className="rf-hint" htmlFor="dl-mon">alle … Monate</label>
                  <input id="dl-mon" className="wz-input" inputMode="numeric" value={months} onChange={(e) => setMonths(e.target.value.replace(/\D/g, '').slice(0, 3))} placeholder="12" autoComplete="off" /></div>
                <div><label className="rf-hint" htmlFor="dl-ikm">alle … km</label>
                  <input id="dl-ikm" className="wz-input" inputMode="numeric" value={ikm} onChange={(e) => setIkm(e.target.value.replace(/\D/g, '').slice(0, 7))} placeholder="15000" autoComplete="off" /></div>
              </div>
            </>
          )}
          {!insp && <div className="rf-hint">Wenn du die Frist abhakst, entsteht die nächste automatisch.</div>}
          <label className="wz-lbl" htmlFor="dl-note">Notiz <span className="opt">optional</span></label>
          <input id="dl-note" className="wz-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="z. B. Werkstatt anrufen" autoComplete="off" />
        </div>
      </WizardFrame>
    </SheetShell>
  );
}

// ── Tanken / Laden und Werkstatt-Einträge ───────────────────────────────
// mode: 'refuel' (Reiter Tanken | Laden) oder eine Frist-Art / 'sonstiges' (Werkstatt)
export function LogSheet({ vehicle, mode = 'refuel', deadline = null, currentKm, onClose, onSaved, showToast }) {
  const refuel = mode === 'refuel';
  const [kind, setKind] = useState(refuel ? (isElectric(vehicle.fuel) ? 'laden' : 'tanken') : mode);
  const [cost, setCost] = useState('');
  const [amount, setAmount] = useState('');
  const [km, setKm] = useState(currentKm != null ? String(currentKm) : '');
  const [date, setDate] = useState(todayIso());
  const [place, setPlace] = useState('');
  const [note, setNote] = useState('');
  const [payment, setPayment] = useState('Bank');
  const [busy, setBusy] = useState(false);

  const costNum = num(cost);
  const amountNum = num(amount);
  const unit = kind === 'laden' ? 'kWh' : 'l';
  const perUnit = costNum > 0 && amountNum > 0 ? costNum / amountNum : null;
  const costOk = !cost || (costNum != null && !Number.isNaN(costNum) && costNum >= 0);
  const needCost = refuel;
  const valid = costOk && (!needCost || costNum > 0);

  async function save() {
    if (!valid) return;
    setBusy(true);
    try {
      const kmNum = intOrNull(km);
      await addLog(vehicle, {
        kind, log_date: date, km: kmNum, cost: costNum > 0 ? costNum : null, amount: amountNum > 0 ? amountNum : null,
        place: place.trim() || null, note: note.trim() || null, payment: costNum > 0 ? payment : null,
      });
      if (deadline) {
        const next = rollDeadline(deadline, date, kmNum);
        await saveDeadline({ id: deadline.id, vehicle_id: vehicle.id, kind: deadline.kind, ...next });
      }
      showToast?.(costNum > 0 ? 'Gespeichert · in Finanzen gebucht' : 'Gespeichert');
      onSaved?.(); onClose();
    } catch (e) {
      console.error('[LogSheet]', e);
      showToast?.(e.message || 'Speichern fehlgeschlagen'); setBusy(false);
    }
  }

  const title = refuel ? 'Tanken / Laden' : deadline ? `${LOG_KINDS[kind]} erledigt` : 'Eintrag';
  return (
    <SheetShell onClose={onClose} wizard>
      <WizardFrame title={title} sub={vehicle.name} onClose={onClose} stepKey={mode}
        footer={<WizardFoot one hint={valid ? null : 'Noch nötig: Betrag'}><Button onClick={save} disabled={!valid || busy}>Speichern</Button></WizardFoot>}>
        <div className="rf-form">
          {refuel && (
            <SegGroup label="Art" value={kind} onChange={setKind} options={[{ value: 'tanken', label: 'Tanken' }, { value: 'laden', label: 'Laden' }]} />
          )}
          <label className="wz-lbl" htmlFor="lg-cost">{refuel ? 'Bezahlter Betrag (€)' : 'Kosten (€)'} {!refuel && <span className="opt">optional</span>}</label>
          <input id="lg-cost" className="wz-input hero" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value.replace(/[^\d.,]/g, ''))} placeholder="0,00" autoComplete="off" />
          {refuel && (
            <div className="veh-two">
              <div><label className="wz-lbl" htmlFor="lg-amt">Menge ({unit}) <span className="opt">optional</span></label>
                <input id="lg-amt" className="wz-input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ''))} placeholder="0,0" autoComplete="off" /></div>
              <div><div className="wz-lbl">Preis pro {unit}</div><div className="wz-input veh-calc">{perUnit ? `${fmtNum(perUnit.toFixed(3))} €` : '–'}</div></div>
            </div>
          )}
          <div className="veh-two">
            <div><label className="wz-lbl" htmlFor="lg-km">Kilometerstand</label>
              <input id="lg-km" className="wz-input" inputMode="numeric" value={km} onChange={(e) => setKm(e.target.value.replace(/\D/g, '').slice(0, 7))} placeholder="48320" autoComplete="off" /></div>
            <div><div className="wz-lbl">Datum</div><DateButton value={date} onChange={(d) => setDate(d || todayIso())} label="Datum" /></div>
          </div>
          {!refuel && (
            <>
              <label className="wz-lbl" htmlFor="lg-place">Werkstatt <span className="opt">optional</span></label>
              <input id="lg-place" className="wz-input" value={place} onChange={(e) => setPlace(e.target.value)} placeholder="z. B. Autohaus Nord" autoComplete="off" />
              <label className="wz-lbl" htmlFor="lg-note">Notiz <span className="opt">optional</span></label>
              <input id="lg-note" className="wz-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="z. B. Bremsbeläge in 10.000 km prüfen" autoComplete="off" />
            </>
          )}
          <div className="wz-col-lbl veh-mt">Zahlungsart</div>
          <WheelPicker items={PAYMENTS} value={payment} onChange={setPayment} label="Zahlungsart" />
          <div className="rf-hint">Mit Betrag wird in Finanzen unter „Variable Kosten“ gebucht. Bar, Sparschwein und Gutschein gelten sofort als bezahlt.</div>
          {deadline && <div className="rf-hint">Die nächste Frist wird danach automatisch eingetragen.</div>}
        </div>
      </WizardFrame>
    </SheetShell>
  );
}

// ── Fixkosten: Versicherung und Kfz-Steuer (wie Fixkosten in Finanzen) ──
export function FixCostSheet({ vehicle, item = null, onClose, onSaved, showToast }) {
  const [kindV, setKindV] = useState(item?.vehicle_kind || 'versicherung');
  const [name, setName] = useState(item?.name || '');
  const [amount, setAmount] = useState(fmtNum(item?.amount));
  const [interval, setInterval_] = useState(item?.interval || (item?.quarterly ? 'quarterly' : 'monthly'));
  const [payment, setPayment] = useState(item?.payment || 'Bank');
  const [startDate, setStartDate] = useState(item?.start_date || '');
  const [open, setOpen] = useState(item ? (item.is_open ?? !item.end_date) : true);
  const [endDate, setEndDate] = useState(item?.end_date || '');
  const [busy, setBusy] = useState(false);

  const amt = parseMoney(amount);
  const per = PER_MONTHS[interval];
  const valid = !Number.isNaN(amt) && amt > 0 && (!startDate || open || !endDate || endDate >= startDate);
  const defName = kindV === 'steuer' ? 'Kfz-Steuer' : 'Kfz-Versicherung';

  async function save() {
    if (!valid) return;
    setBusy(true);
    try {
      const now = new Date();
      const startMonth = startDate ? Number(startDate.slice(5, 7)) : now.getMonth() + 1;
      const startYear = startDate ? Number(startDate.slice(0, 4)) : now.getFullYear();
      await saveFixCost({
        ...(item || {}),
        category: 'fixkosten',
        name: `${name.trim() || defName} · ${vehicle.name}`.slice(0, 80),
        payment, amount: amt, interval, quarterly: interval === 'quarterly',
        start_month: interval !== 'monthly' ? startMonth : null,
        start_year: interval !== 'monthly' ? startYear : null,
        start_date: startDate || null, is_open: open, end_date: open ? null : (endDate || null),
        contract_duration_months: null, due_day: null,
        vehicle_id: vehicle.id, vehicle_kind: kindV,
      });
      showToast?.('Gespeichert · in Finanzen als Fixkosten');
      onSaved?.(); onClose();
    } catch (e) {
      console.error('[FixCostSheet]', e);
      showToast?.(e.message || 'Speichern fehlgeschlagen'); setBusy(false);
    }
  }
  async function remove() {
    if (!(await confirmDialog({ title: 'Fixkosten löschen?', message: 'Der Posten verschwindet auch aus Finanzen, in allen Monaten.' }))) return;
    try { await deleteFixCost(item.id); onSaved?.(); onClose(); } catch (e) { showToast?.('Konnte nicht gelöscht werden'); }
  }

  return (
    <SheetShell onClose={onClose} wizard>
      <WizardFrame title={item ? 'Fixkosten bearbeiten' : 'Fixkosten anlegen'} sub={`${vehicle.name} · erscheint auch in Finanzen`} onClose={onClose} stepKey="fix"
        footer={(
          <WizardFoot hint={valid ? null : 'Noch nötig: Betrag'}>
            {item ? <Button variant="danger" onClick={remove}>Löschen</Button> : <span />}
            <Button onClick={save} disabled={!valid || busy}>Speichern</Button>
          </WizardFoot>
        )}>
        <div className="rf-form">
          <div className="wz-lbl">Art</div>
          <ChipGroup options={[{ value: 'versicherung', label: 'Versicherung' }, { value: 'steuer', label: 'Kfz-Steuer' }]} value={kindV} onChange={setKindV} label="Art" />
          <label className="wz-lbl" htmlFor="fx-name">Bezeichnung <span className="opt">optional</span></label>
          <input id="fx-name" className="wz-input" value={name} onChange={(e) => setName(e.target.value)} placeholder={defName} autoComplete="off" />
          <label className="wz-lbl" htmlFor="fx-amt">Betrag pro Zahlung (€)</label>
          <input id="fx-amt" className="wz-input hero" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ''))} placeholder="0,00" autoComplete="off" />
          <div className="wz-lbl">Zahlungsfrequenz</div>
          <ChipGroup options={FIX_INTERVALS} value={interval} onChange={setInterval_} label="Zahlungsfrequenz" />
          {amt > 0 && <div className="rf-hint">≈ {fmtEur(amt / per)} pro Monat · {fmtEur((amt / per) * 12)} pro Jahr</div>}
          <div className="wz-lbl">Zahlungsart</div>
          <ChipGroup options={FIX_PAYMENTS} value={payment} onChange={setPayment} label="Zahlungsart" />
          <div className="rf-card">
            <div className="wz-lbl">Beginn <span className="opt">optional</span></div>
            <DateButton value={startDate} onChange={setStartDate} optional placeholder="Datum wählen" label="Beginn" />
            <Switch label="Unbefristet" sub="läuft bis auf Weiteres" on={open} onChange={setOpen} />
            {!open && (<><div className="wz-lbl">Ende</div><DateButton value={endDate} onChange={setEndDate} optional placeholder="Datum wählen" label="Ende" /></>)}
          </div>
          <div className="rf-hint">Betrag, Frequenz, Beginn und Ende gelten in Finanzen mit. Änderst du dort einen einzelnen Monat, bleibt das Fahrzeug unverändert.</div>
        </div>
      </WizardFrame>
    </SheetShell>
  );
}

// ── Kilometerstand eintragen ────────────────────────────────────────────
export function OdometerSheet({ vehicle, currentKm, onClose, onSaved, showToast }) {
  const [km, setKm] = useState(currentKm != null ? String(currentKm) : '');
  const [date, setDate] = useState(todayIso());
  const [busy, setBusy] = useState(false);
  const kmNum = intOrNull(km);
  const lower = kmNum != null && currentKm != null && kmNum < currentKm;

  async function save() {
    if (kmNum == null) return;
    setBusy(true);
    try { await addOdometer(vehicle.id, kmNum, date); onSaved?.(); onClose(); }
    catch (e) { showToast?.(e.message || 'Speichern fehlgeschlagen'); setBusy(false); }
  }
  return (
    <SheetShell onClose={onClose} wizard>
      <WizardFrame title="Kilometerstand" sub={vehicle.name} onClose={onClose} stepKey="km"
        footer={<WizardFoot one hint={kmNum == null ? 'Noch nötig: Kilometerstand' : null}><Button onClick={save} disabled={kmNum == null || busy}>Speichern</Button></WizardFoot>}>
        <div className="rf-form">
          <label className="wz-lbl" htmlFor="od-km">Kilometerstand</label>
          <input id="od-km" className="wz-input hero" inputMode="numeric" autoFocus value={km} onChange={(e) => setKm(e.target.value.replace(/\D/g, '').slice(0, 7))} placeholder="48320" autoComplete="off" />
          {lower && <div className="rf-hint veh-warn">Der Stand ist niedriger als der letzte Eintrag ({currentKm.toLocaleString('de-DE')} km).</div>}
          <div className="wz-lbl">Datum</div>
          <DateButton value={date} onChange={(d) => setDate(d || todayIso())} label="Datum" />
        </div>
      </WizardFrame>
    </SheetShell>
  );
}

// ── Reifenart ändern ("Gewechselt") ─────────────────────────────────────
export function TireSheet({ vehicle, onClose, onSaved, showToast }) {
  const [tire, setTire] = useState(vehicle.tire_type || '');
  async function save() {
    try { await saveVehicle({ id: vehicle.id, name: vehicle.name, tire_type: tire || null }); onSaved?.(); onClose(); }
    catch (e) { showToast?.(e.message || 'Speichern fehlgeschlagen'); }
  }
  return (
    <SheetShell onClose={onClose} wizard>
      <WizardFrame title="Reifen" sub={vehicle.name} onClose={onClose} stepKey="tire"
        footer={<WizardFoot one><Button onClick={save}>Speichern</Button></WizardFoot>}>
        <div className="rf-form">
          <div className="wz-lbl">Aktuelle Reifen</div>
          <ChipGroup options={TIRE_TYPES} value={tire} onChange={setTire} optional label="Aktuelle Reifen" />
          <div className="rf-hint">Sommerreifen: Hinweis ab 1. Oktober. Winterreifen: Hinweis ab 1. April. Allwetterreifen: kein Hinweis.</div>
        </div>
      </WizardFrame>
    </SheetShell>
  );
}
