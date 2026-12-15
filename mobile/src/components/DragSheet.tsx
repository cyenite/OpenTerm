import { onBack } from '../back';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';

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
  readonly height: number;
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
  const [isClosing, setIsClosing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const sheet = useRef<HTMLElement>(null);
  const drag = useRef<Drag | null>(null);
  const timer = useRef(0);
  const full = fullHeight();

  // The sheet is always full height and slides by transform, which the compositor moves without
  // laying out its contents; a drag moves it directly, without a React render per finger move.
  const place = useCallback((height: number) => {
    if (sheet.current) sheet.current.style.transform = `translate3d(0, ${fullHeight() - height}px, 0)`;
  }, []);

  useLayoutEffect(() => {
    if (!isDragging) place(isClosing ? 0 : heightOf(detent));
  }, [detent, isClosing, isDragging, place]);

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
    drag.current = { id: event.pointerId, startY: event.clientY, height: startHeight, startHeight, lastY: event.clientY, lastTime: event.timeStamp, speed: 0 };
    setIsDragging(true);
  };

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const current = drag.current;
    if (!current || event.pointerId !== current.id) return;
    const elapsed = Math.max(1, event.timeStamp - current.lastTime);
    const height = Math.min(fullHeight(), Math.max(0, current.startHeight + current.startY - event.clientY));
    drag.current = { ...current, height, lastY: event.clientY, lastTime: event.timeStamp, speed: (current.lastY - event.clientY) / elapsed };
    place(height);
  };

  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    const ended = drag.current;
    if (!ended || event.pointerId !== ended.id) return;
    const half = heightOf('half');
    drag.current = null;
    setIsDragging(false);
    if (ended.speed < -FLICK_SPEED && detent === 'half') return close();
    if (ended.height < half * 0.7) return close();
    if (ended.speed > FLICK_SPEED) return onDetent('full');
    if (ended.speed < -FLICK_SPEED) return onDetent('half');
    onDetent(ended.height > (half + fullHeight()) / 2 ? 'full' : 'half');
  };

  const className = ['drag-sheet', isDragging ? 'is-dragging' : '', detent === 'full' ? 'is-full' : ''].filter(Boolean).join(' ');
  // At half height the sheet's lower part is off screen; its list gets room to scroll past it.
  const style = { height: full, '--sheet-hidden': `${detent === 'half' ? full - heightOf('half') : 0}px` } as CSSProperties;

  return (
    <div className={isClosing ? 'drag-layer is-hidden' : 'drag-layer'}>
      <div className="drag-scrim" onClick={close} />
      <section ref={sheet} className={className} style={style} role="dialog" aria-label={label}>
        <header className="drag-head" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
          <div className="sheet-grab" />
          {head(close)}
        </header>
        <div className="drag-body">{children(close)}</div>
      </section>
    </div>
  );
}
