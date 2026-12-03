-- Fahrzeuge: aktuelle Reifenart (Sommer, Winter, Allwetter).
-- Daraus entsteht nur ein Hinweis (Winterreifen → ab 1. April "Sommerreifen aufziehen?",
-- Sommerreifen → ab 1. Oktober "Winterreifen aufziehen?"), keine Frist.
-- Additiv und idempotent. Ohne die Spalte läuft die App weiter, speichert aber keine Reifenart.
--
--   docker exec -i supabase-db psql -U postgres -d postgres -v ON_ERROR_STOP=1 \
--     < supabase/vehicles_tires_migration.sql

alter table public.veh_vehicles add column if not exists tire_type text
  check (tire_type is null or tire_type in ('sommer','winter','allwetter'));

notify pgrst, 'reload schema';
