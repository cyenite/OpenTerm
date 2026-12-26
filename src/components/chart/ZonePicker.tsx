import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { brokerZone, localZone, offsetLabel, searchZones, zoneChoices, zoneName, zoneOffsetAt, type ChartTimeZone, type ZoneChoice } from '../../lib/chart-time-zone';
import { useStore } from '../../lib/store';
import { workspace } from '../../lib/workspace';
import { Glyph } from '../ui/Glyph';
import { Popover, type PopoverPlacement } from '../ui/Popover';

interface ZonePickerProps {
  anchor: RefObject<HTMLElement | null>;
  placement: PopoverPlacement;
  onClose: () => void;
}

// The choices that are not a city: they lead the list, and a search finds them by name too.
const leadingChoices = (now: number): ZoneChoice[] => [
  { zone: brokerZone, label: zoneName(brokerZone), offset: 'As sent' },
  { zone: localZone, label: zoneName(localZone), offset: offsetLabel(zoneOffsetAt(localZone, now) ?? 0) },
  { zone: 'UTC', label: 'UTC', offset: 'UTC' },
];

// The clock every chart prints its times in. It opens on the zone in use; typing narrows the list.
export function ZonePicker({ anchor, placement, onClose }: ZonePickerProps) {
  const current = useStore(workspace, (state) => state.chartTimeZone);
  const [query, setQuery] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const choices = useMemo(() => { const now = Date.now(); return [...leadingChoices(now), ...zoneChoices(now)]; }, []);
  const shown = searchZones(choices, query);
  useEffect(() => {
    const box = list.current;
    const row = box?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (box && row) box.scrollTop = row.offsetTop - (box.clientHeight - row.offsetHeight) / 2;
  }, []);
  const choose = (zone: ChartTimeZone) => {
    workspace.set({ chartTimeZone: zone });
    onClose();
    anchor.current?.focus();
  };
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const rows = [...(list.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];
    const at = rows.indexOf(event.target as HTMLElement);
    const next = at + step;
    if (at >= 0 && next < 0) event.currentTarget.querySelector('input')?.focus();
    else rows[Math.min(next, rows.length - 1)]?.focus();
  };
  return (
    <Popover anchor={anchor} label="Chart time zone" width={280} placement={placement} className="zone-picker" onClose={onClose}>
      <div onKeyDown={move}>
        <label className="inp zone-search">
          <Glyph name="search" size={14} />
          <input className="plain" type="search" value={query} placeholder="Search time zones" aria-label="Search time zones" spellCheck={false} autoComplete="off" data-autofocus onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && shown[0]) choose(shown[0].zone); }} />
        </label>
        <div ref={list} className="zone-list scroll" role="listbox" aria-label="Time zones">
          {shown.map((choice) => (
            <button key={choice.zone} type="button" role="option" aria-selected={choice.zone === current} className={`row mi tap${choice.zone === current ? ' is-on' : ''}`} title={choice.zone.includes('/') ? choice.zone.replaceAll('_', ' ') : undefined} onClick={() => choose(choice.zone)}>
              <span className="zone-name">{choice.label}</span>
              <span className="mi-note">{choice.offset}</span>
            </button>
          ))}
          {!shown.length && <p className="popover-text">No time zone matches "{query}".</p>}
        </div>
      </div>
    </Popover>
  );
}
