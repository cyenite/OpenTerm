import { useState } from 'react';
import { feedSymbol } from '../../../shared/feeds';
import { useStore } from '../../../src/lib/store';
import { compareColors, toggleCompared } from '../compare';
import { prefs, type Prefs } from '../prefs';
import { Icon } from './Icon';
import { MarketSearch } from './MarketSearch';
import { Sheet } from './Sheet';

interface CompareSheetProps {
  readonly symbol: string;
  readonly onClose: () => void;
}

const selectCompared = (state: Prefs) => state.compared;

// The markets drawn as lines over the one on the chart, and every market to add one from.
export function CompareSheet({ symbol, onClose }: CompareSheetProps) {
  const [query, setQuery] = useState('');
  const compared = useStore(prefs, selectCompared);
  const isFull = compared.length >= compareColors.length;

  const add = (name: string) => {
    toggleCompared(name);
    setQuery('');
  };

  return (
    <Sheet title="Compare" isTall action={<button className="text-button tap" onClick={onClose}>Done</button>} onClose={onClose}>
      <p className="sheet-hint">Each line starts level with {feedSymbol(symbol)} at the left of the chart, so the gap between them is the difference in percent.</p>
      {compared.length > 0 && (
        <ul className="group-card compare-list">
          {compared.map((market) => (
            <li key={market.symbol} className="list-row">
              <i className="compare-line" style={{ background: market.color }} aria-hidden="true" />
              <span className="grow">{feedSymbol(market.symbol)}{market.symbol === symbol && <small>On the chart itself now</small>}</span>
              <button className="icon-button tap" aria-label={`Stop comparing ${feedSymbol(market.symbol)}`} onClick={() => toggleCompared(market.symbol)}><Icon name="close" size={17} /></button>
            </li>
          ))}
        </ul>
      )}
      <section className="sheet-section">
        <h3>{isFull ? 'All four lines are used' : 'Add a market'}</h3>
        {isFull ? <p className="sheet-hint">Remove one to compare another.</p> : (
          <>
            <label className="search-field">
              <Icon name="search" />
              <input type="search" inputMode="search" placeholder="Search markets" value={query} onChange={(event) => setQuery(event.target.value)} />
            </label>
            <MarketSearch query={query} picked={[symbol, ...compared.map((market) => market.symbol)]} onOpen={add} />
          </>
        )}
      </section>
    </Sheet>
  );
}
