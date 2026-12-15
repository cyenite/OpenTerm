import { newsImpacts, type NewsEvent, type NewsImpact } from '../../shared/news';

export const calendarRanges = [
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'This week' },
] as const;

export type CalendarRange = (typeof calendarRanges)[number]['key'];

export const calendarCurrencies = ['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'NZD', 'CAD', 'CHF', 'CNY'] as const;

export interface CalendarFilter {
  readonly range: CalendarRange;
  readonly impacts: readonly NewsImpact[];
  // Empty means every currency.
  readonly currencies: readonly string[];
}

export interface CalendarDay {
  readonly key: string;
  readonly label: string;
  readonly events: readonly NewsEvent[];
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
// A release stays under Upcoming for a while after its time, so its actual reading can be looked up.
const SHOWN_PAST_MS = 30 * MINUTE_MS;
const SOON_MS = 24 * HOUR_MS;
// ForexFactory's currency for releases that move every market, such as G20 meetings.
const EVERY_CURRENCY = 'All';

export const defaultCalendarFilter: CalendarFilter = { range: 'upcoming', impacts: ['high', 'medium'], currencies: [] };

export function restoreCalendarFilter(value: unknown): CalendarFilter {
  if (!value || typeof value !== 'object') return defaultCalendarFilter;
  const raw = value as Partial<Record<keyof CalendarFilter, unknown>>;
  const savedImpacts: unknown[] = Array.isArray(raw.impacts) ? raw.impacts : [];
  const savedCurrencies: unknown[] = Array.isArray(raw.currencies) ? raw.currencies : [];
  const range = calendarRanges.find((item) => item.key === raw.range)?.key ?? defaultCalendarFilter.range;
  const impacts = Array.isArray(raw.impacts) ? newsImpacts.map((item) => item.key).filter((key) => savedImpacts.includes(key)) : defaultCalendarFilter.impacts;
  return { range, impacts, currencies: calendarCurrencies.filter((code) => savedCurrencies.includes(code)) };
}

const dayKey = (time: number) => {
  const date = new Date(time);
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
};

export function shownEvents(events: readonly NewsEvent[], filter: CalendarFilter, now: number): NewsEvent[] {
  const today = dayKey(now);
  return events
    .filter((event) => filter.range === 'week' || (filter.range === 'today' ? dayKey(event.time) === today : event.time >= now - SHOWN_PAST_MS))
    .filter((event) => filter.impacts.includes(event.impact))
    .filter((event) => !filter.currencies.length || event.currency === EVERY_CURRENCY || filter.currencies.includes(event.currency))
    .sort((left, right) => left.time - right.time);
}

export function calendarDays(events: readonly NewsEvent[], now: number): CalendarDay[] {
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const days = new Map<string, NewsEvent[]>();
  for (const event of events) days.set(dayKey(event.time), [...(days.get(dayKey(event.time)) ?? []), event]);
  return [...days].map(([key, dayEvents]) => ({
    key,
    label: key === dayKey(now) ? 'Today' : key === dayKey(tomorrow.getTime()) ? 'Tomorrow' : new Date(dayEvents[0].time).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short' }),
    events: dayEvents,
  }));
}

// How far off a release is, for the next day's worth; past and distant ones need no countdown.
export function untilLabel(time: number, now: number): string | null {
  const ahead = time - now;
  if (ahead < 0 || ahead > SOON_MS) return null;
  if (ahead < MINUTE_MS) return 'now';
  if (ahead < HOUR_MS) return `in ${Math.floor(ahead / MINUTE_MS)} min`;
  return `in ${Math.floor(ahead / HOUR_MS)} h`;
}
