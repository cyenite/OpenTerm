import { useEffect, useRef, useState } from 'react';
import { alertConditions, type AlertCondition, type PriceAlert } from '../../../shared/feed-alerts';
import { useStore } from '../../../src/lib/store';
import { addPriceAlert, changePriceAlert } from '../alerts';
import { linkAlert, unlinkAlert } from '../drawing-alerts';
import type { DrawingPrice } from '../drawing-alerts-model';
import { feed } from '../feed';
import { formatPrice } from '../use-market';
import { Segmented } from './Controls';
import { Icon } from './Icon';

// Where a new alert starts. One set on a drawing of this phone follows it.
export interface AlertStart {
  readonly price: number;
  readonly drawing?: DrawingPrice & { readonly id: string };
}

interface AlertComposerProps {
  readonly symbol: string;
  readonly start?: AlertStart;
  // The alert being changed; a new one without it.
  readonly alert?: PriceAlert;
  readonly onDone?: () => void;
}

const repeats = [
  { key: 'once', label: 'Once' },
  { key: 'every', label: 'Every time' },
] as const;

const nudges = [-1, -0.5, 0.5, 1] as const;

const selectQuotes = (state: { quotes: Readonly<Record<string, { bid: number }>> }) => state.quotes;

export function AlertComposer({ symbol, start, alert, onDone }: AlertComposerProps) {
  const bid = useStore(feed.quotes, selectQuotes)[symbol]?.bid;
  const digits = feed.market(symbol)?.digits ?? 5;
  const [note, setNote] = useState(alert?.note ?? '');
  const [error, setError] = useState('');
  const [isOnce, setIsOnce] = useState(alert?.isOnce ?? true);
  const [condition, setCondition] = useState<AlertCondition>(alert?.condition ?? 'crosses');
  const [price, setPrice] = useState(() => (alert?.price ?? start?.price ?? bid)?.toFixed(digits) ?? '');

  const section = useRef<HTMLElement>(null);

  // It takes the place of the new alert's form, above the list the alert was picked from.
  useEffect(() => {
    if (alert) section.current?.scrollIntoView({ block: 'center' });
  }, [alert]);

  const nudge = (percent: number) => {
    const base = Number(price) || bid;
    if (base) setPrice((base * (1 + percent / 100)).toFixed(digits));
    setError('');
  };

  const save = () => {
    const value = Number(Number(price).toFixed(digits));
    if (!Number.isFinite(value) || value <= 0) {
      setError('Enter a price above zero.');
      return;
    }
    if (alert) {
      changePriceAlert(alert.id, { condition, isOnce, price: value, note: note.trim() });
      if (value !== alert.price) unlinkAlert(alert.id);
    } else {
      const id = addPriceAlert(symbol, condition, value, note.trim(), isOnce);
      if (start?.drawing && value === start.drawing.price) linkAlert(id, symbol, start.drawing.id, start.drawing.edge);
      setNote('');
    }
    setError('');
    onDone?.();
  };

  return (
    <section ref={section} className="alert-composer" aria-label={alert ? `Change the ${symbol} alert` : `New ${symbol} alert`}>
      <div className="composer-head">
        <span className="composer-symbol">{alert ? `Change ${symbol} alert` : symbol}</span>
        <span className="composer-bid num">{bid ? `Bid ${formatPrice(bid, digits)}` : 'Waiting for a price'}</span>
      </div>
      <Segmented label="Condition" value={condition} options={alertConditions} onChange={setCondition} />
      <label className={error ? 'price-field has-error' : 'price-field'}>
        <span>Price</span>
        <input className="num" inputMode="decimal" value={price} aria-invalid={!!error} onChange={(event) => { setPrice(event.target.value); setError(''); }} />
      </label>
      {error && <p className="field-error">{error}</p>}
      <div className="nudges">
        {nudges.map((percent) => <button key={percent} className="chip tap num" onClick={() => nudge(percent)}>{percent > 0 ? '+' : '\u2212'}{Math.abs(percent)}%</button>)}
      </div>
      <input className="note-field" aria-label="Note" placeholder="Note, shown with the alert" maxLength={140} value={note} onChange={(event) => setNote(event.target.value)} />
      <Segmented label="Repeat" value={isOnce ? 'once' : 'every'} options={repeats} onChange={(key) => setIsOnce(key === 'once')} />
      {start?.drawing && <p className="field-hint">Moves with the drawing, unless you change the price.</p>}
      {alert ? (
        <div className="list-actions">
          <button className="secondary-button tap" onClick={onDone}>Cancel</button>
          <button className="primary-button tap" onClick={save}>Save</button>
        </div>
      ) : <button className="primary-button tap" onClick={save}><Icon name="bell" />Create alert</button>}
    </section>
  );
}
