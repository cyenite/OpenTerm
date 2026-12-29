import { sessionStatuses, STRIP_AFTER_MS, STRIP_BEFORE_MS, type SessionStatus } from '../../../src/lib/session-status';
import { countdown } from '../calendar';
import { useNow } from '../use-now';

const hourFormat = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

// The four forex sessions on a strip from eight hours ago to sixteen ahead, with now marked,
// then each one's state and when it next changes.
export function SessionsCard() {
  const now = useNow(30_000);
  const statuses = sessionStatuses(now);
  const span = STRIP_BEFORE_MS + STRIP_AFTER_MS;
  const at = (time: number) => `${(time - now + STRIP_BEFORE_MS) / span * 100}%`;
  const ticks = [-6, 0, 6, 12].map((hours) => now + hours * 3_600_000);
  return (
    <div className="sessions-card">
      <div className="session-strip" aria-hidden="true">
        {statuses.map((status) => (
          <div key={status.key} className="session-lane" data-session={status.key}>
            {status.bands.map((band) => <i key={band.start} style={{ left: at(band.start), width: `${(band.end - band.start) / span * 100}%` }} />)}
          </div>
        ))}
        <span className="session-now" style={{ left: at(now) }} />
        <div className="session-ticks num">
          {ticks.map((tick) => <span key={tick} style={{ left: at(tick) }}>{tick === now ? 'Now' : hourFormat.format(tick)}</span>)}
        </div>
      </div>
      {statuses.map((status) => <SessionRow key={status.key} now={now} status={status} />)}
    </div>
  );
}

interface SessionRowProps {
  readonly now: number;
  readonly status: SessionStatus;
}

function SessionRow({ now, status }: SessionRowProps) {
  return (
    <div className="session-row" data-session={status.key}>
      <span className="session-swatch" />
      <span className="session-name">{status.label}</span>
      <span className={status.isOpen ? 'session-state is-open' : 'session-state'}>{status.isOpen ? 'Open' : 'Closed'}</span>
      <span className="session-change num">{status.isOpen ? 'closes' : 'opens'} in {countdown(status.changeAt - now)}</span>
    </div>
  );
}
