import { shiftTime, unshiftTime, type TimeOffset } from '@meridian/charts/core/time-offset';
import { chartToUtc } from './market-sessions';
import { zoneOffsetMs, type ServerClock } from './server-clock';

// Which clock the charts print. 'broker' prints bar times as they arrive, 'local' follows this
// computer, anything else is a zone name such as 'Europe/Bucharest'.
export type ChartTimeZone = string;

export const brokerZone = 'broker';
export const localZone = 'local';

const HOUR = 3_600_000;
const MINUTE = 60_000;
const DAY = 24 * HOUR;
const HALF_HOUR = 30 * MINUTE;
const CACHE_LIMIT = 20_000;

export function isChartTimeZone(value: unknown): value is ChartTimeZone {
  if (typeof value !== 'string' || !value) return false;
  if (value === brokerZone || value === localZone) return true;
  try { return !!new Intl.DateTimeFormat('en-US', { timeZone: value }); }
  catch { return false; }
}

export const systemZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

const namedZone = (zone: ChartTimeZone): string => zone === localZone ? systemZone() : zone;

// Null for the broker's clock, which depends on the account rather than on a zone.
export const zoneOffsetAt = (zone: ChartTimeZone, utc: number): number | null => zone === brokerZone ? null : zoneOffsetMs(namedZone(zone), utc);

// What moves a chart's bar times into the zone. `clock` is the server clock that stamped them, null
// when they are UTC. Clocks only change on a half hour, so each half hour is worked out once: a
// chart asks for hundreds of bars a frame.
export function chartTimeOffset(zone: ChartTimeZone, clock: ServerClock | null): TimeOffset | null {
  if (zone === brokerZone || !isChartTimeZone(zone)) return null;
  const known = new Map<number, number>();
  return (time) => {
    const slot = Math.floor(time / HALF_HOUR);
    const found = known.get(slot);
    if (found !== undefined) return found;
    const start = slot * HALF_HOUR;
    const utc = clock ? chartToUtc(clock, start) : start;
    const offset = utc - start + zoneOffsetMs(namedZone(zone), utc);
    if (known.size >= CACHE_LIMIT) known.clear();
    known.set(slot, offset);
    return offset;
  };
}

// Bars of a day or longer are trading days, so their dates are never moved.
export const shownChartTime = (time: number, offsetAt: TimeOffset | null, intervalMs: number): number => offsetAt && intervalMs < DAY ? shiftTime(time, offsetAt) : time;
export const chartTimeOfShown = (shown: number, offsetAt: TimeOffset | null, intervalMs: number): number => offsetAt && intervalMs < DAY ? unshiftTime(shown, offsetAt) : shown;

export function offsetLabel(offsetMs: number): string {
  const minutes = Math.round(Math.abs(offsetMs) / MINUTE);
  if (!minutes) return 'UTC';
  return `UTC${offsetMs < 0 ? '-' : '+'}${Math.floor(minutes / 60)}${minutes % 60 ? `:${String(minutes % 60).padStart(2, '0')}` : ''}`;
}

// Zones the platform still lists under a city's former name.
const cityNames: Readonly<Record<string, string>> = {
  'Asia/Calcutta': 'Kolkata',
  'Asia/Katmandu': 'Kathmandu',
  'Asia/Rangoon': 'Yangon',
  'Asia/Saigon': 'Ho Chi Minh City',
  'Europe/Kiev': 'Kyiv',
};

export const cityOf = (zone: string): string => cityNames[zone] ?? zone.slice(zone.lastIndexOf('/') + 1).replaceAll('_', ' ');

export const zoneName = (zone: ChartTimeZone): string => zone === brokerZone ? 'Broker time' : zone === localZone ? `This computer (${cityOf(systemZone())})` : cityOf(zone);

export interface ZoneChoice {
  readonly zone: ChartTimeZone;
  readonly label: string;
  readonly offset: string;
}

// Every zone the platform knows, west to east and then by city.
export function zoneChoices(now: number): ZoneChoice[] {
  return Intl.supportedValuesOf('timeZone')
    .filter((zone) => zone.includes('/') && !zone.startsWith('Etc/'))
    .map((zone) => ({ zone, label: cityOf(zone), offsetMs: zoneOffsetMs(zone, now) }))
    .sort((left, right) => left.offsetMs - right.offsetMs || left.label.localeCompare(right.label))
    .map(({ zone, label, offsetMs }) => ({ zone, label, offset: offsetLabel(offsetMs) }));
}

// By city, region or offset: 'buch', 'europe' and 'utc+2' all find Bucharest. A whole offset does
// not find the half-hour zones beside it.
export function searchZones(choices: readonly ZoneChoice[], query: string): readonly ZoneChoice[] {
  const text = query.trim().toLowerCase();
  if (!text) return choices;
  const offset = /^(?:utc|gmt)?\s*([+-]\d.*)$/.exec(text)?.[1];
  if (offset) return choices.filter((choice) => choice.offset.toLowerCase() === `utc${offset}`);
  return choices.filter((choice) => [choice.label, choice.zone.replaceAll('_', ' '), choice.offset].some((name) => name.toLowerCase().includes(text)));
}
