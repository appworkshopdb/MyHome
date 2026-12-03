-- Eigene Kalendereinträge: Farbe pro Eintrag.
-- Nur ADDITIV (Staging und Produktion teilen ein Backend), idempotent.
-- Einspielen: docker exec -i supabase-db psql -U postgres -d postgres < supabase/calendar_own_entries_migration.sql
-- Eigene Einträge nutzen calendar_events mit source_module = 'own'; die vorhandene RLS-Policy
-- ("eigene Calendar Events", auth.uid() = owner_id) gilt unverändert.
alter table public.calendar_events add column if not exists color text;
comment on column public.calendar_events.color is 'Farbname eigener Einträge (green, blue, teal, orange, pink, violet, red, grey); NULL = Standard (green)';
