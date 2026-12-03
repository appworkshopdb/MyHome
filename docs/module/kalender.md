# Kalender

Aus `CLAUDE.md` ausgelagert (17.11.2026). Vor Arbeit an diesem Bereich lesen; Änderungen hier pflegen, nicht in `CLAUDE.md`.

## Google-Kalender-Integration (Kurzüberblick)

Tabellen: `oauth_states` (CSRF-State, mit `expires_at`), `google_calendar_connections`
(1 Zeile/User, Vault-Secret-ID), `google_calendars` (Liste der Google-Kalender
des Users inkl. `color`, `summary`, `sync_enabled`), `calendar_events`
(vereinheitlichte Events-Tabelle, Google-Zeilen mit `source_module='google'`,
Unique-Constraint `calendar_events_google_uidx` auf
`(owner_id, google_calendar_id, google_event_id)`).

`google_calendars.sync_enabled` existiert bereits in der DB, wird aber vom
Frontend noch nicht genutzt — geplantes Feature: echtes Ein-/Ausblenden
einzelner Google-Kalender (wie in Googles eigener Kalenderliste), noch nicht
umgesetzt.

## Eigene Einträge, Ansichten und Wizard (Stand 03.12.2026)

- **Eigene Einträge:** `calendar_events.source_module = 'own'`, Farbe in der neuen Spalte `color` (Schlüssel `green|blue|teal|orange|pink|violet|red|grey`, Tokens `--cal-*` in `base.css`/`themes.css`). Migration `supabase/calendar_own_entries_migration.sql` (additiv). Ohne Migration speichert `saveOwnEntry` ohne Farbe weiter.
- **Wizard:** `CalendarEntryWizard.jsx`, drei Schritte (Was / Wann / Details). Schritt 3: Vorschau, Erinnerung (Presets 15 Min / 1 Std / 1 Tag oder benutzerdefiniert mit Kalender + Zeit-Rad, Warnung wenn nach dem Termin), Farbe, Notiz. Erinnerung wird nur in `reminder_minutes` gespeichert, es gibt noch keinen Push dafür.
- **Ansichten:** Monat ist Standard, Reihenfolge Monat / Woche / Agenda. Woche und Agenda nutzen die dichten Zeilen aus `CalendarDense.jsx` (Name links, Uhrzeit rechts, ganztägig rechts leer). Der +-Knopf (`calview-add-fab`) legt einen neuen Eintrag an.
- Eigene Einträge lassen sich im Detail-Sheet bearbeiten und löschen (Soft-Delete); sie erscheinen auch im Hub-Tagesplan.
- `google-calendar-sync` setzt `done` beim Upsert nicht mehr zurück (neu ausrollen).
