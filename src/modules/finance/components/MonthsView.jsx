import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../../core/lib/AuthContext';
import { useUi } from '../../../core/lib/UiContext';
import { useEntrySheet } from '../../../core/lib/EntrySheetContext';
import { useFinanceMonth } from '../lib/FinanceMonthContext';
import {
  MONTHS_DE, formatEur, isSparschweinDeposit, isSparschweinDirectWithdrawal, formatPayments, isInstantMethod, entryParts, openAmount, isOpenExpense, offenePostenText, localTodayStr, paidAmount, isFullyPaid, isPartlyPaid, setPartsPaid,
} from '../lib/finance';
import { available, standSummary } from '../../../core/lib/finAvailable';
import AvailableCard from '../../../core/components/AvailableCard';
import { formatRelativeDate } from '../../../core/lib/format';
import * as db from '../lib/finData';
import EntryDetailSheet from './EntryDetailSheet';
import { IconChevronLeft, IconChevronRight } from '../../../core/components/Icons';
import SwipeRow from '../../../core/components/SwipeRow';
import Icon from '../../../core/components/Icon';
import { SkeletonList, confirmDialog } from '../../../core/components/ui';

// Die drei Ausgaben-Bereiche (Einnahmen haben ihre eigene Seite, #/finance/einnahmen)
const COLUMNS = [
  { key: 'fixkosten', label: 'Fixkosten',         cats: ['fixkosten'] },
  { key: 'variable',  label: 'Variable Kosten',   cats: ['variable_kosten'] },
  { key: 'sonstige',  label: 'Sonstige Ausgaben', cats: ['sonstige_ausgaben'] },
];

const FILTERS = [
  { key: 'offen',    label: 'Offen' },
  { key: 'fix',      label: 'Fix' },
  { key: 'variable', label: 'Variable' },
  { key: 'sonst',    label: 'Sonstige' },
];

function sortByCreated(arr, dir = 'asc') {
  const k = (e) => (e.created_at ? new Date(e.created_at).getTime() : 0);
  return arr.slice().sort((a, b) => (dir === 'desc' ? k(b) - k(a) : k(a) - k(b)));
}

// ── Aufklappbare Kategorie-Sektion ───────────────────────────────────────────
// Einzelne Eintragszeile — wiederverwendbar für Collapse und Offen-Liste
function EntryRow({ e, onOpenModal, onTogglePaid, onEdit, showOpen = false }) {
  const isIncome = e.category === 'fixeinnahmen' || e.category === 'sonstige_einnahmen';
  // Lokaler Animations-State: kurz "flash" nach Abhaken, unabhängig vom
  // globalen Reload. Verhindert Flackern/Kollabieren der Dropdowns.
  const [flashing, setFlashing] = useState(false);

  // Teilzahlungen: Bar/Gutschein/Sparschwein gelten sofort als bezahlt, offen
  // ist nur der Rest (core/lib/paymentParts.js).
  const fully = isFullyPaid(e);
  // Durchgestrichen/gedämpft wird nur bei Ausgaben — Einnahmen immer normal.
  const partly = !isIncome && isPartlyPaid(e);
  const shownAmount = showOpen ? openAmount(e) : e.amount;
  const paidMethods = entryParts(e).filter((p) => p.paid).map((p) => p.method).join(' · ');

  function handleCheck(ev) {
    ev.stopPropagation();
    setFlashing(true);
    setTimeout(() => setFlashing(false), 400);
    onTogglePaid(e);
  }

  // Wischen nach links: Bearbeiten / Bezahlt (SwipeRow). Der zweite Wisch markiert als bezahlt (bei
  // bezahlten Posten wieder als offen), genau wie das Häkchen links. Löschen gibt es in der Ansicht des
  // Postens. Einnahmen haben kein "bezahlt": dort nur Bearbeiten, ohne zweiten Wisch.
  const swipeActions = [
    ...(onEdit ? [{ key: 'edit', icon: 'edit', label: `${e.name} bearbeiten`, onPress: () => onEdit(e) }] : []),
    ...(!isIncome ? [{
      key: 'paid', tone: 'ok', icon: fully ? 'restore' : 'check',
      label: fully ? `${e.name} wieder als offen markieren` : `${e.name} als bezahlt markieren`,
      onPress: () => { setFlashing(true); setTimeout(() => setFlashing(false), 400); onTogglePaid(e); },
    }] : []),
  ];
  const openEntry = () => onOpenModal({ entry: e, defaultCategory: e.category });
  const content = (
    <>
      {!isIncome && (
        <div
          className={`fin-row-check ${fully ? 'checked' : ''} ${partly ? 'partial' : ''} ${flashing ? 'flash' : ''}`}
          onClick={handleCheck}
          role="checkbox"
          aria-checked={partly ? 'mixed' : fully}
        >
          {fully ? <Icon name="check" size={null} className="glyph" /> : partly ? '–' : ''}
        </div>
      )}
      <div className="fin-row-info">
        <div className={`fin-row-name ${fully && !isIncome ? 'paid' : ''}`}>
          {e.name}
          {/* Notiz: nur ein kleines Symbol hinter dem Namen; den Text gibt es in der Ansicht des Postens */}
          {e.note && (
            <span className="fin-row-noteicon" role="img" aria-label="Notiz vorhanden">
              <Icon name="note" size={14} />
            </span>
          )}
        </div>
        <div className="fin-row-meta">
          {formatPayments(e)}
          {/* Sparplan-Rate: wann sie fällig ist, sonst wann der Posten erfasst wurde */}
          {e.savings_plan_id && e.due_date
            ? ` · fällig ${fmtDue(e.due_date)}`
            : (e.created_at ? ` · ${formatRelativeDate(e.created_at)}` : '')}
          {partly && !showOpen ? ' · teilweise bezahlt' : ''}
        </div>
        {showOpen && partly && (
          <div className="fin-row-meta fin-row-meta--part">
            {formatEur(paidAmount(e))} bezahlt ({paidMethods})
          </div>
        )}
      </div>
      <div className="fin-row-side">
        <div className={`fin-row-amount ${fully && !isIncome ? 'paid' : ''}`}>
          {formatEur(shownAmount).replace('€', '').trim()}
          {showOpen && partly && <span className="fin-row-of">von {formatEur(e.amount)}</span>}
        </div>
      </div>
    </>
  );

  if (swipeActions.length === 0) {
    return <div className="fin-row" onClick={openEntry}>{content}</div>;
  }
  return (
    <SwipeRow rowClassName="fin-row" rowProps={{ onClick: openEntry }} actions={swipeActions} commit={isIncome ? false : 'paid'}>
      {content}
    </SwipeRow>
  );
}

// 'YYYY-MM-DD' -> 'TT.MM.JJJJ' ohne Date-Parsing (keine Zeitzonen-Verschiebung)
function fmtDue(str) {
  const [y, m, d] = String(str).slice(0, 10).split('-');
  return `${d}.${m}.${y}`;
}

// Flache Offen-Liste — keine Dropdowns, direkte Auflistung aller offenen
// Ausgaben-Einträge des Monats mit Gesamtbetrag oben und Abhak-Funktion. Darunter, leicht
// abgesetzt, je früherem Monat ein Block "Offen aus <Monat>" (earlier): offene Posten
// verschwinden nicht mit dem Monatswechsel.
function OffenList({ entries, earlier = [], monthLabel, onOpenModal, onTogglePaid, onEdit }) {
  // Offen ist nur, was noch nicht bezahlt ist: bei geteilter Zahlung der Rest
  // ohne die Bar-/Gutschein-/Sparschwein-Anteile.
  const offene = entries.filter(isOpenExpense);
  const gesamtOffen = offene.reduce((s, e) => s + openAmount(e), 0);
  const sorted = sortByCreated(offene, 'asc');
  const row = (e) => (
    <EntryRow
      key={e.id}
      e={e}
      onOpenModal={onOpenModal}
      onTogglePaid={onTogglePaid}
      onEdit={onEdit}
      showOpen
    />
  );

  if (offene.length === 0 && earlier.length === 0) {
    return (
      <div className="fin-offen-empty">
        <span className="t-body fin-u-pos">✓ Alles bezahlt</span>
      </div>
    );
  }

  return (
    <>
      {offene.length > 0 ? (
        <div className="fin-offen-list">
          {/* Gesamtbetrag */}
          <div className="fin-offen-header">
            <span className="t-meta fin-u-mut">
              {offenePostenText(offene.length)}
            </span>
            <span className="t-body fin-u-crit">
              {formatEur(gesamtOffen)}
            </span>
          </div>
          {/* Einträge direkt, keine Dropdowns */}
          {sorted.map(row)}
        </div>
      ) : (
        <div className="fin-offen-empty fin-offen-empty--cur">
          <span className="t-body fin-u-pos">✓ In {monthLabel} ist nichts offen</span>
        </div>
      )}
      {earlier.map((g) => {
        const sum = g.items.reduce((s, e) => s + openAmount(e), 0);
        return (
          <section key={g.key} className="fin-offen-prev">
            <div className="fin-offen-prev-h">
              <b>Offen aus {g.label}</b>
              <span>{g.items.length === 1 ? '1 Posten' : `${g.items.length} Posten`} · <b className="fin-u-crit">{formatEur(sum)}</b></span>
            </div>
            <div className="fin-offen-list">
              {sortByCreated(g.items, 'asc').map(row)}
            </div>
          </section>
        );
      })}
    </>
  );
}

// Aufklappbare Kategorie-Sektion (für alle anderen Filter)
// Der Bereich steht gleich aufgeklappt (je Filter ein einzelner Bereich)
function CollapseSection({ col, entries, onOpenModal, onTogglePaid, onEdit }) {
  const [open, setOpen] = useState(true);

  // Sparschwein-Einlagen ("Ersparnisse") aus normalen Ausgaben-Sektionen
  // herausfiltern — sie sind Sparschwein-Transfers, keine Ausgaben.
  const visible = entries.filter(
    (e) => col.cats.includes(e.category)
      && !isSparschweinDeposit(e)          // Einzahlung raus (Ausgaben-Spalten)
      && !isSparschweinDirectWithdrawal(e) // Entnahme raus (Einnahmen-Spalte)
  );
  // Leere Bereiche bleiben sichtbar (0 Posten · 0,00 €), damit jeder Monat gleich aussieht

  const total  = visible.reduce((s, e) => s + Number(e.amount || 0), 0);
  const sorted = col.cats.length > 1
    ? sortByCreated(visible, 'asc')
    : sortByCreated(visible, (col.key === 'sonstige' || col.key === 'variable') ? 'desc' : 'asc');

  return (
    <div className="fin-collapse">
      <button
        className={`fin-collapse-header ${open ? 'open' : ''}`}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
      >
        <span className="fin-collapse-label t-body">{col.label}</span>
        <div className="fin-collapse-meta">
          <span className="fin-collapse-count t-meta">{visible.length} Posten</span>
          <span className="fin-collapse-total t-body">{formatEur(total)}</span>
          <span className={`fin-collapse-chevron ${open ? 'open' : ''}`}><Icon name="open" size={null} className="glyph" /></span>
        </div>
      </button>

      {open && (
        <div className="fin-collapse-body">
          {sorted.length === 0 && <div className="fin-collapse-empty">Keine Posten in diesem Monat</div>}
          {sorted.map((e) => (
            <EntryRow
              key={e.id}
              e={e}
              onOpenModal={onOpenModal}
              onTogglePaid={onTogglePaid}
              onEdit={onEdit}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ── Hauptkomponente ──────────────────────────────────────────────────────────
// showStand: Fokuskarte "Verfügbar jetzt" oben zeigen (Offene Posten ja, Ausgaben nein)
export default function MonthsView({ initialFilter = 'offen', showStand = true }) {
  const { session }  = useAuth();
  const { showToast } = useUi();
  const { version, notifySaved } = useEntrySheet();
  const { setActiveMonth: setGlobalActiveMonth } = useFinanceMonth();

  const now = new Date();
  const [year,  setYear]  = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [entries, setEntries] = useState([]);
  const [allEntries, setAllEntries] = useState([]); // alle Monate: "Verfügbar jetzt" und "Offen aus <Vormonat>"
  const [startIdx, setStartIdx] = useState(-Infinity);
  const [loading, setLoading] = useState(true);
  // Tipp auf einen Posten öffnet die Ansicht (EntryDetailSheet); "Bearbeiten"
  // schaltet darin auf die Bearbeiten-Ansicht um.
  const [detailId, setDetailId] = useState(null);
  const [detailEdit, setDetailEdit] = useState(false); // Ansicht gleich im Bearbeiten-Modus öffnen (Stift in der Zeile)
  const [filter,  setFilter]  = useState(initialFilter);

  // useRef-Muster: session-Objekt stabilisieren, damit load() sich nicht
  // bei jedem Render neu erstellt (session-Ref ändert sich nicht pro Tick)
  const sessionRef = useRef(session);
  useEffect(() => { sessionRef.current = session; }, [session]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const s = sessionRef.current;
      // Posten und Vorlagen in einer Runde laden, fehlende Vorlagen daraus
      // berechnen; nur wenn etwas angelegt wurde, die Posten neu laden.
      const [es0, ts, all, st] = await Promise.all([
        db.getEntriesByMonth(s, year, month),
        db.getFixTemplates(s),
        db.getAllEntries(s),
        db.getFinStartIdx(s, localTodayStr()),
      ]);
      setAllEntries(all);
      setStartIdx(st);
      const added = await db.applyMissingFixTemplatesWith(s, year, month, ts, es0);
      setEntries(added > 0 ? await db.getEntriesByMonth(s, year, month) : es0);
    } catch (e) {
      showToast('Laden fehlgeschlagen');
      console.error(e);
    }
    setLoading(false);
  }, [year, month, showToast]);

  useEffect(() => { load(); }, [load, version]);

  function shiftMonth(delta) {
    let m = month + delta, y = year;
    if (m < 1) { m = 12; y--; } else if (m > 12) { m = 1; y++; }
    setMonth(m); setYear(y);
    setGlobalActiveMonth(y, m); // EntrySheet weiß, in welchem Monat wir sind
  }

  // Beim ersten Mount den initialen Monat in den Context schreiben
  useEffect(() => {
    setGlobalActiveMonth(year, month);
    // Reset beim Verlassen: zurück auf aktuellen Kalendermonat
    return () => {
      const n = new Date();
      setGlobalActiveMonth(n.getFullYear(), n.getMonth() + 1);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Posten aus einer Vorlage (laufender Vertrag), den der Nutzer von Hand ändert
  // (Name, Betrag, Zahlung, Ausgabenart, Fälligkeit): gilt nur für diesen Monat. Er wird
  // gesperrt, damit eine spätere Änderung der Vorlage ihn nicht überschreibt.
  function changedByHand(old, next) {
    const parts = (e) => JSON.stringify((e.payments || []).map((p) => [p.method, Number(p.amount)]));
    return old.name !== next.name
      || Number(old.amount) !== Number(next.amount)
      || old.category !== next.category
      || (old.due_date || '').slice(0, 10) !== (next.due_date || '').slice(0, 10)
      || parts(old) !== parts(next);
  }

  async function handleSave(entry) {
    const old = entries.find((e) => e.id === entry.id) || allEntries.find((e) => e.id === entry.id);
    const lock = old?.from_template && !old.template_locked && changedByHand(old, entry);
    const rateChanged = Boolean(entry.savings_plan_id && old && Math.abs(Number(old.amount) - Number(entry.amount)) > 0.004);
    if (rateChanged) {
      // Mehr als bis zum Ziel fehlt lässt sich nicht ausgleichen: dann gar nicht erst speichern.
      const max = await db.savingsPlanRateMax(session, entry.savings_plan_id, entry.id);
      if (Number(entry.amount) > max + 0.004) {
        throw Object.assign(new Error('Rate über dem Sparziel'), { userMessage: `Höchstens ${formatEur(max)} bis zum Ziel` });
      }
    }
    // Monat des Postens bleibt, auch wenn er aus einem früheren Monat unter "Offen" bearbeitet wird
    const saved = await db.saveEntry(session, { ...entry, year: entry.year ?? year, month: entry.month ?? month, ...(lock ? { template_locked: true } : {}) });
    // Sparplan-Rate mit neuem Betrag: Schlussraten anpassen, damit das Ziel wieder stimmt
    // (gleiche Wirkung wie "Rate ändern" im Plan)
    let rebalanceFailed = false;
    if (rateChanged) {
      try { await db.rebalanceSavingsPlan(session, entry.savings_plan_id, entry.id); } catch (e) { rebalanceFailed = true; console.error('[Sparplan] Anpassen fehlgeschlagen', e); }
    }
    // Sofort sichtbar machen (Ansicht bleibt offen); der Reload holt den Rest nach
    patchEntry(saved.id, saved);
    showToast(rebalanceFailed ? 'Rate gespeichert, Sparplan nicht angepasst' : 'Eintrag aktualisiert');
    load();
    notifySaved();
  }

  async function handleDelete(id) {
    if (!(await confirmDialog({ title: 'Eintrag löschen?' }))) return;
    await db.deleteEntry(id);
    setDetailId(null);
    showToast('Eintrag gelöscht');
    load();
    notifySaved();
  }

  function openEntry({ entry }) { setDetailEdit(false); setDetailId(entry.id); }
  function editEntry(entry) { setDetailEdit(true); setDetailId(entry.id); }

  // Posten lokal ersetzen: in der Liste des Monats und in allen Monaten (Offen aus Vormonaten)
  function patchEntry(id, updated) {
    const fn = (prev) => prev.map((e) => (e.id === id ? updated : e));
    setEntries(fn);
    setAllEntries(fn);
  }

  function handleTogglePaid(entry) {
    // Optimistischer Update: entries sofort lokal umschalten.
    // KEIN notifySaved() — das würde version erhöhen → useEffect →
    // load() → kompletter State-Reset → Dropdowns klappen zu.
    // paid/unpaid ist eine rein lokale Änderung, andere Views
    // (OverviewSection, SparschweinSection) müssen das nicht wissen.
    //
    // Ist noch etwas offen (auch nur ein Teil), markiert der Tipp ALLES als
    // bezahlt; ist schon alles bezahlt, setzt er die nicht-sofort-bezahlten
    // Teilzahlungen wieder auf offen. Bar/Gutschein/Sparschwein bleiben bezahlt.
    const target = !isFullyPaid(entry);
    const next = setPartsPaid(entry, target);
    const updated = { ...entry, paid: next.paid, ...(next.payments ? { payments: next.payments } : {}) };
    if (!target && isFullyPaid(updated)) {
      showToast('Bar-, Gutschein- und Sparschwein-Zahlungen gelten sofort als bezahlt');
      return;
    }
    patchEntry(entry.id, updated);
    showToast(target ? '✓ Als bezahlt markiert' : 'Als offen markiert');
    // DB-Schreiben im Hintergrund — bei Fehler State zurückrollen
    db.togglePaid(entry.id, next.paid, next.payments).catch(() => {
      patchEntry(entry.id, entry);
      showToast('Fehler beim Speichern');
    });
  }

  // Eine einzelne Teilzahlung abhaken / wieder öffnen (Ansicht des Postens).
  // Sofort bezahlte Arten (Bar, Gutschein, Sparschwein) lassen sich nicht öffnen.
  function handleTogglePart(entry, idx) {
    const parts = entryParts(entry);
    if (!parts[idx] || isInstantMethod(parts[idx].method)) return;
    const payments = parts.map((p, i) => ({ method: p.method, amount: p.amount, paid: i === idx ? !p.paid : p.paid }));
    const paid = payments.every((p) => p.paid);
    const updated = { ...entry, paid, payments };
    patchEntry(entry.id, updated);
    db.togglePaid(entry.id, paid, payments).catch(() => {
      patchEntry(entry.id, entry);
      showToast('Fehler beim Speichern');
    });
  }

  // Offene Posten aus früheren Monaten (ab dem Startmonat), je Monat eine Gruppe, neuester zuerst
  const earlierOpen = useMemo(() => {
    const vIdx = year * 12 + month - 1;
    const idx = (e) => e.year * 12 + e.month - 1;
    const byMonth = new Map();
    for (const e of allEntries) {
      if (e.deleted_at || !isOpenExpense(e) || idx(e) >= vIdx || idx(e) < startIdx) continue;
      if (!byMonth.has(idx(e))) byMonth.set(idx(e), []);
      byMonth.get(idx(e)).push(e);
    }
    return [...byMonth.entries()].sort((a, b) => b[0] - a[0])
      .map(([i, items]) => ({ key: i, label: `${MONTHS_DE[i % 12]}${(i - (i % 12)) / 12 !== year ? ` ${(i - (i % 12)) / 12}` : ''}`, items }));
  }, [allEntries, year, month, startIdx]);

  const detailEntry = detailId ? (entries.find((e) => e.id === detailId) || allEntries.find((e) => e.id === detailId) || null) : null;

  // "Verfügbar jetzt": laufender Stand über alle Monate (nicht der angezeigte Monat). Die Posten des
  // angezeigten Monats kommen aus dem lokalen Stand, damit Abhaken sofort wirkt.
  const stand = useMemo(
    () => standSummary(available(
      [...allEntries.filter((e) => !(e.year === year && e.month === month)), ...entries],
      localTodayStr(),
      startIdx,
    )),
    [allEntries, entries, year, month, startIdx],
  );

  // Sichtbare Spalten je nach aktivem Filter
  function visibleColumns() {
    if (filter === 'fix') return COLUMNS.filter((c) => c.key === 'fixkosten');
    if (filter === 'variable') return COLUMNS.filter((c) => c.key === 'variable');
    return COLUMNS.filter((c) => c.key === 'sonstige');
  }

  return (
    <>
      {/* Monatsnavigation */}
      <div className="fin-month-nav">
        <button className="month-nav-btn" onClick={() => shiftMonth(-1)} aria-label="Vorheriger Monat">
          <IconChevronLeft />
        </button>
        <span className="fin-month-label">{MONTHS_DE[month - 1]} {year}</span>
        <button className="month-nav-btn" onClick={() => shiftMonth(1)} aria-label="Nächster Monat">
          <IconChevronRight />
        </button>
      </div>

      {/* Fokuskarte: Verfügbar jetzt, dieselbe wie in Übersicht und Hub (nicht in Ausgaben) */}
      {showStand && <AvailableCard stand={stand} loading={loading} flow />}

      {/* Filter — abgerundete Pills */}
      <div className="fin-filter-pills">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            className={`fin-filter-pill ${filter === f.key ? 'active' : ''}`}
            onClick={() => setFilter(f.key)}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Inhaltsbereich: Offen-Filter → flache Liste, sonst Dropdowns */}
      {loading ? (
        <SkeletonList rows={4} />
      ) : filter === 'offen' ? (
        <OffenList
          entries={entries}
          earlier={earlierOpen}
          monthLabel={MONTHS_DE[month - 1]}
          onOpenModal={openEntry}
          onTogglePaid={handleTogglePaid}
          onEdit={editEntry}
        />
      ) : (
        <div className="fin-collapse-list">
          {visibleColumns().map((col) => (
            <CollapseSection
              key={`${filter}-${col.key}`} // neu starten, wenn der Filter wechselt (Anfangszustand aufgeklappt/eingeklappt)
              col={col}
              entries={entries}
              onOpenModal={openEntry}
              onTogglePaid={handleTogglePaid}
              onEdit={editEntry}
            />
          ))}
        </div>
      )}

      {detailEntry && (
        <EntryDetailSheet
          key={`${detailEntry.id}-${detailEdit}`}
          entry={detailEntry}
          startInEdit={detailEdit}
          onClose={() => setDetailId(null)}
          onSave={handleSave}
          showToast={showToast}
          onDelete={handleDelete}
          onTogglePaid={handleTogglePaid}
          onTogglePart={handleTogglePart}
        />
      )}
    </>
  );
}
