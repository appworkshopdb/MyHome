// modules/vehicles/components/views.jsx
// Ansichten: Garage (Übersicht), Fahrzeug-Übersicht, Logbuch, Kosten.

import { useMemo } from 'react';
import Icon from '../../../core/components/Icon';
import { EmptyState } from '../../../core/components/ui';
import {
  DEADLINE_KINDS, DEADLINE_ORDER, LOG_KINDS, avgConsumption, tireHint, tireLabel, currentKm, deadlineStatus, estimateKmPerYear,
  fmtDateDe, fmtEur, fmtEur0, fmtKm, fmtMonthYear, isElectric, lastReading, yearCosts,
} from '../../../core/lib/vehiclesLogic';

const STATE_LABEL = { overdue: 'Überfällig', soon: 'Bald', ok: 'In Ordnung', none: '' };
const PILL = { overdue: 'r', soon: 'w', ok: 'o', none: '' };

export function vehicleSubtitle(v) {
  return [[v.brand, v.model].filter(Boolean).join(' '), v.fuel, v.build_year].filter(Boolean).join(' · ');
}

export function Plate({ plate }) {
  return plate ? <span className="veh-plate">{plate}</span> : null;
}

// Schlechteste Frist eines Fahrzeugs (für Garage-Karte)
export function worstDeadline(deadlines, km, kpy) {
  let best = null;
  for (const d of deadlines.filter((x) => DEADLINE_KINDS[x.kind])) {
    const st = deadlineStatus(d, km, kpy);
    if (st.state === 'none') continue;
    if (!best || st.urgencyDays < best.st.urgencyDays) best = { d, st };
  }
  return best;
}

// ── Garage ──────────────────────────────────────────────────
export function GarageView({ garage, onOpen, onAdd }) {
  const { vehicles, deadlines, odometer } = garage;
  if (vehicles.length === 0) {
    return (
      <EmptyState
        title="Noch kein Fahrzeug"
        text="Lege dein Auto an und behalte TÜV, Inspektion, Ölwechsel und Reifen im Blick."
        action={{ label: 'Fahrzeug anlegen', onClick: onAdd }}
      />
    );
  }
  return (
    <div className="veh-garage">
      {vehicles.map((v) => {
        const rows = odometer[v.id] || [];
        const km = currentKm(rows);
        const w = worstDeadline(deadlines.filter((d) => d.vehicle_id === v.id), km, estimateKmPerYear(rows));
        const state = w?.st.state || 'none';
        return (
          <button key={v.id} type="button" className="veh-card" onClick={() => onOpen(v.id)}>
            <span className="veh-card-art" aria-hidden="true"><Icon name="car" size={56} strokeWidth={1.2} /></span>
            <span className="veh-card-body">
              <span className="veh-card-top">
                <span><b className="veh-card-name">{v.name}</b><small>{vehicleSubtitle(v)}</small></span>
                <Plate plate={v.plate} />
              </span>
              <span className="veh-row-wrap">
                <span className="veh-chip">{fmtKm(km)}</span>
                <span className={`veh-pill ${PILL[state]}`}>{state === 'none' ? 'Keine Fristen' : STATE_LABEL[state]}</span>
              </span>
              {tireHint(v) && <span className="veh-pill w veh-tirepill">{tireHint(v).text}</span>}
              {w && (
                <span className="veh-next">
                  <b>{DEADLINE_KINDS[w.d.kind].label}</b>
                  <span className="veh-bar"><i className={PILL[state]} style={{ width: `${Math.round(w.st.progress * 100)}%` }} /></span> {/* pruefer:ok Fortschritt */}
                  <small>{w.st.short}</small>
                </span>
              )}
            </span>
          </button>
        );
      })}
      <button type="button" className="veh-add" onClick={onAdd}><Icon name="plus" size={20} /> Fahrzeug hinzufügen</button>
    </div>
  );
}

// ── Fahrzeug: Übersicht ─────────────────────────────────────
export function VehicleOverview({ vehicle, deadlines, odometer, logs, onRefuel, onOdometer, onDeadline, onLogs, onTire, onTireSwitch }) {
  const km = currentKm(odometer);
  const last = lastReading(odometer);
  const kpy = estimateKmPerYear(odometer);
  const electric = isElectric(vehicle.fuel);
  const byKind = Object.fromEntries(deadlines.map((d) => [d.kind, d]));
  const year = new Date().getFullYear();
  const kmYear = kpy ? `≈ ${kpy.toLocaleString('de-DE')} km / Jahr` : null;

  const rows = DEADLINE_ORDER.map((k) => ({ k, d: byKind[k] })).sort((a, b) => {
    const sa = a.d ? deadlineStatus(a.d, km, kpy) : null; const sb = b.d ? deadlineStatus(b.d, km, kpy) : null;
    return (sa ? sa.urgencyDays ?? 1e9 : 1e10) - (sb ? sb.urgencyDays ?? 1e9 : 1e10);
  });
  const spent = useMemo(() => logs.filter((l) => l.log_date?.startsWith(String(year))).reduce((s, l) => s + Number(l.cost || 0), 0), [logs, year]);

  return (
    <>
      <div className="veh-hero">
        <div className="veh-hero-top"><span className="veh-eb">{vehicleSubtitle(vehicle) || 'Fahrzeug'}</span><Plate plate={vehicle.plate} /></div>
        <div className="veh-big">{km != null ? fmtKm(km) : 'Kilometerstand?'}</div>
        <div className="veh-meta">
          {last && <span>Stand {fmtDateDe(last.read_date)}</span>}
          {kmYear && <span>{kmYear}</span>}
        </div>
        <div className="veh-hero-acts">
          <button type="button" className="veh-act primary" onClick={onRefuel}><Icon name={electric ? 'bolt' : 'fuel'} size={20} /> Tanken / Laden</button>
          <button type="button" className="veh-act" onClick={onOdometer}><Icon name="gauge" size={18} /> km</button>
        </div>
      </div>

      {tireHint(vehicle) && (
        <div className="veh-tipcard">
          <span className="veh-badge"><Icon name="tire" size={22} /></span>
          <span className="veh-tile-body"><b>{tireHint(vehicle).text}</b><small>{tireLabel(vehicle.tire_type)} sind aktuell eingetragen</small></span>
          <button type="button" className="veh-tipbtn" onClick={() => onTireSwitch(tireHint(vehicle).switchTo)}>Gewechselt</button>
        </div>
      )}

      <div className="veh-sub">Fristen</div>
      <div className="veh-list">
        {rows.map(({ k, d }) => {
          const meta = DEADLINE_KINDS[k];
          if (!d) {
            return (
              <button key={k} type="button" className="veh-tile veh-tile--empty" onClick={() => onDeadline(k, null)}>
                <span className="veh-badge"><Icon name={meta.icon} size={22} /></span>
                <span className="veh-tile-body"><b>{meta.label}</b><small>Noch keine Frist</small></span>
                <span className="veh-plus"><Icon name="plus" size={18} /></span>
              </button>
            );
          }
          const st = deadlineStatus(d, km, kpy);
          const when = [d.due_date ? (k === 'tuev' ? `fällig ${fmtMonthYear(d.due_date)}` : `fällig ${fmtDateDe(d.due_date)}`) : null, d.due_km != null ? `bei ${fmtKm(d.due_km)}` : null].filter(Boolean).join(' oder ');
          return (
            <button key={k} type="button" className="veh-tile" onClick={() => onDeadline(k, d)}>
              <span className="veh-badge"><Icon name={meta.icon} size={22} /></span>
              <span className="veh-tile-body">
                <b>{meta.label}</b><small>{when}</small>
                <span className="veh-bar"><i className={PILL[st.state]} style={{ width: `${Math.round(st.progress * 100)}%` }} /></span> {/* pruefer:ok Fortschritt */}
              </span>
              <span className={`veh-pill ${PILL[st.state]}`}>{st.short}</span>
            </button>
          );
        })}
      </div>

      <button type="button" className="veh-tile veh-tile--tire" onClick={onTire}>
        <span className="veh-badge"><Icon name="tire" size={22} /></span>
        <span className="veh-tile-body"><b>Reifen</b><small>{tireLabel(vehicle.tire_type) || 'Noch nicht gewählt'}</small></span>
        <span className="veh-plus"><Icon name="edit" size={18} /></span>
      </button>

      <div className="veh-sub">Zuletzt im Logbuch</div>
      {logs.length === 0 ? (
        <div className="veh-hint">Noch nichts eingetragen. {electric ? 'Laden' : 'Tanken'} oder eine Frist als erledigt eintragen füllt das Logbuch.</div>
      ) : (
        <div className="veh-list">
          {logs.slice(0, 3).map((l) => <LogRow key={l.id} log={l} fuelElectric={electric} />)}
          <button type="button" className="veh-link" onClick={onLogs}>Ganzes Logbuch</button>
        </div>
      )}
      {spent > 0 && <div className="veh-hint">Ausgaben {year} im Logbuch: {fmtEur0(spent)}</div>}
    </>
  );
}

function LogRow({ log, fuelElectric }) {
  const unit = log.kind === 'laden' ? 'kWh' : 'l';
  const title = log.kind === 'tanken' || log.kind === 'laden'
    ? `${LOG_KINDS[log.kind]}${log.amount ? ` · ${String(log.amount).replace('.', ',')} ${unit}` : ''}`
    : LOG_KINDS[log.kind];
  return (
    <div className="veh-tile veh-tile--log">
      <span className="veh-badge"><Icon name={log.kind === 'tanken' ? 'fuel' : log.kind === 'laden' ? 'bolt' : log.kind === 'reifen' ? 'tire' : 'wrench'} size={22} /></span>
      <span className="veh-tile-body">
        <b>{title}</b>
        <small>{[fmtDateDe(log.log_date), log.km != null ? fmtKm(log.km) : null, log.place].filter(Boolean).join(' · ')}</small>
      </span>
      {log.cost != null && <span className="veh-amt">{fmtEur0(log.cost)}</span>}
    </div>
  );
}

// ── Logbuch ─────────────────────────────────────────────────
export function VehicleLog({ logs, vehicle, onDelete, onRefuel }) {
  const electric = isElectric(vehicle.fuel);
  if (logs.length === 0) {
    return <EmptyState title="Logbuch ist leer" text="Tankungen und erledigte Fristen erscheinen hier mit Kosten, Kilometerstand und Werkstatt." action={{ label: electric ? 'Laden eintragen' : 'Tanken eintragen', onClick: onRefuel }} />;
  }
  const groups = [];
  for (const l of logs) {
    const key = (l.log_date || '').slice(0, 7);
    const g = groups[groups.length - 1];
    if (g && g.key === key) g.items.push(l); else groups.push({ key, items: [l] });
  }
  const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  return (
    <>
      {groups.map((g) => (
        <section key={g.key}>
          <div className="veh-sub">{MONTHS[Number(g.key.slice(5, 7)) - 1]} {g.key.slice(0, 4)}</div>
          <div className="veh-list">
            {g.items.map((l) => (
              <div key={l.id} className="veh-logwrap">
                <LogRow log={l} />
                <button type="button" className="veh-del" aria-label="Eintrag löschen" onClick={() => onDelete(l)}><Icon name="trash" size={18} /></button>
              </div>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

// ── Kosten ──────────────────────────────────────────────────
export function VehicleCosts({ vehicle, logs, odometer, fixCosts, onFix, onEditFix }) {
  const year = new Date().getFullYear();
  const c = yearCosts(logs, fixCosts, year);
  const kpy = estimateKmPerYear(odometer);
  const km = currentKm(odometer);
  const cons = avgConsumption(logs, vehicle.fuel && isElectric(vehicle.fuel) ? ['laden'] : ['tanken']);
  const electric = isElectric(vehicle.fuel);
  // Kosten pro km: Jahreskosten / km des Jahres (aus dem Verlauf), sonst nicht anzeigen
  const yearRows = odometer.filter((r) => r.read_date?.startsWith(String(year)));
  const kmThisYear = yearRows.length >= 2 ? Math.max(...yearRows.map((r) => r.km)) - Math.min(...yearRows.map((r) => r.km)) : null;
  const perKm = kmThisYear > 0 ? c.total / kmThisYear : null;
  const parts = [
    { label: 'Fixkosten', value: c.fix, cls: 'a' },
    { label: electric ? 'Strom' : 'Kraftstoff', value: c.fuel, cls: 'b' },
    { label: 'Service & Reparatur', value: c.service, cls: 'c' },
    { label: 'Reifen & Sonstiges', value: c.other, cls: 'd' },
  ];
  const fixLabel = (t) => ({ monthly: 'Monatlich', quarterly: 'Quartal', biannually: 'Halbjahr', annually: 'Jahr' }[t.interval] || (t.quarterly ? 'Quartal' : 'Monatlich'));

  return (
    <>
      <div className="veh-card2">
        <div className="veh-eb on-light">Kosten {year}</div>
        <div className="veh-big on-light">{fmtEur0(c.total)}</div>
        <div className="veh-meta on-light">{perKm ? `≈ ${fmtEur(perKm)} pro km` : 'Kosten pro km folgen mit mehreren Kilometerständen'}</div>
        {c.total > 0 && (
          <>
            <div className="veh-dist">{parts.map((p) => p.value > 0 && <i key={p.label} className={p.cls} style={{ width: `${(p.value / c.total) * 100}%` }} />)}</div> {/* pruefer:ok Verteilungsbalken */}
            <div className="veh-leg">{parts.map((p) => (<div key={p.label}><s className={p.cls} /><span>{p.label}</span><b>{fmtEur0(p.value)}</b></div>))}</div>
          </>
        )}
      </div>

      <div className="veh-card2">
        <div className="veh-eb on-light">Fixkosten</div>
        <div className="veh-list">
          {fixCosts.length === 0 && <div className="veh-hint">Versicherung und Kfz-Steuer legst du hier an. Sie erscheinen dann auch in Finanzen unter Fixkosten.</div>}
          {fixCosts.map((t) => (
            <button key={t.id} type="button" className="veh-tile veh-tile--in" onClick={() => onEditFix(t)}>
              <span className="veh-badge"><Icon name={t.vehicle_kind === 'steuer' ? 'file' : 'shield'} size={22} /></span>
              <span className="veh-tile-body"><b>{t.vehicle_kind === 'steuer' ? 'Kfz-Steuer' : 'Versicherung'}</b>
                <small>{fixLabel(t)} · {t.start_date ? `seit ${fmtDateDe(t.start_date)}` : 'ohne Beginn'} · {t.is_open || !t.end_date ? 'unbefristet' : `bis ${fmtDateDe(t.end_date)}`}</small></span>
              <span className="veh-amt">{fmtEur0(t.amount)}</span>
            </button>
          ))}
          <button type="button" className="veh-add inner" onClick={onFix}><Icon name="plus" size={18} /> Fixkosten hinzufügen</button>
        </div>
        {fixCosts.length > 0 && <div className="veh-hint">In Finanzen als Fixkosten eingetragen.</div>}
      </div>

      <div className="veh-card2">
        <div className="veh-eb on-light">Verbrauch</div>
        <div className="veh-kpis">
          <div><small>Ø Verbrauch</small><b>{cons ? `${cons.toFixed(1).replace('.', ',')} ${electric ? 'kWh' : 'l'} / 100 km` : '–'}</b></div>
          <div><small>Kilometerstand</small><b>{fmtKm(km)}</b></div>
          <div><small>Fahrleistung</small><b>{kpy ? `${kpy.toLocaleString('de-DE')} km / Jahr` : '–'}</b></div>
          <div><small>Einträge</small><b>{logs.length}</b></div>
        </div>
        {!cons && <div className="veh-hint">Der Verbrauch erscheint ab der zweiten Tankung mit Menge und Kilometerstand.</div>}
      </div>
    </>
  );
}
