import { Fragment, useEffect, useMemo } from 'react';
import { useStore } from '../../../src/lib/store';
import { newsImpacts, type NewsEvent, type NewsImpact } from '../../../shared/news';
import { alertsState, setCalendarRule } from '../alerts';
import { calendar, calendarCurrencies, calendarFilter, calendarRanges, currenciesOf, eventsInRange, impactLabel, refreshCalendar, type CalendarFilter } from '../calendar';
import { feedUrl } from '../config';
import { prefs } from '../prefs';
import { useNow } from '../use-now';
import { Segmented, SwitchRow } from './Controls';
import { Sheet } from './Sheet';

interface CalendarSheetProps {
  readonly onClose: () => void;
}

const dayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const leadTimes = [5, 15, 30, 60] as const;

const dayKey = (time: number) => new Date(time).toDateString();
const selectWatchlist = (state: { watchlist: readonly string[] }) => state.watchlist;

function clock(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  return parts.map((part) => String(part).padStart(2, '0')).join(':');
}

// The week's economic events, filtered by impact and currency, with the next one counting down.
// Notifications follow the same filter, so what is shown is what is announced.
export function CalendarSheet({ onClose }: CalendarSheetProps) {
  const now = useNow(1000);
  const filter = useStore(calendarFilter, (state) => state);
  const { events, error, isLoading } = useStore(calendar, (state) => state);
  const { alerts, hasPush } = useStore(alertsState, (state) => state);
  const watchlist = useStore(prefs, selectWatchlist);
  const myCurrencies = useMemo(() => [...new Set(watchlist.flatMap(currenciesOf))], [watchlist]);
  const shown = eventsInRange(events, filter, now);
  const next = shown.find((event) => event.time > now) ?? null;
  const rule = alerts.calendar;

  useEffect(() => void refreshCalendar(), []);

  const change = (patch: Partial<CalendarFilter>) => {
    calendarFilter.set(patch);
    const merged = { ...calendarFilter.get() };
    if (rule.isEnabled) setCalendarRule({ impacts: merged.impacts, currencies: merged.currencies });
  };

  const toggleImpact = (impact: NewsImpact) => change({ impacts: filter.impacts.includes(impact) ? filter.impacts.filter((key) => key !== impact) : [...filter.impacts, impact] });
  const toggleCurrency = (code: string) => change({ currencies: filter.currencies.includes(code) ? filter.currencies.filter((key) => key !== code) : [...filter.currencies, code] });
  const isMine = myCurrencies.length > 0 && filter.currencies.length === myCurrencies.length && myCurrencies.every((code) => filter.currencies.includes(code));

  return (
    <Sheet title="Economic calendar" isTall onClose={onClose}>
      {next ? <NextEvent event={next} now={now} /> : null}
      <Segmented label="Range" value={filter.range} options={calendarRanges} onChange={(range) => change({ range })} />
      <div className="chips calendar-chips" role="group" aria-label="Impact">
        {newsImpacts.map((impact) => (
          <button key={impact.key} className={filter.impacts.includes(impact.key) ? 'chip impact-chip is-on tap' : 'chip impact-chip tap'} data-impact={impact.key} aria-pressed={filter.impacts.includes(impact.key)} onClick={() => toggleImpact(impact.key)}>
            <span className="impact-dot" data-impact={impact.key} />{impact.label}
          </button>
        ))}
      </div>
      <div className="chips calendar-chips" role="group" aria-label="Currencies">
        <button className={!filter.currencies.length ? 'chip is-on tap' : 'chip tap'} aria-pressed={!filter.currencies.length} onClick={() => change({ currencies: [] })}>All</button>
        {myCurrencies.length > 0 && <button className={isMine ? 'chip is-on tap' : 'chip tap'} aria-pressed={isMine} onClick={() => change({ currencies: myCurrencies })}>My markets</button>}
        {calendarCurrencies.map((code) => (
          <button key={code} className={filter.currencies.includes(code) && !isMine ? 'chip is-on tap' : 'chip tap'} aria-pressed={filter.currencies.includes(code)} onClick={() => toggleCurrency(code)}>{code}</button>
        ))}
      </div>
      {!feedUrl && <p className="notice is-quiet">This build has no feed, so there is no calendar to show.</p>}
      {feedUrl && error && !events.length && (
        <div className="empty-state">
          <p>{error}</p>
          <button className="text-button tap" onClick={() => void refreshCalendar()}>Try again</button>
        </div>
      )}
      {feedUrl && isLoading && !events.length && <p className="sheet-hint">Loading the week's events...</p>}
      {events.length > 0 && !shown.length && (
        <div className="empty-state">
          <p>No events match these filters.</p>
          <button className="text-button tap" onClick={() => change({ impacts: newsImpacts.map((impact) => impact.key), currencies: [], range: 'week' })}>Show the whole week</button>
        </div>
      )}
      <Timeline events={shown} now={now} />
      <section className="sheet-section">
        <h3>Notifications</h3>
        <div className="group-card">
          <SwitchRow
            label="Notify before events"
            detail={`${filter.impacts.length ? filter.impacts.map(impactLabel).join(', ') : 'No'} impact, ${filter.currencies.length ? filter.currencies.join(', ') : 'all currencies'}`}
            isOn={rule.isEnabled}
            onChange={(isEnabled) => setCalendarRule({ isEnabled, impacts: filter.impacts, currencies: filter.currencies })}
          />
          {rule.isEnabled && (
            <div className="lead-row">
              <Segmented label="How long before" value={String(rule.minutesBefore)} options={leadTimes.map((minutes) => ({ key: String(minutes), label: minutes < 60 ? `${minutes} min` : '1 hour' }))} onChange={(minutes) => setCalendarRule({ minutesBefore: Number(minutes) })} />
            </div>
          )}
        </div>
        {rule.isEnabled && !hasPush && <p className="sheet-hint draw-note">Push notifications aren't set up for this build yet, so these reach the phone once they are.</p>}
      </section>
    </Sheet>
  );
}

interface NextEventProps {
  readonly now: number;
  readonly event: NewsEvent;
}

function NextEvent({ now, event }: NextEventProps) {
  const left = event.time - now;
  return (
    <div className="next-event" data-impact={event.impact} data-soon={left < 3_600_000}>
      <div className="next-copy">
        <span className="next-title">{event.title}</span>
        <span className="next-meta">{event.currency}, {impactLabel(event.impact).toLowerCase()} impact, {timeFormat.format(event.time)}</span>
      </div>
      <span className="next-clock num" aria-label={`Starts in ${clock(left)}`}>{clock(left)}</span>
    </div>
  );
}

interface TimelineProps {
  readonly now: number;
  readonly events: readonly NewsEvent[];
}

function Timeline({ now, events }: TimelineProps) {
  const today = dayKey(now);
  const nextAt = events.findIndex((event) => event.time > now);
  return (
    <ol className="timeline">
      {events.map((event, index) => {
        const isNewDay = index === 0 || dayKey(events[index - 1].time) !== dayKey(event.time);
        const isPast = event.time <= now;
        return (
          <Fragment key={`${event.time}-${event.currency}-${event.title}`}>
            {isNewDay && <li className="timeline-day">{dayKey(event.time) === today ? `Today, ${dayFormat.format(event.time)}` : dayFormat.format(event.time)}</li>}
            {index === nextAt && dayKey(event.time) === today && <li className="timeline-now"><span className="num">Now {timeFormat.format(now)}</span></li>}
            <li className={isPast ? 'timeline-event is-past' : 'timeline-event'} data-impact={event.impact}>
              <span className="timeline-time num">{timeFormat.format(event.time)}</span>
              <span className="timeline-node" data-impact={event.impact} />
              <span className="timeline-copy">
                <span className="timeline-title">{event.title}</span>
                <span className="timeline-figures">
                  <span className="currency-tag">{event.currency}</span>
                  {event.forecast && <span>Forecast <b className="num">{event.forecast}</b></span>}
                  {event.previous && <span>Previous <b className="num">{event.previous}</b></span>}
                </span>
              </span>
            </li>
          </Fragment>
        );
      })}
    </ol>
  );
}
