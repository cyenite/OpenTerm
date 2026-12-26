import { useEffect, useMemo, useRef, useState } from 'react';
import { useBarClockOffset } from '../../lib/chart-time';
import { offsetLabel, zoneName, zoneOffsetAt } from '../../lib/chart-time-zone';
import { formatClock } from '../../lib/format';
import { nextSessionChange, sessionStatuses, timeLeft, type SessionStatus } from '../../lib/session-status';
import { useStore } from '../../lib/store';
import { activeChart, workspace } from '../../lib/workspace';
import { Popover } from '../ui/Popover';
import { ZonePicker } from './ZonePicker';

const MINUTE = 60_000;

function useNow(): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      setNow(Date.now());
      timer = setTimeout(tick, 1000 - Date.now() % 1000);
    };
    timer = setTimeout(tick, 1000 - Date.now() % 1000);
    return () => clearTimeout(timer);
  }, []);
  return now;
}

interface SessionRowProps {
  status: SessionStatus;
  now: number;
  offsetMs: number;
}

function SessionRow({ status, now, offsetMs }: SessionRowProps) {
  return (
    <div className="kv session-line">
      <span><i className={`dot is-${status.isOpen ? 'good' : 'off'}`} aria-hidden />{status.label}</span>
      <span>{status.isOpen ? 'Closes' : 'Opens'} {formatClock(status.changeAt + offsetMs).slice(0, 5)} · in {timeLeft(status.changeAt - now)}</span>
    </div>
  );
}

// Under the charts: the forex session about to change, the zone the charts print their times in,
// and the time there now.
export function ChartClockBar() {
  const now = useNow();
  const zone = useStore(workspace, (state) => state.chartTimeZone);
  const symbol = useStore(workspace, (state) => activeChart(state)?.symbol);
  const barOffsetMs = useBarClockOffset(symbol);
  const offsetMs = zoneOffsetAt(zone, now) ?? barOffsetMs;
  const minute = Math.floor(now / MINUTE);
  const statuses = useMemo(() => sessionStatuses(minute * MINUTE), [minute]);
  const next = nextSessionChange(statuses);
  const zoneButton = useRef<HTMLButtonElement>(null);
  const sessionButton = useRef<HTMLButtonElement>(null);
  const [opened, setOpened] = useState<'zone' | 'sessions' | null>(null);
  const toggle = (panel: 'zone' | 'sessions') => setOpened((current) => (current === panel ? null : panel));
  const close = () => setOpened(null);
  return (
    <div className="chart-clock-bar" onMouseDown={(event) => event.stopPropagation()}>
      <button ref={sessionButton} type="button" className="clock-item plain tap" aria-haspopup="dialog" aria-expanded={opened === 'sessions'} title="Forex market sessions" onClick={() => toggle('sessions')}>
        <span className="session-dots" aria-hidden>{statuses.map((status) => <i key={status.key} className={`dot is-${status.isOpen ? 'good' : 'off'}`} />)}</span>
        <span>{next.label} {next.isOpen ? 'closes' : 'opens'} in {timeLeft(next.changeAt - now)}</span>
      </button>
      <span className="clock-rule" aria-hidden />
      <button ref={zoneButton} type="button" className="clock-item plain tap" aria-haspopup="dialog" aria-expanded={opened === 'zone'} title={`Chart time zone: ${zoneName(zone)}`} onClick={() => toggle('zone')}>
        <span>{offsetLabel(offsetMs)}</span>
        <span className="clock-time">{formatClock(now + offsetMs)}</span>
      </button>
      {opened === 'zone' && <ZonePicker anchor={zoneButton} placement="above-end" onClose={close} />}
      {opened === 'sessions' && (
        <Popover anchor={sessionButton} label="Market sessions" width={290} placement="above-end" onClose={close}>
          <div className="popover-head"><strong>Market sessions</strong><span className="cap">{zoneName(zone)}</span></div>
          {statuses.map((status) => <SessionRow key={status.key} status={status} now={now} offsetMs={offsetMs} />)}
        </Popover>
      )}
    </div>
  );
}
