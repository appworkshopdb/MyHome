-- Fahrzeuge (Modul "vehicles"): Fahrzeuge, Kilometerstände, Fristen, Logbuch.
-- Dazu Verweis vom Fixposten (fin_fixtemplates) auf das Fahrzeug, damit Versicherung
-- und Kfz-Steuer in den Fahrzeugen UND in Finanzen (Fixkosten) erscheinen.
--
-- Rein additiv und idempotent (Staging und Produktion teilen das Backend).
-- RLS: nur der Besitzer (auth.uid() = owner_id); anon hat keine Rechte.
--
-- Einspielen auf dem Server:
--   docker exec -i supabase-db psql -U postgres -d postgres -v ON_ERROR_STOP=1 \
--     < supabase/vehicles_migration.sql
-- Danach prüfen (muss 0 bleiben):
--   select count(*) from information_schema.role_table_grants
--    where table_schema='public' and grantee='anon';

create table if not exists public.veh_vehicles (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users (id) on delete cascade,
  name        text not null,
  brand       text,
  model       text,
  build_year  int,
  plate       text,
  fuel        text,
  color       text,
  sold_at     date,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);

create table if not exists public.veh_odometer (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users (id) on delete cascade,
  vehicle_id  uuid not null references public.veh_vehicles (id) on delete cascade,
  read_date   date not null,
  km          int  not null check (km >= 0),
  source      text not null default 'manuell',
  created_at  timestamptz not null default now(),
  deleted_at  timestamptz
);

create table if not exists public.veh_deadlines (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null references auth.users (id) on delete cascade,
  vehicle_id      uuid not null references public.veh_vehicles (id) on delete cascade,
  kind            text not null check (kind in ('tuev','inspektion','oel','reifen')),
  due_date        date,
  due_km          int,
  interval_months int,
  interval_km     int,
  last_done_date  date,
  note            text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz
);
create unique index if not exists veh_deadlines_one_per_kind
  on public.veh_deadlines (vehicle_id, kind) where deleted_at is null;

create table if not exists public.veh_logs (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null references auth.users (id) on delete cascade,
  vehicle_id    uuid not null references public.veh_vehicles (id) on delete cascade,
  kind          text not null check (kind in ('tanken','laden','tuev','inspektion','oel','reifen','sonstiges')),
  log_date      date not null,
  km            int,
  cost          numeric check (cost is null or cost >= 0),
  amount        numeric,          -- Liter oder kWh
  place         text,             -- Werkstatt / Tankstelle
  note          text,
  payment       text,
  fin_entry_id  uuid,             -- gebuchter Posten in fin_entries (Variable Kosten)
  created_at    timestamptz not null default now(),
  deleted_at    timestamptz
);

create index if not exists veh_odometer_vehicle on public.veh_odometer (vehicle_id, read_date desc) where deleted_at is null;
create index if not exists veh_logs_vehicle on public.veh_logs (vehicle_id, log_date desc) where deleted_at is null;

drop trigger if exists trg_veh_vehicles_updated on public.veh_vehicles;
create trigger trg_veh_vehicles_updated before update on public.veh_vehicles for each row execute function public.set_updated_at();
drop trigger if exists trg_veh_deadlines_updated on public.veh_deadlines;
create trigger trg_veh_deadlines_updated before update on public.veh_deadlines for each row execute function public.set_updated_at();

alter table public.veh_vehicles  enable row level security;
alter table public.veh_odometer  enable row level security;
alter table public.veh_deadlines enable row level security;
alter table public.veh_logs      enable row level security;

do $$ begin
  if not exists (select 1 from pg_policies where tablename='veh_vehicles' and policyname='eigene Fahrzeuge') then
    create policy "eigene Fahrzeuge" on public.veh_vehicles for all to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
  end if;
  if not exists (select 1 from pg_policies where tablename='veh_odometer' and policyname='eigene Kilometerstände') then
    create policy "eigene Kilometerstände" on public.veh_odometer for all to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
  end if;
  if not exists (select 1 from pg_policies where tablename='veh_deadlines' and policyname='eigene Fristen') then
    create policy "eigene Fristen" on public.veh_deadlines for all to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
  end if;
  if not exists (select 1 from pg_policies where tablename='veh_logs' and policyname='eigenes Logbuch') then
    create policy "eigenes Logbuch" on public.veh_logs for all to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
  end if;
end $$;

revoke all on public.veh_vehicles, public.veh_odometer, public.veh_deadlines, public.veh_logs from anon;
grant select, insert, update, delete on public.veh_vehicles, public.veh_odometer, public.veh_deadlines, public.veh_logs to authenticated;

-- Fixposten (Versicherung, Kfz-Steuer) gehören einem Fahrzeug. Die Vorlage in
-- fin_fixtemplates ist die einzige Quelle: Finanzen und Fahrzeuge lesen dieselbe Zeile.
-- Ein Posten, den man in Finanzen nur für einen Monat ändert, ändert die Vorlage nicht.
alter table public.fin_fixtemplates add column if not exists vehicle_id uuid references public.veh_vehicles (id) on delete set null;
alter table public.fin_fixtemplates add column if not exists vehicle_kind text check (vehicle_kind is null or vehicle_kind in ('versicherung','steuer'));

notify pgrst, 'reload schema';
