import { useRef, type PointerEvent } from 'react';
import { nextSessionChange, sessionStatuses } from '../../../src/lib/session-status';
import type { NewsEvent } from '../../../shared/news';
import { countdown } from '../calendar';
import { useNow } from '../use-now';

interface SessionTrayProps {
  readonly next: { readonly event: NewsEvent; readonly isSoon: boolean } | null;
  readonly onOpen: () => void;
}

const PULL_PX = 14;

// The market's own sheet, resting under the chart: which sessions are open and when that next
// changes, and the event that moves this market next. A pull up or a tap opens the sheet.
export function SessionTray({ next, onOpen }: SessionTrayProps) {
  const now = useNow(30_000);
  const startY = useRef<number | null>(null);
  const hasPulled = useRef(false);
  const statuses = sessionStatuses(now);
  const change = nextSessionChange(statuses);

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    hasPulled.current = false;
    startY.current = event.clientY;
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    if (startY.current === null || startY.current - event.clientY < PULL_PX) return;
    startY.current = null;
    hasPulled.current = true;
    onOpen();
  };

  const release = () => { startY.current = null; };

  return (
    <button className="session-tray" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={release} onPointerCancel={release} onClick={() => !hasPulled.current && onOpen()}>
      <span className="tray-lights" aria-hidden="true">
        {statuses.map((status) => <i key={status.key} data-session={status.key} className={status.isOpen ? 'is-open' : ''} />)}
      </span>
      <span className="tray-session num"><b>{change.label}</b> {change.isOpen ? 'closes' : 'opens'} in {countdown(change.changeAt - now)}</span>
      {next && (
        <span className={next.isSoon ? 'tray-event num is-soon' : 'tray-event num'} data-impact={next.event.impact}>
          <span className="impact-dot" />
          <span>{next.event.currency} {next.event.title}</span>
          <b>{countdown(next.event.time - now)}</b>
        </span>
      )}
    </button>
  );
}
