import { Store } from '../../src/lib/store';
import { feedRoutes, type CalendarFeed } from '../../shared/feed-alerts';
import { isNewsImpact, newsImpacts, type NewsEvent, type NewsImpact } from '../../shared/news';
import { feedUrl } from './config';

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
  readonly currencies: readonly string[];
}

export interface CalendarState {
  readonly error: string;
  readonly events: readonly NewsEvent[];
  readonly isLoading: boolean;
  readonly fetchedAt: number;
}

const FEED_KEY = 'openterm-charts.calendar';
const FILTER_KEY = 'openterm-charts.calendar-filter';
const REFRESH_MS = 30 * 60_000;
const SOON_MS = 60 * 60_000;
const NEAR_MS = 24 * 60 * 60_000;
const SHOWN_PAST_MS = 30 * 60_000;

const defaultFilter: CalendarFilter = { range: 'upcoming', impacts: ['high', 'medium'], currencies: [] };

function readFeed(): Pick<CalendarState, 'events' | 'fetchedAt'> {
  try {
    const raw = JSON.parse(localStorage.getItem(FEED_KEY) ?? 'null') as CalendarFeed | null;
    return raw && Array.isArray(raw.events) ? { events: raw.events, fetchedAt: raw.fetchedAt } : { events: [], fetchedAt: 0 };
  } catch {
    return { events: [], fetchedAt: 0 };
  }
}

function readFilter(): CalendarFilter {
  try {
    const raw = JSON.parse(localStorage.getItem(FILTER_KEY) ?? 'null') as Partial<CalendarFilter> | null;
    if (!raw) return defaultFilter;
    return {
      range: calendarRanges.some((range) => range.key === raw.range) ? raw.range! : defaultFilter.range,
      impacts: Array.isArray(raw.impacts) ? raw.impacts.filter(isNewsImpact) : defaultFilter.impacts,
      currencies: Array.isArray(raw.currencies) ? raw.currencies.filter((code): code is string => typeof code === 'string') : [],
    };
  } catch {
    return defaultFilter;
  }
}

export const calendar = new Store<CalendarState>({ error: '', isLoading: false, ...readFeed() });

export const calendarFilter = new Store<CalendarFilter>(readFilter());

calendarFilter.subscribe(() => localStorage.setItem(FILTER_KEY, JSON.stringify(calendarFilter.get())));

let timer = 0;

export async function refreshCalendar(): Promise<void> {
  if (!feedUrl || calendar.get().isLoading) return;
  calendar.set({ isLoading: true });
  try {
    const response = await fetch(new URL(feedRoutes.calendar, feedUrl.endsWith('/') ? feedUrl : `${feedUrl}/`));
    if (!response.ok) throw new Error(response.status === 503 ? 'The calendar is not available yet.' : `The calendar could not load (${response.status}).`);
    const feed = await response.json() as CalendarFeed;
    localStorage.setItem(FEED_KEY, JSON.stringify(feed));
    calendar.set({ error: '', events: feed.events, fetchedAt: feed.fetchedAt });
  } catch (error) {
    calendar.set({ error: error instanceof TypeError ? 'No connection to the calendar.' : (error as Error).message });
  } finally {
    calendar.set({ isLoading: false });
  }
}

export function startCalendar(): void {
  void refreshCalendar();
  window.clearInterval(timer);
  timer = window.setInterval(() => void refreshCalendar(), REFRESH_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - calendar.get().fetchedAt > REFRESH_MS) void refreshCalendar();
  });
}

// The currencies a market moves with, as the calendar names them: EURUSD gives EUR and USD,
// XAUUSD only USD, since gold has no calendar of its own.
export function currenciesOf(symbol: string): string[] {
  const codes = [symbol.slice(0, 3), symbol.slice(3, 6)];
  return codes.filter((code) => (calendarCurrencies as readonly string[]).includes(code));
}

// An empty list of impacts or currencies leaves that filter off, as a chip row with none picked reads.
export function matchesFilter(event: NewsEvent, filter: Pick<CalendarFilter, 'impacts' | 'currencies'>): boolean {
  return (!filter.impacts.length || filter.impacts.includes(event.impact)) && (!filter.currencies.length || filter.currencies.includes(event.currency));
}

function startOfDay(time: number): number {
  const day = new Date(time);
  day.setHours(0, 0, 0, 0);
  return day.getTime();
}

export function eventsInRange(events: readonly NewsEvent[], filter: CalendarFilter, now: number): NewsEvent[] {
  const matching = events.filter((event) => matchesFilter(event, filter));
  if (filter.range === 'week') return matching;
  if (filter.range === 'today') {
    const start = startOfDay(now);
    return matching.filter((event) => event.time >= start && event.time < start + 86_400_000);
  }
  return matching.filter((event) => event.time >= now - SHOWN_PAST_MS);
}

// The next high-impact event for the market on the chart within a day, for the chip under the
// top bar; `isSoon` when it is within the hour.
export function nextEventFor(events: readonly NewsEvent[], symbol: string, now: number): { event: NewsEvent; isSoon: boolean } | null {
  const currencies = currenciesOf(symbol);
  const event = events.find((candidate) => candidate.impact === 'high' && candidate.time > now && candidate.time - now < NEAR_MS && currencies.includes(candidate.currency));
  return event ? { event, isSoon: event.time - now < SOON_MS } : null;
}

export function countdown(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return minutes % 60 ? `${hours}h ${minutes % 60}m` : `${hours}h`;
}

export const impactLabel = (impact: NewsImpact): string => newsImpacts.find((entry) => entry.key === impact)!.label;
