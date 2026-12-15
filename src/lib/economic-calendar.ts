import type { NewsEvent } from '../../shared/news';
import { automation } from './automation';
import { restoreCalendarFilter, type CalendarFilter } from './economic-calendar-model';
import { Store } from './store';

const FILTER_KEY = 'openterm.calendar-filter.v1';
const STALE_MS = 30 * 60_000;

export interface CalendarState {
  readonly error: string;
  readonly fetchedAt: number;
  readonly isLoading: boolean;
  readonly events: readonly NewsEvent[];
  readonly filter: CalendarFilter;
}

function savedFilter(): CalendarFilter {
  try { return restoreCalendarFilter(JSON.parse(localStorage.getItem(FILTER_KEY) ?? 'null')); }
  catch { return restoreCalendarFilter(null); }
}

export const economicCalendar = new Store<CalendarState>({ error: '', fetchedAt: 0, isLoading: false, events: [], filter: savedFilter() });

export function changeCalendarFilter(change: (filter: CalendarFilter) => Partial<CalendarFilter>): void {
  const current = economicCalendar.get().filter;
  const filter = { ...current, ...change(current) };
  economicCalendar.set({ filter });
  try { localStorage.setItem(FILTER_KEY, JSON.stringify(filter)); }
  catch { /* the filter still applies until the app closes */ }
}

// The desktop's calendar refreshes itself when its week is old; a forced load asks it to fetch now.
export async function loadCalendar(isForced = false): Promise<void> {
  const state = economicCalendar.get();
  if (state.isLoading || (!isForced && state.fetchedAt && Date.now() - state.fetchedAt < STALE_MS)) return;
  economicCalendar.set({ isLoading: true, error: '' });
  try {
    if (isForced) await automation.request('news.refresh', {});
    const view = await automation.request('news.week', {});
    economicCalendar.set({ events: view.events, fetchedAt: view.status.fetchedAt ?? Date.now(), error: view.status.error ?? '' });
  } catch (error) {
    economicCalendar.set({ error: (error as Error).message });
  } finally {
    economicCalendar.set({ isLoading: false });
  }
}
