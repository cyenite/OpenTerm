import { useEffect, useState } from 'react';
import { clampVolume, formatPrice, formatVolume, parseVolume, volumeLimits } from '../../lib/format';
import { log, session } from '../../lib/session';
import { useVenue } from '../../lib/trading-venue';
import { useStore } from '../../lib/store';

interface QuickTradePanelProps {
  bid: number | undefined;
  ask: number | undefined;
  digits: number;
  volumeMin: number;
  volumeMax: number;
  volumeStep: number;
  canTrade: boolean;
  onTrade: (side: 'buy' | 'sell', volume: number) => Promise<void>;
}

// Sell and buy at market with a volume between them, on the chart. The live One-Click panel and
// the backtest's panel are the same strip over different brokers.
export function QuickTradePanel({ bid, ask, digits, volumeMin, volumeMax, volumeStep, canTrade, onTrade }: QuickTradePanelProps) {
  const limits = volumeLimits({ volumeMin, volumeMax, volumeStep });
  const [volume, setVolume] = useState(() => clampVolume(0.1, limits));
  // What is in the box while it is being typed, so "0." stays on screen until the next digit.
  const [draft, setDraft] = useState<string | null>(null);
  const [pendingSide, setPendingSide] = useState<'buy' | 'sell' | null>(null);
  const isQuoted = bid !== undefined && ask !== undefined;

  // Another symbol, or the real limits arriving, puts the volume back on that symbol's step.
  useEffect(() => { setVolume((current) => clampVolume(current, limits)); }, [limits.min, limits.max, limits.step]);

  const commit = (text: string) => {
    const typed = parseVolume(text);
    setVolume(typed === null ? volume : clampVolume(typed, limits));
    setDraft(null);
  };

  const trade = async (side: 'buy' | 'sell') => {
    setPendingSide(side);
    try {
      await onTrade(side, volume);
    } finally {
      setPendingSide(null);
    }
  };

  const adjust = (delta: number) => { setDraft(null); setVolume(clampVolume(volume + delta, limits)); };
  // Until the broker sends the symbol's limits, the volume could be off its real step.
  const isBlocked = !canTrade || !!pendingSide || !isQuoted || !limits.isKnown || draft !== null;

  return (
    <div className="one-click" onMouseDown={(event) => event.stopPropagation()}>
      <button className="one-click-side is-sell" disabled={isBlocked} aria-busy={pendingSide === 'sell'} onClick={() => trade('sell')}>
        <span>{pendingSide === 'sell' && <span className="spinner" aria-hidden />}SELL</span>
        <strong>{formatPrice(bid, digits)}</strong>
      </button>
      <div className="one-click-volume">
        <button onClick={() => adjust(-limits.step)} disabled={volume <= limits.min} aria-label="Decrease volume">-</button>
        <input
          value={draft ?? formatVolume(volume)}
          type="text"
          inputMode="decimal"
          aria-label="Volume"
          title={limits.isKnown ? `From ${limits.min} to ${limits.max} in steps of ${limits.step}` : 'Waiting for the symbol\'s volume limits'}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={(event) => commit(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') commit(event.currentTarget.value);
            if (event.key === 'Escape') setDraft(null);
            if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
              event.preventDefault();
              adjust(event.key === 'ArrowUp' ? limits.step : -limits.step);
            }
          }}
        />
        <button onClick={() => adjust(limits.step)} disabled={volume >= limits.max} aria-label="Increase volume">+</button>
      </div>
      <button className="one-click-side is-buy" disabled={isBlocked} aria-busy={pendingSide === 'buy'} onClick={() => trade('buy')}>
        <span>{pendingSide === 'buy' && <span className="spinner" aria-hidden />}BUY</span>
        <strong>{formatPrice(ask, digits)}</strong>
      </button>
    </div>
  );
}

interface OneClickPanelProps {
  symbol: string;
  digits: number;
  // The chart takes part in the running backtest, so the panel trades its simulated account.
  isBacktesting: boolean;
}

export function OneClickPanel({ symbol, digits, isBacktesting }: OneClickPanelProps) {
  const venue = useVenue(isBacktesting);
  const tick = venue.quotes[symbol];
  const spec = useStore(session, (state) => state.symbols[symbol]);

  const trade = async (side: 'buy' | 'sell', volume: number) => {
    const result = await venue.sendOrder({ action: 'deal', symbol, type: side, volume });
    if (!result.isSuccess) {
      log(`one click ${side} ${formatVolume(volume)} ${symbol} failed: ${result.comment}`, 'Trades');
    }
  };

  return <QuickTradePanel bid={tick?.bid} ask={tick?.ask} digits={digits} volumeMin={spec?.volumeMin ?? 0.01} volumeMax={spec?.volumeMax ?? 100} volumeStep={spec?.volumeStep ?? 0.01} canTrade={venue.canTrade} onTrade={trade} />;
}
