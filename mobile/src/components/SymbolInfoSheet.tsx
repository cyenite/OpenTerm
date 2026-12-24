import { useCallback } from 'react';
import { feedSymbol } from '../../../shared/feeds';
import { useStore } from '../../../src/lib/store';
import type { NewsEvent } from '../../../shared/news';
import { calendar, currenciesOf, impactLabel } from '../calendar';
import { feed, type Quote } from '../feed';
import { marketGroups } from '../markets';
import { formatPercent, formatPrice, formatSigned, useMarketPrice } from '../use-market';
import { useNow } from '../use-now';
import { Sheet } from './Sheet';

interface SymbolInfoSheetProps {
  readonly symbol: string;
  readonly onClose: () => void;
}

const eventFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const selectEvents = (state: { events: readonly NewsEvent[] }) => state.events;
const EVENTS_SHOWN = 4;

export function SymbolInfoSheet({ symbol, onClose }: SymbolInfoSheetProps) {
  const now = useNow(60_000);
  const market = feed.market(symbol);
  const synthetic = market?.synthetic;
  const price = useMarketPrice(symbol);
  const quote = useStore(feed.quotes, useCallback((state: { quotes: Readonly<Record<string, Quote>> }) => state.quotes[symbol], [symbol]));
  const events = useStore(calendar, selectEvents);
  const digits = market?.digits ?? price.digits;
  const point = 10 ** -digits;
  const spread = quote ? Math.round((quote.ask - quote.bid) / point) : null;
  const closes = price.closes;
  const low = closes.length ? Math.min(...closes) : Number.NaN;
  const high = closes.length ? Math.max(...closes) : Number.NaN;
  const position = closes.length && high > low ? (price.price - low) / (high - low) : 0.5;
  const currencies = currenciesOf(symbol);
  const upcoming = events.filter((event) => event.time > now && currencies.includes(event.currency) && event.impact !== 'low').slice(0, EVENTS_SHOWN);
  const group = marketGroups.find((entry) => entry.key === market?.group)?.label;

  return (
    <Sheet title={feedSymbol(symbol)} isTall onClose={onClose}>
      <p className="info-description">{market?.description ?? ''}{group ? `, ${group.toLowerCase()}` : ''}</p>
      <div className="quote-board">
        <div><span>{synthetic ? 'Price' : 'Bid'}</span><b className="num">{quote ? formatPrice(quote.bid, digits) : '-'}</b></div>
        {!synthetic && <div><span>Ask</span><b className="num">{quote ? formatPrice(quote.ask, digits) : '-'}</b></div>}
        {!synthetic && <div><span>Spread</span><b className="num">{spread === null ? '-' : `${spread} pts`}</b></div>}
      </div>
      <div className="group-card info-card">
        <InfoRow label="Today" value={`${formatSigned(price.change, digits)}  ${formatPercent(price.percent)}`} tone={price.change >= 0 ? 'up' : 'down'} />
        <div className="range-row">
          <div className="range-head"><span>30-day range</span><span className="num">{formatPrice(low, digits)} to {formatPrice(high, digits)}</span></div>
          <div className="range-track" aria-hidden="true"><i style={{ left: `${Math.min(1, Math.max(0, position)) * 100}%` }} /></div>
        </div>
        <InfoRow label="Price precision" value={`${digits} decimals, 1 point = ${formatPrice(point, digits)}`} />
      </div>
      {synthetic && (
        <section className="sheet-section">
          <h3>Formula</h3>
          <p className="info-formula num">{synthetic.formula}</p>
          <p className="sheet-hint">Worked out from the OpenTerm Feed's prices. Highs and lows of past bars are close estimates.</p>
        </section>
      )}
      {currencies.length > 0 && (
        <section className="sheet-section">
          <h3>Coming up for {currencies.join(' and ')}</h3>
          {upcoming.length ? (
            <div className="group-card">
              {upcoming.map((event) => (
                <div key={`${event.time}-${event.title}`} className="info-event" data-impact={event.impact}>
                  <span className="impact-dot" data-impact={event.impact} aria-label={`${impactLabel(event.impact)} impact`} />
                  <span className="info-event-title">{event.title}</span>
                  <span className="info-event-time num">{eventFormat.format(event.time)}</span>
                </div>
              ))}
            </div>
          ) : <p className="sheet-hint">No medium or high impact events this week.</p>}
        </section>
      )}
    </Sheet>
  );
}

interface InfoRowProps {
  readonly tone?: 'up' | 'down';
  readonly label: string;
  readonly value: string;
}

function InfoRow({ tone, label, value }: InfoRowProps) {
  return (
    <div className="info-row">
      <span>{label}</span>
      <b className="num" data-tone={tone}>{value}</b>
    </div>
  );
}
