// modules/vehicles/VehiclesModule.jsx
//
// Fahrzeuge: Garage (Übersicht) → Fahrzeug (Übersicht | Logbuch | Kosten).
// Route: #/vehicles → Garage, #/vehicles/<id> → ein Fahrzeug.
// Daten und Rechenlogik liegen in core/lib (vehiclesData.js, vehiclesLogic.js),
// weil der Hub dieselben Fristen für seine Kachel braucht.

import { useCallback, useEffect, useState } from 'react';
import ModuleTopBar from '../../core/components/ModuleTopBar.jsx';
import { PageSkeleton, confirmDialog } from '../../core/components/ui';
import { useUi } from '../../core/lib/UiContext';
import { currentKm } from '../../core/lib/vehiclesLogic';
import {
  deleteLog, isMissingTable, loadFixCosts, loadGarage, loadLogs, loadOdometer, saveVehicle,
} from '../../core/lib/vehiclesData';
import { VEHICLES_CHANGED } from './events';
import { GarageView, VehicleCosts, VehicleLog, VehicleOverview } from './components/views.jsx';
import { DeadlineSheet, FixCostSheet, LogSheet, OdometerSheet, TireSheet, VehicleWizard } from './components/sheets.jsx';
import './vehicles.css';

const TABS = [['uebersicht', 'Übersicht'], ['logbuch', 'Logbuch'], ['kosten', 'Kosten']];

export default function VehiclesModule({ view, onNavigateView, hasWarnings }) {
  const { showToast } = useUi();
  const [garage, setGarage] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState('uebersicht');
  const [detail, setDetail] = useState({ logs: [], odometer: [], fixCosts: [] });
  const [sheet, setSheet] = useState(null); // { type, ...props }

  const vehicle = garage?.vehicles.find((v) => v.id === view) || null;

  const reload = useCallback(async () => {
    try {
      setGarage(await loadGarage());
      setError(null);
    } catch (e) {
      console.error('[vehicles]', e);
      setError(isMissingTable(e)
        ? 'Die Fahrzeug-Tabellen fehlen noch auf dem Server (Migration vehicles_migration.sql).'
        : 'Fahrzeuge konnten nicht geladen werden.');
      setGarage({ vehicles: [], deadlines: [], odometer: {} });
    }
  }, []);

  const reloadDetail = useCallback(async (id) => {
    if (!id) return;
    try {
      const [logs, odometer, fixCosts] = await Promise.all([loadLogs(id), loadOdometer(id), loadFixCosts(id).catch(() => [])]);
      setDetail({ logs, odometer, fixCosts });
    } catch (e) { console.error('[vehicles] detail', e); }
  }, []);

  useEffect(() => { reload(); }, [reload]);
  useEffect(() => { window.addEventListener(VEHICLES_CHANGED, reload); return () => window.removeEventListener(VEHICLES_CHANGED, reload); }, [reload]);
  useEffect(() => { setTab('uebersicht'); setDetail({ logs: [], odometer: [], fixCosts: [] }); reloadDetail(view); }, [view, reloadDetail]);

  // Im Fahrzeug hat der Kopf eigene Knöpfe: der globale Plus-Knopf (neues Fahrzeug) wird ausgeblendet
  useEffect(() => {
    const root = document.documentElement;
    if (view) root.setAttribute('data-veh-detail', ''); else root.removeAttribute('data-veh-detail');
    return () => root.removeAttribute('data-veh-detail');
  }, [view]);

  const refreshAll = useCallback(async () => { await reload(); await reloadDetail(view); }, [reload, reloadDetail, view]);
  const close = () => setSheet(null);
  const km = currentKm(detail.odometer);

  if (!garage) return (<><ModuleTopBar hasWarnings={hasWarnings} /><PageSkeleton /></>);

  async function removeLog(l) {
    if (!(await confirmDialog({ title: 'Eintrag löschen?', message: l.fin_entry_id ? 'Der gebuchte Posten in Finanzen wird mit entfernt.' : undefined }))) return;
    try { await deleteLog(l); await refreshAll(); showToast('Gelöscht'); } catch { showToast('Konnte nicht gelöscht werden'); }
  }

  // ── ein Fahrzeug ──
  if (view) {
    if (!vehicle) {
      return (<><ModuleTopBar onBack={() => onNavigateView(null)} title="Fahrzeug" hasWarnings={hasWarnings} />
        <div className="veh-content with-topbar-space"><div className="veh-hint">Dieses Fahrzeug gibt es nicht mehr.</div></div></>);
    }
    const dls = garage.deadlines.filter((d) => d.vehicle_id === vehicle.id);
    return (
      <>
        <ModuleTopBar onBack={() => onNavigateView(null)} title={vehicle.name} hasWarnings={hasWarnings}
          action={{ icon: 'edit', label: 'Fahrzeug bearbeiten', onClick: () => setSheet({ type: 'vehicle', edit: vehicle }) }} />
        <div className="veh-content with-topbar-space">
          <div className="veh-tabs" role="tablist">
            {TABS.map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{label}</button>
            ))}
          </div>
          {tab === 'uebersicht' && (
            <VehicleOverview vehicle={vehicle} deadlines={dls} odometer={detail.odometer} logs={detail.logs}
              onRefuel={() => setSheet({ type: 'log', mode: 'refuel' })}
              onOdometer={() => setSheet({ type: 'km' })}
              onDeadline={(kind, d) => setSheet({ type: 'deadline', kind, deadline: d })}
              onLogs={() => setTab('logbuch')}
              onTire={() => setSheet({ type: 'tire' })}
              onTireSwitch={async (to) => { try { await saveVehicle({ id: vehicle.id, name: vehicle.name, tire_type: to }); await refreshAll(); showToast('Reifenart geändert'); } catch { showToast('Konnte nicht gespeichert werden'); } }} />
          )}
          {tab === 'logbuch' && <VehicleLog logs={detail.logs} vehicle={vehicle} onDelete={removeLog} onRefuel={() => setSheet({ type: 'log', mode: 'refuel' })} />}
          {tab === 'kosten' && (
            <VehicleCosts vehicle={vehicle} logs={detail.logs} odometer={detail.odometer} fixCosts={detail.fixCosts}
              onFix={() => setSheet({ type: 'fix', item: null })} onEditFix={(t) => setSheet({ type: 'fix', item: t })} />
          )}
        </div>

        {sheet?.type === 'vehicle' && <VehicleWizard editVehicle={sheet.edit} showToast={showToast} onClose={close}
          onSaved={(v) => { if (v === null) onNavigateView(null); refreshAll(); }} />}
        {sheet?.type === 'log' && <LogSheet vehicle={vehicle} mode={sheet.mode} deadline={sheet.deadline} currentKm={km} showToast={showToast} onClose={close} onSaved={refreshAll} />}
        {sheet?.type === 'tire' && <TireSheet vehicle={vehicle} showToast={showToast} onClose={close} onSaved={refreshAll} />}
        {sheet?.type === 'km' && <OdometerSheet vehicle={vehicle} currentKm={km} showToast={showToast} onClose={close} onSaved={refreshAll} />}
        {sheet?.type === 'deadline' && (
          <DeadlineSheet vehicle={vehicle} kind={sheet.kind} deadline={sheet.deadline} showToast={showToast} onClose={close} onSaved={refreshAll}
            onDone={(kind, d) => setSheet({ type: 'log', mode: kind, deadline: d })} />
        )}
        {sheet?.type === 'fix' && <FixCostSheet vehicle={vehicle} item={sheet.item} showToast={showToast} onClose={close} onSaved={refreshAll} />}
      </>
    );
  }

  // ── Garage ──
  return (
    <>
      <ModuleTopBar hasWarnings={hasWarnings} />
      <div className="veh-content with-topbar-space">
        {error && <div className="toast toast-error veh-error">{error}</div>}
        <GarageView garage={garage} onOpen={(id) => onNavigateView(id)} onAdd={() => setSheet({ type: 'vehicle', edit: null })} />
      </div>
      {sheet?.type === 'vehicle' && <VehicleWizard editVehicle={sheet.edit} showToast={showToast} onClose={close}
        onSaved={(v) => { reload(); if (v) onNavigateView(v.id); }} />}
    </>
  );
}
