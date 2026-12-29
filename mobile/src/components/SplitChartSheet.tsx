import { useState } from 'react';
import { feedSymbol } from '../../../shared/feeds';
import type { Timeframe } from '../../../shared/protocol';
import { useStore } from '../../../src/lib/store';
import { feedTimeframes, timeframeLabel } from '../chart-options';
import { prefs, type Prefs } from '../prefs';
import { splitChartAt, splitSources, withSplitChart, type SplitChart } from '../split-charts';
import { Segmented } from './Controls';
import { Icon } from './Icon';
import { MarketSearch } from './MarketSearch';
import { Sheet } from './Sheet';

interface SplitChartSheetProps {
  readonly index: number;
  readonly symbol: string;
  readonly onClose: () => void;
}

const selectPrefs = (state: Prefs) => state;

// What one of the charts beside the main one shows.
export function SplitChartSheet({ index, symbol, onClose }: SplitChartSheetProps) {
  const [query, setQuery] = useState('');
  const { splitCharts, timeframe: mainTimeframe } = useStore(prefs, selectPrefs);
  const slot = splitChartAt(splitCharts, index);
  const change = (patch: Partial<SplitChart>) => prefs.set({ splitCharts: withSplitChart(splitCharts, index, patch) });
  const frames: readonly (Timeframe | null)[] = [null, ...feedTimeframes.map((period) => period.key)];

  return (
    <Sheet title={`Chart ${index + 2}: ${feedSymbol(symbol)}`} isTall action={<button className="text-button tap" onClick={onClose}>Done</button>} onClose={onClose}>
      <section className="sheet-section">
        <h3>Timeframe</h3>
        <div className="frame-grid">
          {frames.map((frame) => (
            <button key={frame ?? 'main'} className={slot.timeframe === frame ? 'frame-tile tap is-sel' : 'frame-tile tap'} aria-pressed={slot.timeframe === frame} aria-label={frame ? undefined : `The main chart's, ${timeframeLabel(mainTimeframe)}`} onClick={() => change({ timeframe: frame })}>
              <span className={frame ? 'num' : 'frame-word'}>{frame ? timeframeLabel(frame) : 'Same'}</span>
            </button>
          ))}
        </div>
      </section>
      <section className="sheet-section">
        <h3>Market</h3>
        <Segmented label="Market" value={slot.source} options={splitSources} onChange={(source) => change({ source, ...(source === 'picked' ? { symbol: slot.symbol ?? symbol } : {}) })} />
      </section>
      {slot.source === 'picked' && (
        <section className="sheet-section">
          <label className="search-field">
            <Icon name="search" />
            <input type="search" inputMode="search" placeholder="Search markets" value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
          <MarketSearch query={query} picked={[symbol]} onOpen={(name) => change({ symbol: name })} />
        </section>
      )}
    </Sheet>
  );
}
