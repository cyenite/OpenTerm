import type { Bar } from '@meridian/charts';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { feedSymbol } from '../../../shared/feeds';
import { useStore } from '../../../src/lib/store';
import { barTimeLabel } from '../chart-clock';
import { prefs, type Prefs } from '../prefs';
import { formatPercent, formatPrice, formatSigned, useMarketPrice } from '../use-market';
import { Icon } from './Icon';

export interface Crosshair {
  readonly time: number;
  readonly bar: Bar;
}

interface TopBarProps {
  readonly symbol: string;
  readonly description: string;
  // The open workspace's colour.
  readonly mark?: string;
  readonly crosshair: Crosshair | null;
  readonly onMarkets: () => void;
  readonly onSwipe: (step: 1 | -1) => void;
}

interface Swipe {
  readonly id: number;
  readonly startX: number;
  readonly startY: number;
  readonly dx: number;
}

const SWIPE_PX = 56;
const FLASH_MS = 400;

const selectPrefs = (state: Prefs) => state;

// The chart's own top bar, on the chart's background so the two read as one surface. A swipe
// across it steps through the watchlist; a tap on the symbol opens the markets sheet.
export function TopBar({ symbol, description, mark, crosshair, onMarkets, onSwipe }: TopBarProps) {
  const [swipe, setSwipe] = useState<Swipe | null>(null);
  const [arrival, setArrival] = useState<'next' | 'back' | null>(null);
  const hasSwiped = useRef(false);

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    hasSwiped.current = false;
    setSwipe({ id: event.pointerId, startX: event.clientX, startY: event.clientY, dx: 0 });
  };

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    if (!swipe || event.pointerId !== swipe.id) return;
    const dx = event.clientX - swipe.startX;
    if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(event.clientY - swipe.startY)) return;
    if (!swipe.dx) event.currentTarget.setPointerCapture(event.pointerId);
    setSwipe({ ...swipe, dx });
  };

  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    if (!swipe || event.pointerId !== swipe.id) return;
    setSwipe(null);
    if (!swipe.dx) return;
    hasSwiped.current = true;
    if (Math.abs(swipe.dx) < SWIPE_PX) return;
    const step = swipe.dx < 0 ? 1 : -1;
    setArrival(step === 1 ? 'next' : 'back');
    onSwipe(step);
  };

  const onSymbolClick = () => {
    if (!hasSwiped.current) onMarkets();
  };

  return (
    <header className={swipe?.dx ? 'top-bar is-swiping' : 'top-bar'} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
      <div key={symbol} className="top-bar-slide" data-arrival={arrival ?? undefined} onAnimationEnd={() => setArrival(null)} style={swipe?.dx ? { transform: `translateX(${swipe.dx * 0.45}px)`, opacity: 1 - Math.min(0.6, Math.abs(swipe.dx) / 240) } : undefined}>
        <button className="top-symbol tap" onClick={onSymbolClick} aria-label={`${feedSymbol(symbol)}${description ? `, ${description}` : ''}. Open markets`}>
          <b>{feedSymbol(symbol)}<Icon name="chevd" size={13} /></b>
          <small>{mark && <i className="workspace-dot" style={{ background: mark }} aria-hidden="true" />}{description || ' '}</small>
        </button>
        {crosshair ? <CrosshairReadout symbol={symbol} crosshair={crosshair} /> : <LiveQuote symbol={symbol} />}
      </div>
    </header>
  );
}

interface LiveQuoteProps {
  readonly symbol: string;
}

function LiveQuote({ symbol }: LiveQuoteProps) {
  const { price, change, digits, percent } = useMarketPrice(symbol);
  const [flash, setFlash] = useState<'is-up' | 'is-down' | null>(null);
  const last = useRef(price);
  const tone = Number.isFinite(change) ? change < 0 ? 'is-down' : 'is-up' : '';

  useEffect(() => {
    const previous = last.current;
    last.current = price;
    if (!Number.isFinite(previous) || !Number.isFinite(price) || previous === price) return;
    // Held and removed rather than faded: a colour animation costs a style pass on every frame,
    // and prices change often enough to keep one running all the time.
    setFlash(price > previous ? 'is-up' : 'is-down');
    const timer = setTimeout(() => setFlash(null), FLASH_MS);
    return () => clearTimeout(timer);
  }, [price]);

  return (
    <div className="top-quote">
      <b className={flash ? `num ${flash}` : 'num'}>{formatPrice(price, digits)}</b>
      <small className={`num ${tone}`}>{formatSigned(change, digits)} {formatPercent(percent)}</small>
    </div>
  );
}

interface CrosshairReadoutProps {
  readonly symbol: string;
  readonly crosshair: Crosshair;
}

function CrosshairReadout({ symbol, crosshair }: CrosshairReadoutProps) {
  const { digits } = useMarketPrice(symbol);
  const { chartZone, timeframe } = useStore(prefs, selectPrefs);
  const { open, high, low, close } = crosshair.bar;
  const tone = close < open ? 'is-down' : 'is-up';
  return (
    <div className="top-quote is-readout">
      <b className={`num ${tone}`}>{formatPrice(close, digits)}</b>
      <small className="num">{barTimeLabel(crosshair.time, chartZone, timeframe)} · H {formatPrice(high, digits)} L {formatPrice(low, digits)}</small>
    </div>
  );
}
