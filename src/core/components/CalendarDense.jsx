// src/core/components/CalendarDense.jsx
// Dichte Ansichten für Woche und Agenda im Kalender: schlanke Zeilen mit Farbbalken links, dem Namen
// am Anfang und der Uhrzeit rechts (ganztägig: rechts nichts). Mehr Einträge auf einem Bildschirm als
// mit den großen Karten (CalendarEventRow, die weiter im Tages-Sheet der Monatsansicht steht).
import { describeEvent, parseDateStr, toDateStr, addDays, WEEKDAYS_SHORT, MONTH_NAMES } from '../lib/calendarUtils';
import Icon from './Icon';

const hm = (t) => String(t).slice(0, 5);

// Mehrtägige Termine zeigen die Zeit nur am ersten Tag
function timeOf(ev) {
  if (!ev.event_time || (ev._dayIndex ?? 0) > 0) return null;
  const end = (ev._spanLen ?? 1) === 1 && ev.event_time_end && hm(ev.event_time_end) !== hm(ev.event_time) ? hm(ev.event_time_end) : null;
  return { start: hm(ev.event_time), end };
}

function shortDay(d) {
  return `${WEEKDAYS_SHORT[(d.getDay() + 6) % 7]} ${d.getDate()}. ${MONTH_NAMES[d.getMonth()].slice(0, 3)}`;
}

export function DenseRow({ ev, calMap, onOpen, onToggleTodo, agenda = false }) {
  const d = describeEvent(ev, calMap);
  const isTodo = ev.source_module === 'todo';
  const t = timeOf(ev);
  const sub = isTodo ? 'Aufgabe' : `${d.sourceLabel}${d.detail ? ` · ${d.detail}` : ''}`;
  return (
    <div
      className={`cd-row${agenda ? ' agenda' : ''}${ev.done ? ' done' : ''}${!t ? ' allday' : ''}`}
      style={{ '--ev-color': d.color }}  /* pruefer:ok Kalenderfarbe */
      role="button"
      tabIndex={0}
      onClick={() => onOpen(ev)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(ev); } }}
    >
      {isTodo ? (
        <button
          type="button"
          className={`cd-check${ev.done ? ' checked' : ''}`}
          aria-label={ev.done ? 'Als offen markieren' : 'Als erledigt markieren'}
          aria-pressed={ev.done}
          onClick={(e) => { e.stopPropagation(); onToggleTodo?.(ev.todoId, ev.done); }}
        >
          {ev.done ? <Icon name="check" size={null} className="glyph" /> : null}
        </button>
      ) : (
        <i className="cd-bar" aria-hidden="true" />
      )}
      <div className="cd-body">
        <b>{ev.title}</b>
        {agenda && <span>{sub}</span>}
      </div>
      {t && (
        <span className={`cd-time${agenda && t.end ? ' stack' : ''}`}>
          <b>{t.start}</b>
          {agenda && t.end ? <small>{t.end}</small> : null}
        </span>
      )}
    </div>
  );
}

// Wochenplan: sieben Tageszeilen, links Wochentag + Datum, rechts die Einträge
export function WeekPlan({ weekDays, events, todayStr, calMap, onOpen, onToggleTodo }) {
  return (
    <div className="cd-card">
      {weekDays.map((d) => {
        const str = toDateStr(d);
        const list = events[str] ?? [];
        return (
          <div key={str} className={`cd-day${str === todayStr ? ' today' : ''}${str < todayStr ? ' past' : ''}`}>
            <div className="cd-day-d">
              <span>{WEEKDAYS_SHORT[(d.getDay() + 6) % 7]}</span>
              <b>{d.getDate()}</b>
            </div>
            <div className="cd-day-ev">
              {list.length === 0 && <div className="cd-none">kein Eintrag</div>}
              {list.map((ev) => (
                <DenseRow key={`${ev.id}:${str}`} ev={ev} calMap={calMap} onOpen={onOpen} onToggleTodo={onToggleTodo} />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// Agenda: nach Tagen gruppiert, Tageskopf mit Datum ("Heute" / "Morgen" mit Namen)
export function AgendaDays({ keys, events, todayStr, calMap, onOpen, onToggleTodo, showEmptyToday = false }) {
  const tomorrow = toDateStr(addDays(new Date(), 1));
  const all = showEmptyToday && !keys.includes(todayStr) ? [todayStr, ...keys] : keys;
  return (
    <div className="cd-card">
      {all.map((str) => {
        const d = parseDateStr(str);
        const list = events[str] ?? [];
        const isToday = str === todayStr;
        const name = isToday ? 'Heute' : str === tomorrow ? 'Morgen' : shortDay(d);
        const rest = isToday || str === tomorrow ? shortDay(d) : d.toLocaleDateString('de-DE', { weekday: 'long' });
        return (
          <section key={str} className={`cd-ag-day${isToday ? ' today' : ''}`}>
            <div className="cd-ag-head"><b>{name}</b><span>{rest}</span></div>
            {list.length === 0 && <div className="cd-none cd-none--ag">Nichts geplant</div>}
            {list.map((ev) => (
              <DenseRow key={`${ev.id}:${str}`} ev={ev} calMap={calMap} onOpen={onOpen} onToggleTodo={onToggleTodo} agenda />
            ))}
          </section>
        );
      })}
    </div>
  );
}
