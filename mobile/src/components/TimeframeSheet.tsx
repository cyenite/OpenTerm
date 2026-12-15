import { useState } from 'react';
import type { Timeframe } from '../../../shared/protocol';
import { feedTimeframes, timeframeUnits } from '../chart-options';
import { Sheet } from './Sheet';

interface TimeframeSheetProps {
  readonly value: Timeframe;
  readonly pinned: readonly Timeframe[];
  readonly onPick: (timeframe: Timeframe) => void;
  readonly onPinned: (pinned: Timeframe[]) => void;
  readonly onClose: () => void;
}

// Every timeframe the feed serves. A tap charts it; in Edit, a tap pins it to the bar under the
// chart or takes it off, keeping at least one.
export function TimeframeSheet({ value, pinned, onPick, onPinned, onClose }: TimeframeSheetProps) {
  const [isEditing, setIsEditing] = useState(false);

  const press = (timeframe: Timeframe) => {
    if (!isEditing) {
      onPick(timeframe);
      onClose();
      return;
    }
    const isPinned = pinned.includes(timeframe);
    if (isPinned && pinned.length === 1) return;
    onPinned(feedTimeframes.map((period) => period.key).filter((key) => key === timeframe ? !isPinned : pinned.includes(key)));
  };

  return (
    <Sheet
      title="Timeframe"
      action={<button className="text-button tap" onClick={() => setIsEditing(!isEditing)}>{isEditing ? 'Done' : 'Edit'}</button>}
      onClose={onClose}
    >
      <p className="sheet-hint">{isEditing ? 'Pinned timeframes show under the chart.' : 'Edit chooses the timeframes under the chart.'}</p>
      {timeframeUnits.map((unit) => (
        <section key={unit.key} className="sheet-section">
          <h3>{unit.label}</h3>
          <div className="frame-grid">
            {feedTimeframes.filter((period) => period.unit === unit.key).map((period) => {
              const isPinned = pinned.includes(period.key);
              const classes = ['frame-tile', 'tap', !isEditing && period.key === value ? 'is-sel' : '', isEditing && isPinned ? 'is-pinned' : ''].filter(Boolean).join(' ');
              return (
                <button key={period.key} className={classes} aria-pressed={isEditing ? isPinned : period.key === value} onClick={() => press(period.key)}>
                  <span className="num">{period.label}</span>
                  {isEditing && <span className="frame-pin" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </Sheet>
  );
}
