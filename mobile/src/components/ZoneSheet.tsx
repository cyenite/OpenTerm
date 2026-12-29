import { useMemo, useState } from 'react';
import { localZone, searchZones, zoneChoices, type ChartTimeZone } from '../../../src/lib/chart-time-zone';
import { useStore } from '../../../src/lib/store';
import { zoneLabel } from '../chart-clock';
import { prefs, type Prefs } from '../prefs';
import { Icon } from './Icon';
import { Sheet } from './Sheet';

interface ZoneSheetProps {
  readonly onClose: () => void;
}

const selectZone = (state: Prefs) => state.chartZone;

export function ZoneSheet({ onClose }: ZoneSheetProps) {
  const [query, setQuery] = useState('');
  const zone = useStore(prefs, selectZone);
  const choices = useMemo(() => zoneChoices(Date.now()), []);
  const found = searchZones(choices, query);

  const pick = (chartZone: ChartTimeZone) => {
    prefs.set({ chartZone });
    onClose();
  };

  return (
    <Sheet title="Time zone" isTall onClose={onClose}>
      <p className="sheet-hint">For the times on the chart. Sessions, the calendar and alerts stay in this phone's time.</p>
      <label className="search-field">
        <Icon name="search" />
        <input type="search" placeholder="City, region or UTC+2" value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      <ul className="list zone-list">
        {!query.trim() && (
          <li>
            <button className={zone === localZone ? 'list-row tap is-sel' : 'list-row tap'} aria-pressed={zone === localZone} onClick={() => pick(localZone)}>
              <Icon name="phone" /><span className="grow">{zoneLabel(localZone)}</span>{zone === localZone && <Icon name="check" />}
            </button>
          </li>
        )}
        {found.map((choice) => (
          <li key={choice.zone}>
            <button className={zone === choice.zone ? 'list-row tap is-sel' : 'list-row tap'} aria-pressed={zone === choice.zone} onClick={() => pick(choice.zone)}>
              <span className="grow">{choice.label}</span><span className="tag num">{choice.offset}</span>{zone === choice.zone && <Icon name="check" />}
            </button>
          </li>
        ))}
      </ul>
      {!found.length && <p className="empty">No time zone matches "{query}".</p>}
    </Sheet>
  );
}
