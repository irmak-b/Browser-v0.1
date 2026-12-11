import { useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';
import './mascot-chat.css';

interface Point { x: number; y: number }
interface Drag { id: number; start: Point; offset: Point; moved: boolean }

export function MascotLauncher({ image, visible, open, button, toggle, hide, onMove }: {
  image: string; visible: boolean; open: boolean; button: RefObject<HTMLButtonElement | null>;
  toggle(): void; hide(): void; onMove(): void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | undefined>(undefined);
  const dragged = useRef(false);
  const [position, setPosition] = useState<Point>();

  useLayoutEffect(() => {
    if (!open || !visible) return;
    const scheduled = requestAnimationFrame(onMove);
    return () => cancelAnimationFrame(scheduled);
  }, [position, open, visible, onMove]);

  function start(event: PointerEvent<HTMLButtonElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    const rect = host.current!.getBoundingClientRect();
    dragged.current = false;
    drag.current = { id: event.pointerId, start: { x: event.clientX, y: event.clientY },
      offset: { x: event.clientX - rect.x, y: event.clientY - rect.y }, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function move(event: PointerEvent<HTMLButtonElement>) {
    const gesture = drag.current;
    const launcher = host.current;
    if (!gesture || gesture.id !== event.pointerId || !launcher?.parentElement) return;
    if (!gesture.moved && Math.hypot(event.clientX - gesture.start.x, event.clientY - gesture.start.y) < 5) return;
    gesture.moved = true;
    dragged.current = true;
    const area = launcher.parentElement.getBoundingClientRect();
    setPosition({ x: Math.max(0, Math.min(area.width - launcher.offsetWidth, event.clientX - area.left - gesture.offset.x)),
      y: Math.max(0, Math.min(area.height - launcher.offsetHeight, event.clientY - area.top - gesture.offset.y)) });
  }

  function end(event: PointerEvent<HTMLButtonElement>) {
    if (drag.current?.id === event.pointerId) drag.current = undefined;
  }

  return <div className="mascot-launcher" ref={host} hidden={!visible} style={position ? {
    left: `clamp(0px, ${position.x}px, 100% - var(--mascot-width))`, right: 'auto',
    top: `clamp(0px, ${position.y}px, 100% - var(--mascot-height))`, bottom: 'auto',
  } : undefined}>
    <button type="button" className="mascot-trigger" ref={button} aria-label="Maskota sor" aria-expanded={open}
      title="Maskota sor · Taşımak için sürükle" onPointerDown={start} onPointerMove={move} onPointerUp={end}
      onPointerCancel={end} onLostPointerCapture={end} onClick={event => {
        if (event.detail === 0 || !dragged.current) toggle();
        dragged.current = false;
      }}>
      <img src={image} alt="" draggable={false} />
    </button>
    <button type="button" className="mascot-hide" aria-label="Maskotu gizle" title="Maskotu gizle" onClick={hide}>×</button>
  </div>;
}
