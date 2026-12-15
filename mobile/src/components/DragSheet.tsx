import { onBack } from '../back';
import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';

export type Detent = 'half' | 'full';

interface DragSheetProps {
  readonly label: string;
  readonly head: (close: () => void) => ReactNode;
  readonly children: (close: () => void) => ReactNode;
  readonly detent: Detent;
  readonly onDetent: (detent: Detent) => void;
  readonly onClose: () => void;
}

interface Drag {
  readonly id: number;
  readonly startY: number;
  readonly startHeight: number;
  readonly lastY: number;
  readonly lastTime: number;
  readonly speed: number;
}

const HALF_SHARE = 0.56;
const CLOSE_MS = 220;
const FLICK_SPEED = 0.6;

const fullHeight = () => window.innerHeight - 12;
const heightOf = (detent: Detent) => detent === 'full' ? fullHeight() : Math.round(window.innerHeight * HALF_SHARE);

// A sheet over the chart that stops at half height or full height. Dragging its head moves it, a
// flick or a drag below half closes it, and so does a tap on the dimmed chart, Escape or Android's
// back key.
export function DragSheet({ label, head, children, detent, onDetent, onClose }: DragSheetProps) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const [height, setHeight] = useState<number | null>(null);
  const [isClosing, setIsClosing] = useState(false);
  const timer = useRef(0);

  const close = useCallback(() => {
    setIsClosing(true);
    timer.current = window.setTimeout(onClose, CLOSE_MS);
  }, [onClose]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    const stopBack = onBack(close);
    return () => {
      clearTimeout(timer.current);
      window.removeEventListener('keydown', onKey);
      stopBack();
    };
  }, [close]);

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest('input, button')) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const startHeight = heightOf(detent);
    setHeight(startHeight);
    setDrag({ id: event.pointerId, startY: event.clientY, startHeight, lastY: event.clientY, lastTime: event.timeStamp, speed: 0 });
  };

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    if (!drag || event.pointerId !== drag.id) return;
    const elapsed = Math.max(1, event.timeStamp - drag.lastTime);
    setHeight(Math.min(fullHeight(), Math.max(0, drag.startHeight + drag.startY - event.clientY)));
    setDrag({ ...drag, lastY: event.clientY, lastTime: event.timeStamp, speed: (drag.lastY - event.clientY) / elapsed });
  };

  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    if (!drag || event.pointerId !== drag.id) return;
    const current = height ?? drag.startHeight;
    const half = heightOf('half');
    setDrag(null);
    setHeight(null);
    if (drag.speed < -FLICK_SPEED && detent === 'half') return close();
    if (current < half * 0.7) return close();
    if (drag.speed > FLICK_SPEED) return onDetent('full');
    if (drag.speed < -FLICK_SPEED) return onDetent('half');
    onDetent(current > (half + fullHeight()) / 2 ? 'full' : 'half');
  };

  const shown = isClosing ? 0 : height ?? heightOf(detent);
  const className = ['drag-sheet', drag ? 'is-dragging' : '', detent === 'full' ? 'is-full' : ''].filter(Boolean).join(' ');

  return (
    <div className={isClosing ? 'drag-layer is-hidden' : 'drag-layer'}>
      <div className="drag-scrim" onClick={close} />
      <section className={className} style={{ height: shown }} role="dialog" aria-label={label}>
        <header className="drag-head" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
          <div className="sheet-grab" />
          {head(close)}
        </header>
        <div className="drag-body">{children(close)}</div>
      </section>
    </div>
  );
}
