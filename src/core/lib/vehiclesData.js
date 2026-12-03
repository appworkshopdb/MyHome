// src/core/lib/vehiclesData.js
// Supabase-Zugriffe der Fahrzeuge (Tabellen veh_*, Migration supabase/vehicles_migration.sql).
// Liegt in core/lib, weil auch der Hub die Fristen liest. Muster wie shoData.js:
// owner_id aus dem JWT, Soft Delete über deleted_at.

import { getSupabase } from './supabaseClient.js';
import { SESSION_STORAGE_KEY } from './rawAuth.js';
import { createVehicleExpense, voidVehicleExpense, saveVehicleFixTemplate, deleteVehicleFixTemplate } from './financeBridge.js';
import { LOG_KINDS, isElectric, todayIso, parseIso } from './vehiclesLogic.js';

function ownerId() {
  try {
    const token = JSON.parse(localStorage.getItem(SESSION_STORAGE_KEY) || '{}').access_token;
    return JSON.parse(atob(token.split('.')[1])).sub;
  } catch { throw new Error('Nicht eingeloggt oder Token ungültig'); }
}

export const isMissingTable = (e) => Boolean(e) && (e.code === '42P01' || e.code === 'PGRST205' || /veh_|schema cache|does not exist/i.test(e.message || ''));

// Fahrzeuge, Fristen und Kilometerstände in einem Rutsch (Garage und Hub-Kachel)
export async function loadGarage() {
  const sb = getSupabase();
  const [v, d, o] = await Promise.all([
    sb.from('veh_vehicles').select('*').is('deleted_at', null).order('created_at', { ascending: true }),
    sb.from('veh_deadlines').select('*').is('deleted_at', null),
    sb.from('veh_odometer').select('vehicle_id, read_date, km').is('deleted_at', null),
  ]);
  for (const r of [v, d, o]) if (r.error) throw r.error;
  const odometer = {};
  for (const r of o.data) (odometer[r.vehicle_id] ||= []).push(r);
  return { vehicles: v.data, deadlines: d.data, odometer };
}

export async function saveVehicle(vehicle) {
  const body = { ...vehicle, owner_id: ownerId() };
  const run = (b) => {
    const q = getSupabase().from('veh_vehicles');
    return (vehicle.id ? q.update(b).eq('id', vehicle.id) : q.insert(b)).select().single();
  };
  let { data, error } = await run(body);
  // Spalte tire_type fehlt noch (Migration vehicles_tires_migration.sql): ohne sie speichern
  if (error && 'tire_type' in body && /tire_type|PGRST204|schema cache/i.test(`${error.code} ${error.message}`)) {
    const { tire_type: _t, ...rest } = body;
    ({ data, error } = await run(rest));
  }
  if (error) throw error;
  return data;
}

// Fahrzeug entfernen: Soft Delete, Fixposten bleiben in Finanzen (Verweis wird gelöst)
export async function deleteVehicle(id) {
  const sb = getSupabase();
  const now = new Date().toISOString();
  const { error } = await sb.from('veh_vehicles').update({ deleted_at: now }).eq('id', id);
  if (error) throw error;
  await sb.from('veh_deadlines').update({ deleted_at: now }).eq('vehicle_id', id);
}

export async function addOdometer(vehicleId, km, date = todayIso(), source = 'manuell') {
  const { error } = await getSupabase().from('veh_odometer')
    .insert({ owner_id: ownerId(), vehicle_id: vehicleId, km, read_date: date, source });
  if (error) throw error;
}

export async function loadOdometer(vehicleId) {
  const { data, error } = await getSupabase().from('veh_odometer')
    .select('*').eq('vehicle_id', vehicleId).is('deleted_at', null).order('read_date', { ascending: false });
  if (error) throw error;
  return data;
}

export async function saveDeadline(dl) {
  const body = { ...dl, owner_id: ownerId() };
  const q = getSupabase().from('veh_deadlines');
  const { data, error } = await (dl.id ? q.update(body).eq('id', dl.id) : q.insert(body)).select().single();
  if (error) throw error;
  return data;
}
export async function deleteDeadline(id) {
  const { error } = await getSupabase().from('veh_deadlines').update({ deleted_at: new Date().toISOString() }).eq('id', id);
  if (error) throw error;
}

export async function loadLogs(vehicleId) {
  const { data, error } = await getSupabase().from('veh_logs')
    .select('*').eq('vehicle_id', vehicleId).is('deleted_at', null)
    .order('log_date', { ascending: false }).order('created_at', { ascending: false });
  if (error) throw error;
  return data;
}

// Logbuch-Eintrag speichern. Mit Kosten wird ein Posten in Finanzen unter "Variable Kosten"
// gebucht (Zahlungsart wie dort); der Kilometerstand wandert in den Verlauf.
export async function addLog(vehicle, log) {
  const sb = getSupabase();
  let finId = null;
  if (log.cost > 0) {
    const kind = LOG_KINDS[log.kind] || 'Fahrzeug';
    const unit = isElectric(vehicle.fuel) ? 'kWh' : 'l';
    const fin = await createVehicleExpense({
      name: `${vehicle.name}: ${kind}`,
      amount: log.cost,
      payment: log.payment || 'Bank',
      note: [log.amount ? `${String(log.amount).replace('.', ',')} ${unit}` : '', log.place, log.note].filter(Boolean).join(' · ') || null,
      date: parseIso(log.log_date),
    });
    finId = fin?.id || null;
  }
  const { data, error } = await sb.from('veh_logs')
    .insert({ owner_id: ownerId(), vehicle_id: vehicle.id, ...log, fin_entry_id: finId })
    .select().single();
  if (error) {
    if (finId) await voidVehicleExpense(finId).catch(() => {});
    throw error;
  }
  if (log.km != null) await addOdometer(vehicle.id, log.km, log.log_date, log.kind).catch(() => {});
  return data;
}

export async function deleteLog(log) {
  const { error } = await getSupabase().from('veh_logs').update({ deleted_at: new Date().toISOString() }).eq('id', log.id);
  if (error) throw error;
  if (log.fin_entry_id) await voidVehicleExpense(log.fin_entry_id).catch(() => {});
}

// Fixposten (Versicherung/Kfz-Steuer): Vorlagen in fin_fixtemplates mit vehicle_id
export async function loadFixCosts(vehicleId) {
  const { data, error } = await getSupabase().from('fin_fixtemplates')
    .select('*').eq('vehicle_id', vehicleId).is('deleted_at', null);
  if (error) throw error;
  return data;
}
export async function loadAllFixCosts() {
  const { data, error } = await getSupabase().from('fin_fixtemplates')
    .select('*').not('vehicle_id', 'is', null).is('deleted_at', null);
  if (error) throw error;
  return data;
}
export const saveFixCost = (tpl) => saveVehicleFixTemplate(tpl);
export const deleteFixCost = (id) => deleteVehicleFixTemplate(id);
