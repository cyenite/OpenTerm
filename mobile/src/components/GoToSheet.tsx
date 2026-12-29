import { useState } from 'react';
import type { Timeframe } from '../../../shared/protocol';
import type { ChartTimeZone } from '../../../src/lib/chart-time-zone';
import { fieldOf, timeframeReaching, timeOfField, zoneLabel } from '../chart-clock';
import { timeframeLabel } from '../chart-options';
import { Sheet } from './Sheet';

interface GoToSheetProps {
  readonly zone: ChartTimeZone;
  readonly timeframe: Timeframe;
  readonly onGo: (time: number) => void;
  readonly onClose: () => void;
}

const DAY = 86_400_000;

const jumps = [
  { days: 1, label: '1 day ago' },
  { days: 7, label: '1 week ago' },
  { days: 30, label: '1 month ago' },
  { days: 91, label: '3 months ago' },
  { days: 365, label: '1 year ago' },
  { days: 730, label: '2 years ago' },
] as const;

// Takes the chart to a date. One further back than the chart's timeframe can hold is shown on the
// shortest that reaches it, which is said before it happens.
export function GoToSheet({ zone, timeframe, onGo, onClose }: GoToSheetProps) {
  const [now] = useState(() => Date.now());
  const isDaily = fieldOf(now, zone, timeframe).length === 10;
  const [value, setValue] = useState(() => fieldOf(now - 7 * DAY, zone, timeframe));
  const time = timeOfField(value, zone, timeframe);
  const isPast = time !== null && time < now;
  const reaching = isPast ? timeframeReaching(time, now, timeframe) : timeframe;

  const go = (picked: number) => {
    onGo(picked);
    onClose();
  };

  return (
    <Sheet title="Go to a date" onClose={onClose}>
      <div className="sort-grid">
        {jumps.map((jump) => <button key={jump.days} className="chip tap" onClick={() => go(now - jump.days * DAY)}>{jump.label}</button>)}
      </div>
      <label className="field-label go-field">
        {isDaily ? 'Date' : `Date and time, ${zoneLabel(zone)}`}
        <input className="note-field num" type={isDaily ? 'date' : 'datetime-local'} max={fieldOf(now, zone, timeframe)} value={value} onChange={(event) => setValue(event.target.value)} />
      </label>
      {!isPast && <p className="field-error">Pick a date in the past.</p>}
      {reaching !== timeframe && <p className="sheet-hint">That far back the chart changes to {timeframeLabel(reaching)}.</p>}
      <button className="primary-button go-button tap" disabled={!isPast} onClick={() => isPast && go(time)}>Go</button>
    </Sheet>
  );
}
