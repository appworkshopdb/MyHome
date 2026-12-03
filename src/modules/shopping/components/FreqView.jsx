// modules/shopping/components/FreqView.jsx
// Rangliste der häufigsten (abgehakten) Artikel über alle Listen.
// Filter: Top 3 / Top 10 / Top 20.
// Tap + → Fenster "Zu welcher Liste?" (Mehrfachauswahl, auch bei nur einer Liste), dort bestätigen.

import { useState, useEffect, useMemo } from 'react';
import { useUi } from '../../../core/lib/UiContext';
import { loadFrequentItems, loadLists } from '../lib/shoData.js';
import { SkeletonList, ListGroup, ListRow, FilterChip, EmptyState, ErrorState, IconButton } from '../../../core/components/ui';
import FreqListSheet from './FreqListSheet.jsx';

const LIMITS = [
  { label: 'Top 3',  value: 3  },
  { label: 'Top 10', value: 10 },
  { label: 'Top 20', value: 20 },
];

export default function FreqView() {
  const { showToast } = useUi();
  const [allItems,  setAllItems]  = useState([]);   // alle freq items ungefiltert
  const [lists,     setLists]     = useState([]);
  const [loading,   setLoading]   = useState(true);
  const [limit,     setLimit]     = useState(10);   // aktiver Filter
  const [pickItem, setPickItem]  = useState(null); // Artikel, für den das Listen-Fenster offen ist
  const [error,     setError]     = useState(null);

  useEffect(() => {
    Promise.all([loadFrequentItems(20), loadLists()])
      .then(([freq, ls]) => {
        setAllItems(freq);
        setLists(ls);
      })
      .catch(() => setError('Konnte nicht geladen werden.'))
      .finally(() => setLoading(false));
  }, []);

  const items       = allItems.slice(0, limit);
  const totalUnique = allItems.length;
  // Erledigte Listen nimmt niemand mehr auf
  const openLists   = useMemo(() => lists.filter((l) => (l.status || 'offen') !== 'erledigt'), [lists]);

  function handleDone(names) {
    const text = names.length === 1 ? `zu „${names[0]}“` : `zu ${names.length} Listen`;
    showToast(`„${pickItem.name}“ ${text} hinzugefügt`);
    setPickItem(null);
  }

  if (loading) return <SkeletonList rows={5} />;

  return (
    <div className="sho-freq-view">
      {error && <ErrorState title={error} />}

      <div className="sho-freq-filter">
        {LIMITS.map((l) => (
          <FilterChip key={l.value} selected={limit === l.value} onClick={() => setLimit(l.value)}>{l.label}</FilterChip>
        ))}
        {totalUnique > 0 && <span className="sho-freq-total">{totalUnique} Artikel</span>}
      </div>

      {allItems.length === 0 && <EmptyState icon="list" title="Noch keine Daten" />}

      <ListGroup>
        {items.map((item, index) => (
          <ListRow
            key={item.name}
            leading={<span className={`sho-freq-rank${index < 3 ? ' is-top' : ''}`}>{index + 1}</span>}
            title={item.name}
            sub={[item.category, `${item.count}× abgehakt`, (item.quantity || item.unit) && (item.quantity && item.unit ? `${item.quantity} ${item.unit}` : (item.quantity ?? item.unit))].filter(Boolean).join(' · ')}
            trailing={(
              <IconButton
                icon="plus"
                label={`${item.name} zur Liste hinzufügen`}
                variant="quiet"
                onClick={() => setPickItem(item)}
              />
            )}
          />
        ))}
      </ListGroup>

      {pickItem && (
        <FreqListSheet item={pickItem} lists={openLists} onClose={() => setPickItem(null)} onDone={handleDone} />
      )}
    </div>
  );
}
