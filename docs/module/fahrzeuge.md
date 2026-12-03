# Fahrzeuge (`vehicles`)

Modul seit 03.12.2026, Farbfamilie **Petrol** (`--mod-car-*`, `data-module="vehicles"`, `.tone-car`). Route `#/vehicles` (Garage) und `#/vehicles/<id>` (ein Fahrzeug mit Tabs Übersicht | Logbuch | Kosten). Siebter Punkt der Bottom-Nav, Kachel „Fahrzeuge“ im Hub (zeigt die schlechteste Frist).

## Daten (Migration `supabase/vehicles_migration.sql`, additiv, RLS `auth.uid() = owner_id`, `anon` ohne Rechte)
- `veh_vehicles` Name, Marke, Modell, Baujahr, Kennzeichen, Antrieb (`fuel`, Dropdown mit Suche, 9 Werte in `FUEL_OPTIONS`).
- `veh_odometer` Kilometerverlauf (`read_date`, `km`, `source`). Aktueller Stand = Maximum. Jede Tankung/Werkstatt mit km schreibt hier mit.
- `veh_deadlines` drei Arten: `tuev`, `inspektion`, `oel` (je Fahrzeug eine; `reifen` bleibt im Schema, wird aber nicht mehr genutzt). `due_date` und/oder `due_km`, `interval_months`/`interval_km`. Abhaken legt die nächste Frist an (`rollDeadline`).
- `veh_logs` Logbuch: `tanken`, `laden`, `tuev`, `inspektion`, `oel`, `reifen`, `sonstiges` mit Kosten, Menge (l/kWh), Werkstatt, Notiz, Zahlungsart, `fin_entry_id`.
- Ohne Migration zeigt die Garage den Hinweis „Tabellen fehlen“; der Hub bleibt auf „Fahrzeug anlegen“.

## Reifen (keine Frist)
`veh_vehicles.tire_type` (`sommer`|`winter`|`allwetter`, Migration `vehicles_tires_migration.sql`). Winterreifen → ab 1. April Hinweis „Sommerreifen aufziehen?“, Sommerreifen → ab 1. Oktober „Winterreifen aufziehen?“ (`tireHint` in `vehiclesLogic.js`), Allwetter: kein Hinweis. Hinweis in Fahrzeug-Übersicht (Karte mit „Gewechselt“), Garage-Karte und Hub-Kachel; „Gewechselt“ ändert nur die Reifenart, ohne Logbuch oder Kosten. Rechtlich gibt es kein festes Datum (situative Winterreifenpflicht, § 2 Abs. 3a StVO; Faustregel „O bis O“).

## Finanzen-Anbindung
- **Tanken/Laden und Werkstatt-Kosten** → Posten in „Variable Kosten“ (`createVehicleExpense` in `core/lib/financeBridge.js`), Zahlungsart wie in Finanzen (Bar, Sparschwein, Gutschein sofort bezahlt). Löschen im Logbuch storniert den Posten mit.
- **Versicherung und Kfz-Steuer** sind Fixposten-Vorlagen in `fin_fixtemplates` mit den neuen Spalten `vehicle_id`, `vehicle_kind` (`versicherung`|`steuer`). Eine Zeile, zwei Ansichten: Fahrzeug und Finanzen lesen dieselbe Vorlage (Frequenz Monatlich/Quartal/Halbjahr/Jahr, Beginn, Ende, Zahlungsart). Änderung an der Vorlage gilt in beiden. Ein einzelner Monat, den man in Finanzen ändert, sperrt nur diesen Posten (`template_locked`) und lässt die Vorlage und damit das Fahrzeug unberührt.
- Module importieren nicht voneinander: Finanzen meldet seine Speichern/Löschen-Funktionen in `modules/finance/bridge.js` an (`registerFixTemplateApi`), das Fahrzeugmodul ruft sie über `financeBridge.js` auf.

## Code
- Logik und Daten in `core/lib/vehiclesLogic.js` / `vehiclesData.js` (der Hub braucht die Ampel).
- Ampel: überfällig (Datum vorbei oder km erreicht), bald (≤ 30 Tage oder ≤ 1.000 km), sonst in Ordnung. Kilometer werden über die Jahresfahrleistung (aus dem Verlauf, sonst 12.000) in Tage umgerechnet, damit „was zuerst eintritt“ gilt.
- Eingaben: `modules/vehicles/components/sheets.jsx` (Fahrzeug-Wizard, Frist, Tanken/Laden, Fixkosten, Kilometer). Plus-Knopf legt ein Fahrzeug an (`sheets.jsx` → Sheet-Registry `vehicles.quick`), im Fahrzeug ist er ausgeblendet (`data-veh-detail`).

## Noch offen (nicht gebaut)
- Fristen im Kalender und im Tagesplan, Push-Kategorie „Fahrzeuge“ (30/7/1 Tag vorher).
- Beleg-Scan für Tankbeleg/Werkstattrechnung, Fahrzeugfoto, Reifensätze, Dokumente, Notfallkarte, Verkaufsmappe.
- Fixposten, der in Finanzen gelöscht wird, verschwindet nur still aus dem Fahrzeug.
