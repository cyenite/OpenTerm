import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { onBack } from '../back';
import { Icon } from './Icon';

interface SheetProps {
  readonly title: string;
  readonly isTall?: boolean;
  readonly isTitleHidden?: boolean;
  readonly action?: ReactNode;
  readonly children: ReactNode;
  // Set on a sheet opened from another: its title gets a way back to that one.
  readonly onReturn?: () => void;
  readonly onClose: () => void;
}

interface Pull {
  readonly id: number;
  readonly startY: number;
  readonly lastY: number;
  readonly lastTime: number;
  readonly speed: number;
}

const CLOSE_MS = 200;
const FLICK_SPEED = 0.6;
const CLOSE_SHARE = 0.3;

// A panel that rises from the bottom over a dimmed screen. Pulling its head down, a tap outside,
// Escape or Android's back key closes it.
export function Sheet({ title, isTall = false, isTitleHidden = false, action, children, onReturn, onClose }: SheetProps) {
  const [isClosing, setIsClosing] = useState(false);
  const sheet = useRef<HTMLElement>(null);
  const pull = useRef<Pull | null>(null);
  const timer = useRef(0);

  const close = useCallback(() => {
    setIsClosing(true);
    if (sheet.current) {
      sheet.current.classList.remove('is-pulled');
      sheet.current.style.transform = 'translate3d(0, 100%, 0)';
    }
    clearTimeout(timer.current);
    timer.current = window.setTimeout(onClose, CLOSE_MS);
  }, [onClose]);

  const leave = onReturn ?? close;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && leave();
    window.addEventListener('keydown', onKey);
    const stopBack = onBack(leave);
    return () => {
      window.removeEventListener('keydown', onKey);
      stopBack();
    };
  }, [leave]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const place = (offset: number) => {
    if (sheet.current) sheet.current.style.transform = offset ? `translate3d(0, ${offset}px, 0)` : '';
  };

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest('input, button')) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pull.current = { id: event.pointerId, startY: event.clientY, lastY: event.clientY, lastTime: event.timeStamp, speed: 0 };
    sheet.current?.classList.add('is-pulled');
  };

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const current = pull.current;
    if (!current || event.pointerId !== current.id) return;
    pull.current = { ...current, lastY: event.clientY, lastTime: event.timeStamp, speed: (event.clientY - current.lastY) / Math.max(1, event.timeStamp - current.lastTime) };
    place(Math.max(0, event.clientY - current.startY));
  };

  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    const ended = pull.current;
    if (!ended || event.pointerId !== ended.id) return;
    pull.current = null;
    sheet.current?.classList.remove('is-pulled');
    const isCancelled = event.type === 'pointercancel';
    if (!isCancelled && (ended.speed > FLICK_SPEED || ended.lastY - ended.startY > (sheet.current?.offsetHeight ?? 0) * CLOSE_SHARE)) close();
    else place(0);
  };

  return (
    <div className={isClosing ? 'sheet-layer is-closing' : 'sheet-layer'} onClick={close}>
      <section ref={sheet} className={isTall ? 'sheet is-tall' : 'sheet'} role="dialog" aria-modal="true" aria-label={title} onClick={(event) => event.stopPropagation()}>
        <header className="sheet-head" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
          <span className="sheet-grab" />
          <button className="sr-only" onClick={close}>Close {title}</button>
          {!isTitleHidden && (
            <div className="sheet-title-row">
              {onReturn && <button className="page-back tap" aria-label="Back" onClick={onReturn}><Icon name="chevl" size={19} /></button>}
              <h2>{title}</h2>
              {action}
            </div>
          )}
        </header>
        <div className="sheet-body">{children}</div>
      </section>
    </div>
  );
}
