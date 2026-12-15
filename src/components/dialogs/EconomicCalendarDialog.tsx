import { useEffect, useState } from 'react';
import { newsImpacts, type NewsEvent, type NewsImpact } from '../../../shared/news';
import { changeCalendarFilter, economicCalendar, loadCalendar } from '../../lib/economic-calendar';
import { calendarCurrencies, calendarDays, calendarRanges, shownEvents, untilLabel, type CalendarDay, type CalendarFilter } from '../../lib/economic-calendar-model';
import { useStore } from '../../lib/store';
import { Segments } from '../ui/Segments';
import { Dialog } from './Dialog';

const TICK_MS = 30_000;

const clock = (time: number) => new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const impactLabel = (impact: NewsImpact) => newsImpacts.find((item) => item.key === impact)!.label;

const toggled = <T,>(list: readonly T[], value: T): T[] => list.includes(value) ? list.filter((item) => item !== value) : [...list, value];

function useNow(): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), TICK_MS);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

interface FilterBarProps {
  filter: CalendarFilter;
}

function FilterBar({ filter }: FilterBarProps) {
  return (
    <div className="ecal-filters">
      <Segments label="Range" value={filter.range} height={28} isFitted options={calendarRanges} onChange={(range) => changeCalendarFilter(() => ({ range }))} />
      <div className="wchips" role="group" aria-label="Impact">
        {newsImpacts.map((impact) => {
          const isOn = filter.impacts.includes(impact.key);
          return <button key={impact.key} type="button" className={`chip tap wchip ecal-impact is-${impact.key}${isOn ? ' is-on' : ''}`} aria-pressed={isOn} onClick={() => changeCalendarFilter((current) => ({ impacts: newsImpacts.map((item) => item.key).filter((key) => toggled(current.impacts, impact.key).includes(key)) }))}>{impact.label}</button>;
        })}
      </div>
      <div className="wchips" role="group" aria-label="Currencies, none chosen shows all">
        {calendarCurrencies.map((code) => {
          const isOn = filter.currencies.includes(code);
          return <button key={code} type="button" className={`chip tap wchip${isOn ? ' is-on' : ''}`} aria-pressed={isOn} onClick={() => changeCalendarFilter((current) => ({ currencies: calendarCurrencies.filter((item) => toggled(current.currencies, code).includes(item)) }))}>{code}</button>;
        })}
      </div>
    </div>
  );
}

interface EventRowProps {
  event: NewsEvent;
  now: number;
}

function EventRow({ event, now }: EventRowProps) {
  const until = untilLabel(event.time, now);
  return (
    <tr className={event.time < now ? 'is-past' : undefined}>
      <td className="ecal-time">{clock(event.time)}{until && <span className="ecal-until">{until}</span>}</td>
      <td className="ecal-ccy">{event.currency}</td>
      <td><span className={`ecal-dot is-${event.impact}`} aria-hidden />{impactLabel(event.impact)}</td>
      <td className="ecal-title">{event.title}</td>
      <td className="ecal-num">{event.forecast ?? ''}</td>
      <td className="ecal-num">{event.previous ?? ''}</td>
    </tr>
  );
}

interface DayTableProps {
  day: CalendarDay;
  now: number;
}

function DayTable({ day, now }: DayTableProps) {
  return (
    <table className="grid ecal-day">
      <caption>{day.label}</caption>
      <thead><tr><th scope="col">Time</th><th scope="col">Currency</th><th scope="col">Impact</th><th scope="col">Event</th><th scope="col" className="ecal-num">Forecast</th><th scope="col" className="ecal-num">Previous</th></tr></thead>
      <tbody>{day.events.map((event) => <EventRow key={`${event.time}-${event.currency}-${event.title}`} event={event} now={now} />)}</tbody>
    </table>
  );
}

export function EconomicCalendarDialog() {
  const state = useStore(economicCalendar, (current) => current);
  const now = useNow();
  useEffect(() => { void loadCalendar(); }, []);
  const days = calendarDays(shownEvents(state.events, state.filter, now), now);
  const isFirstLoad = state.isLoading && !state.fetchedAt;
  return (
    <Dialog title="Economic Calendar" width={760}>
      <FilterBar filter={state.filter} />
      {state.error && <p role="alert" className="is-loss">The calendar could not be loaded: {state.error}</p>}
      <div className="scroll ecal-list" aria-busy={state.isLoading}>
        {isFirstLoad && <p className="is-muted" role="status">Loading this week's calendar...</p>}
        {!isFirstLoad && !days.length && <p className="is-muted">No releases match these filters{state.filter.range === 'upcoming' ? ' for the rest of this week' : ''}.</p>}
        {days.map((day) => <DayTable key={day.key} day={day} now={now} />)}
      </div>
      <div className="dialog-actions ecal-foot">
        <span className="is-muted">Times in your time zone. From ForexFactory{state.fetchedAt ? `, updated ${clock(state.fetchedAt)}` : ''}.</span>
        <button type="button" disabled={state.isLoading} onClick={() => void loadCalendar(true)}>{state.isLoading ? 'Refreshing...' : 'Refresh'}</button>
      </div>
    </Dialog>
  );
}
