import { calendarWeek, parseCalendarCache } from '../../electron/news-calendar';
import { feedRoutes } from '../../shared/feed-alerts';
import type { NewsEvent, NewsView } from '../../shared/news';

const STALE_MS = 30 * 60_000;
const TIMEOUT_MS = 15_000;
const SHOWN_PAST_MS = 3_600_000;

// The desktop reads ForexFactory itself; a page cannot (no CORS), so the web asks the feed server,
// which serves the same calendar.
export class FeedCalendar {
  private error = '';
  private fetchedAt = 0;
  private events: NewsEvent[] = [];
  private loading?: Promise<void>;

  constructor(private readonly feedUrl: string | undefined) {}

  async week(): Promise<NewsView> {
    if (!this.fetchedAt || Date.now() - this.fetchedAt >= STALE_MS || !this.status().isCovering) await this.refresh();
    return { status: this.status(), events: [...this.events] };
  }

  async refresh(): Promise<NewsView> {
    this.loading ??= this.fetchCalendar().finally(() => { this.loading = undefined; });
    await this.loading;
    return this.view();
  }

  view(): NewsView {
    return { status: this.status(), events: this.events.filter((event) => event.time >= Date.now() - SHOWN_PAST_MS) };
  }

  private status(): NewsView['status'] {
    const now = Date.now();
    const week = calendarWeek(this.events);
    const isCovering = !!week && now >= week.start && now < week.end;
    return { isActive: false, isCovering, ...(this.fetchedAt ? { fetchedAt: this.fetchedAt } : {}), ...(this.error ? { error: this.error } : {}) };
  }

  // A failed refresh keeps the last calendar and says why.
  private async fetchCalendar(): Promise<void> {
    try {
      if (!this.feedUrl) throw new Error('this copy was built without the OpenTerm Feed');
      const response = await fetch(`${this.feedUrl.replace(/\/+$/, '')}/${feedRoutes.calendar}`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!response.ok) throw new Error(`the feed answered HTTP ${response.status}`);
      const cache = parseCalendarCache(await response.json());
      this.events = cache.events;
      this.fetchedAt = cache.fetchedAt || Date.now();
      this.error = '';
    } catch (error) {
      this.error = (error as Error).message;
    }
  }
}
