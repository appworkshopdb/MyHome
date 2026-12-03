# Design und Hub

Aus `CLAUDE.md` ausgelagert (17.11.2026). Vor Arbeit an diesem Bereich lesen; Änderungen hier pflegen, nicht in `CLAUDE.md`.

## Farbsystem und Hub-Layout (Front-End)

Warme Basis (`--raw-sand-*`, warmes Dunkelblau als Text; Dunkelmodus warm, `themes.css`) plus
EINE Farbfamilie je Modul: Finanzen Blau, Ernährung Grün, Sport Koralle, Gewohnheiten Gold,
Einkauf Mandarine (Orange); Hub-Funktionen (Termine, Aufgaben, Kalender) neutral (`--mod-n-*`). Tokens je
Familie in `base.css`/`themes.css`: `--mod-<fin|food|sport|hab|shop>-` + `tint|ink|ac|on|deep|hero|hero-ink|pill`
(`deep` = Text auf hellem Grund, AA; `ac`/`on` = Füllung + Schrift darauf). `App.jsx` setzt
`data-module` auf `<html>`, solange ein Modul offen ist; dann mappt `base.css` `--m-*` und die
Aktionsfarbe (`--action-primary`) auf die Familie, Nav-Pille/Plus-Knopf nutzen `--m-ac`/`--m-on`.
Einzelne Kacheln außerhalb eines Moduls (Hub) bekommen die Familie per Klasse `.tone-<familie>` (`--t-*`).
Neue Familie/Farbe nur als Token ergänzen, nie als Hex in Komponenten; Farbe ist nie das einzige
Zeichen (Symbol + Name bleiben). Kontraste vor Änderungen nachrechnen (Text ≥ 4,5:1).

Die neue Optik steht in `styles/design-v2.css` (zuletzt geladene Datei; übersteuert `app-extra.css`),
Bausteine: `FocusCard` (Verlauf der Familie, optional `family`), `AreaList variant="tiles"` +
`AreaRow icon/featured` (Bereiche als Kacheln, Symbole in `AreaIcons.jsx`), `Ring.jsx`, `HubTiles.jsx`.
Hub-Reihenfolge: Tagesplan (mit "Als Nächstes" = erstes offenes Training), Saldo + Gewohnheiten +
Training, Ernährung (`NutritionBlock`, in den Modulen `variant="hero"`), Aufgaben, Kalender/Statistiken.
Logik, Texte, Links und Daten sind dieselben wie vorher; die Ernährung steht nicht mehr IM Tagesplan.

Hub-Details: Der Tagesplan zeigt den Fortschritt als Linienbalken unter der Überschrift, Termine stehen in einer
eigenen kleinen Liste über der übrigen. Das Auge in der Saldo-Karte blendet Beträge aus (`core/lib/privacyStore.js`,
`components/Money.jsx` zeigt statt des Betrags einen weichgezeichneten Platzhalter, der echte Wert steckt dann nicht im DOM; je Nutzer in `body_profile.hide_amounts`, Migration `supabase/hide_amounts_migration.sql`, ohne sie nur lokal).
Die Saldo-Karte im Hub ist seit 26.11.2026 dieselbe Karte "Verfügbar jetzt" wie in Finanzen (`core/components/AvailableCard.jsx`, Rechnung `core/lib/finAvailable.js`); Ein/Aus/Spar sind entfallen. Das Muster "Zahlungen im Tagesplan" ist bisher nur im Hub angewendet (Saldo-Karte, Zahlungen im Tagesplan), Module folgen. Kacheln tragen ihre Überschrift
innerhalb der Karte (auch "Aufgaben"); "+ Mahlzeit eintragen" gibt es nur noch in der Ernährungs-Hero-Karte. Im Hub gibt es keinen Plus-Knopf (`GlobalFab`), Aufgaben legt der Knopf "Neue Aufgabe" in der Aufgaben-Karte an.

Sport zeigt und fragt KEINE Dauer mehr (weder Einheiten, Hub, Auswertung noch Anlegen-Dialoge); die Spalten `duration_min`
bleiben in der DB und werden nur durchgereicht, nichts anzeigen oder neu abfragen. Auswertung (`AuswertungView`, `BadgesCard`,
`SportIcons.jsx`, Klassen `.sa-*` in `design-v2.css`): Zahlen auf ruhigen Kacheln, Erfolge als Medaillen mit Symbol je Badge-Schlüssel. Aktivität = 12 Monatsspalten mit Wochenzellen, vorgewählt ist immer die aktuelle Woche.

Modul-Startseiten ohne Überschriften (26.11.2026, wie Hub und Finanzen): Weder Seitentitel (`overview-page-title`) noch Abschnittsüberschriften ("Heute", "Diese Woche", "Rezepte", "Häufig", "Bereiche") in Gewohnheiten, Sport, Ernährung und Einkauf; Abschnitte sind `<section className="page-section">` ohne Kopf. Die früheren Kopf-Links sind ersetzt: Sport-Wochenkarte öffnet den Kalender (Antippen), Einkauf hat die Kachel "Häufig" statt "Mehr ›", Gewohnheiten "Alle N ›" entfällt (Kachel "Eigene"), Ernährung "Alle N ›" entfällt (Rezeptkarten öffnen die Rezepte).

Termine im Tagesplan (`DayPlan.jsx`, `EventRow`): nur Google-Termine von heute, jeder als eigene Karte (8 px Abstand) mit Streifen in
der Kalenderfarbe LINKS (`google_calendars.color`, Ersatz `GOOGLE_FALLBACK_COLOR`). Nach links wischen zeigt Stift ("Bearbeiten": öffnet im Hub den
Kalender direkt mit der Detailansicht des Termins, `CalendarView initialDetail`) und grünen Haken ("Erledigt", schreibt `calendar_events.done`
über `setEventDone`); ein zweiter Wisch bei offener Karte hakt ebenfalls ab, bei erledigten Terminen wird der Haken zum Pfeil (wieder öffnen).
Erledigte Termine zählen in "x / y erledigt" mit. `SWIPE_W` (JS) und `--dp-ev-w` (CSS) müssen übereinstimmen.

Wischen (`core/components/SwipeRow.jsx`, Styles `.swp*` in `design-v2.css`): Zeile nach links ziehen zeigt Knöpfe dahinter, ein zweiter Wisch löst die
LETZTE Aktion aus; Tipp auf die offene Zeile oder Wisch nach rechts schließt, es ist immer nur eine Zeile offen. Eingebaut bei Terminen im
Tagesplan (Bearbeiten / Erledigt), Aufgaben in der Hub-Karte und in der Aufgabenansicht (Bearbeiten / Erledigt bzw. Wiederherstellen) und bei den
Posten in Finanzen (`MonthsView`, Buchungen UND Offen: Bearbeiten / Bezahlt, zweiter Wisch = bezahlt bzw. wieder offen; Einnahmen nur Bearbeiten;
Löschen gibt es in der Ansicht des Postens; die sichtbaren Stift-/Mülleimer-Knöpfe sind entfallen). Aufgaben: Bearbeiten / Erledigt / Löschen, zweiter Wisch = erledigt
(`commit`); erledigte Aufgaben: nur die 10 zuletzt erledigten bleiben (ältere werden beim Laden/Abhaken gelöscht), neueste oben. Neue Zeile = `<SwipeRow actions=… rowClassName=…>`; die Zeile braucht einen
deckenden Hintergrund (`--swp-bg`, Standard Kartenfläche), Trennlinien gehören an den Wrapper (siehe Regeln unter "Zeilen, die vorher …").

Aufgaben-Zeilen (Hub-Karte und Aufgabenansicht) sehen aus wie die Termine im Tagesplan, nur ohne Farbstreifen: jede Aufgabe eine eigene Karte
(`--r-xl`, 8 px Abstand, Fläche `--surface-sunken`, dünner Rand), Styles am Ende von `design-v2.css` ("Aufgaben als einzelne Karten").

