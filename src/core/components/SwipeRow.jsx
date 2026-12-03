import { useEffect, useRef, useState } from 'react';
import Icon from './Icon';

// Zeile, die sich nach links wischen lässt und dahinter Knöpfe zeigt (z. B. Bearbeiten / Erledigt
// oder Bearbeiten / Löschen). Gedacht für Listenzeilen im Hub (Termine, Aufgaben) und in Finanzen.
//
//   <SwipeRow actions={[{ key, label, icon, tone, onPress }, …]} commit className rowClassName rowProps cssVars focusable>
//     …Inhalt der Zeile…
//   </SwipeRow>
//
// Ein Wisch öffnet die Knöpfe, ein zweiter Wisch nach links bei offener Zeile löst die Aktion `commit`
// aus (Schlüssel einer Aktion, Standard: die letzte), wie ein Tipp auf deren Knopf. Tipp auf die offene Zeile oder Wisch nach rechts schließt.
// tone: 'neutral' (Standard) | 'ok' (grün) | 'danger' (rot). Es ist immer höchstens eine Zeile offen.
// Mit der Tastatur: Pfeil links öffnet, Pfeil rechts/Esc schließt (Fokus in der Zeile); mit `focusable`
// ist die Zeile selbst fokussierbar (Enter/Leertaste öffnet).

const BTN = 54;     // Breite eines Knopfs (px)
const GAP = 6;      // Abstand zwischen Knöpfen
const PAD = 14;     // Luft rechts + zwischen Zeile und erstem Knopf
const AGAIN = 40;   // so weit muss ein zweiter Wisch gehen
const DRAG_MIN = 6; // ab hier gilt eine Bewegung als Wisch

// Nur eine offene Zeile gleichzeitig
let active = null;
function activate(ref) { if (active && active !== ref) active.current(); active = ref; }
function deactivate(ref) { if (active === ref) active = null; }

export default function SwipeRow({ actions, commit, className = '', rowClassName = '', cssVars, rowProps, focusable = false, children }) {
  const itemRef = useRef(null);
  const rowRef = useRef(null);
  const drag = useRef(null);
  const swallow = useRef(false); // nach einem Wisch den folgenden Klick verschlucken
  const closeRef = useRef(() => {});
  const [open, setOpen] = useState(false);

  const W = actions.length * BTN + (actions.length - 1) * GAP + PAD;
  // Aktion des zweiten Wischs: `commit` (Schlüssel einer Aktion), sonst die letzte
  // (`commit={false}`: kein zweiter Wisch-Auslöser)
  const last = commit === false ? null : (actions.find((a) => a.key === commit) ?? actions[actions.length - 1]);
  const setX = (x) => rowRef.current?.style.setProperty('--x', `${x}px`);

  function close() { setOpen(false); setX(0); }
  closeRef.current = close;

  useEffect(() => { itemRef.current?.style.setProperty('--swp-w', `${W}px`); }, [W]);
  useEffect(() => {
    for (const [k, v] of Object.entries(cssVars ?? {})) if (v) itemRef.current?.style.setProperty(k, v);
  });
  useEffect(() => {
    setX(open ? -W : 0);
    if (open) activate(closeRef); else deactivate(closeRef);
  }, [open, W]);
  useEffect(() => () => deactivate(closeRef), []);

  function run(action) { close(); action.onPress(); }

  function onDown(ev) {
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    swallow.current = false;
    drag.current = { startX: ev.clientX, base: open ? -W : 0, moved: false, id: ev.pointerId };
  }
  function onMove(ev) {
    const d = drag.current;
    if (!d) return;
    const dx = ev.clientX - d.startX;
    if (!d.moved) {
      if (Math.abs(dx) < DRAG_MIN) return;
      d.moved = true;
      itemRef.current?.classList.add('drag');
      ev.currentTarget.setPointerCapture(d.id);
    }
    setX(Math.max(-W - 70, Math.min(0, d.base + dx)));
  }
  function onUp(ev) {
    const d = drag.current;
    drag.current = null;
    itemRef.current?.classList.remove('drag');
    if (!d) return;
    if (!d.moved) { if (open) { swallow.current = true; close(); } return; }
    swallow.current = true;
    const dx = ev.clientX - d.startX;
    if (open && last && dx < -AGAIN) { run(last); return; } // zweiter Wisch = Aktion `commit`
    const next = open ? !(dx > W / 3) : dx < -W / 2;
    setX(next ? -W : 0);
    setOpen(next);
  }
  function onCancel() {
    drag.current = null;
    itemRef.current?.classList.remove('drag');
    setX(open ? -W : 0);
  }
  function onClickCapture(ev) {
    if (swallow.current) { swallow.current = false; ev.stopPropagation(); ev.preventDefault(); }
  }
  function onKeyDown(ev) {
    if (ev.key === 'ArrowLeft') { ev.preventDefault(); setOpen(true); }
    else if (ev.key === 'ArrowRight' || ev.key === 'Escape') { if (open) { ev.preventDefault(); close(); } }
    else if (focusable && ev.target === ev.currentTarget && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); setOpen((o) => !o); }
  }

  const focusProps = focusable ? { role: 'button', tabIndex: 0, 'aria-expanded': open } : {};

  return (
    <div ref={itemRef} className={`swp ${className}`}>
      <div className="swp-acts">
        {actions.map((a) => (
          <button key={a.key} type="button" tabIndex={open ? 0 : -1} aria-label={a.label}
            className={`swp-act swp-act--${a.tone ?? 'neutral'} ${a.tone === 'ok' ? 'tone-food' : ''}`}
            onClick={() => run(a)}>
            <Icon name={a.icon} size={null} className="glyph" />
          </button>
        ))}
      </div>
      <div ref={rowRef} className={`swp-row ${rowClassName}`} {...focusProps} {...rowProps}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onCancel}
        onClickCapture={onClickCapture} onKeyDown={onKeyDown}>
        {children}
      </div>
    </div>
  );
}
