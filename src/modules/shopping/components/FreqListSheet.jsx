// modules/shopping/components/FreqListSheet.jsx
// "Zu welcher Liste?" — Fenster aus "Häufig" nach Tipp auf das Plus eines Artikels.
// Mehrfachauswahl: der Artikel kann in mehrere Listen zugleich. Vorgewählt ist die aktive Liste.
// Steht der Artikel in einer Liste schon, zeigt deren Zeile "Schon aufgeschrieben" (nur ein Hinweis).

import { useEffect, useMemo, useState } from 'react';
import SheetShell from '../../../core/components/SheetShell.jsx';
import Icon from '../../../core/components/Icon.jsx';
import { Button, SheetHeader, SheetFooter, EmptyState } from '../../../core/components/ui';
import { loadItems, pickActiveList, saveItem } from '../lib/shoData.js';
import { isOnList } from '../lib/data/items.js';
import DupTag from './DupTag.jsx';

const fmtAmount = (item) => (item.quantity && item.unit ? `${item.quantity} ${item.unit}` : (item.quantity ?? item.unit ?? ''));

// item: { name, category, quantity, unit }, lists: offene Listen aus loadLists()
// onDone(namen) wird nach dem Speichern mit den Namen der gewählten Listen aufgerufen.
export default function FreqListSheet({ item, lists, onClose, onDone }) {
  const active = useMemo(() => pickActiveList(lists), [lists]);
  const [picked, setPicked] = useState(() => new Set(active ? [active.id] : []));
  const [onLists, setOnLists] = useState({});   // Listen-Id → steht der Artikel schon drin
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Artikel der Listen nachladen, nur für den Hinweis "Schon aufgeschrieben" (Fehler sind egal)
  useEffect(() => {
    let alive = true;
    Promise.all(lists.map((l) => loadItems(l.id).then((rows) => [l.id, isOnList(rows, item.name)]).catch(() => [l.id, false])))
      .then((pairs) => { if (alive) setOnLists(Object.fromEntries(pairs)); });
    return () => { alive = false; };
  }, [lists, item.name]);

  function toggle(id) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  async function submit() {
    const chosen = lists.filter((l) => picked.has(l.id));
    if (!chosen.length) return;
    setSaving(true);
    setError('');
    try {
      for (const l of chosen) {
        // eslint-disable-next-line no-await-in-loop
        await saveItem({
          list_id:  l.id,
          name:     item.name,
          category: item.category,
          quantity: item.quantity ?? null,
          unit:     item.unit ?? null,
        });
      }
      onDone(chosen.map((l) => l.name));
    } catch {
      setError('Hinzufügen fehlgeschlagen.');
      setSaving(false);
    }
  }

  const n = picked.size;
  const sub = [item.name, fmtAmount(item)].filter(Boolean).join(' · ');

  return (
    <SheetShell onClose={onClose} labelledBy="sho-fl-title">
      <div className="sho-fl">
        <SheetHeader id="sho-fl-title" title="Zu welcher Liste?" sub={sub} onClose={onClose} />
        {lists.length === 0 ? (
          <EmptyState icon="cart" title="Keine offene Liste" />
        ) : (
          <div className="sho-fl-lists" role="group" aria-label="Einkaufslisten">
            {lists.map((l) => {
              const open = (l._total ?? 0) - (l._done ?? 0);
              const on = picked.has(l.id);
              return (
                <button key={l.id} type="button" className={`sho-fl-row${on ? ' is-on' : ''}`} role="checkbox" aria-checked={on} onClick={() => toggle(l.id)}>
                  <span className="sho-fl-box" aria-hidden="true">{on && <Icon name="check" size={16} strokeWidth={2.6} />}</span>
                  <span className="sho-fl-name"><b>{l.name}</b><small>{open} offen{l.id === active?.id ? ' · aktive Liste' : ''}</small></span>
                  {onLists[l.id] && <DupTag />}
                </button>
              );
            })}
          </div>
        )}
        {error && <p className="sho-fl-err" role="alert">{error}</p>}
        <SheetFooter>
          <Button block loading={saving} disabled={n === 0} onClick={submit}>
            {n > 1 ? `Zu ${n} Listen hinzufügen` : 'Hinzufügen'}
          </Button>
        </SheetFooter>
      </div>
    </SheetShell>
  );
}
