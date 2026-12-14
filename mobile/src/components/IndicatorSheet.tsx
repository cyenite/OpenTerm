import { indicatorCatalogue, type MeridianChart, type MeridianIndicator } from '@meridian/charts';
import { useEffect, useState } from 'react';
import { Icon } from './Icon';
import { Sheet } from './Sheet';

interface IndicatorSheetProps {
  readonly chart: MeridianChart;
  readonly onClose: () => void;
}

// Shown first while nothing is searched for: the studies most charts start with.
const popularTypes = ['ema', 'sma', 'bollinger-bands', 'vwap', 'rsi', 'macd', 'stochastic', 'atr', 'supertrend'];
const catalogue = indicatorCatalogue().sort((left, right) => left.title.localeCompare(right.title));

// "EMA 21": the short name and the numbers it was set up with, so two of a kind can be told apart.
function labelOf(indicator: MeridianIndicator): string {
  const name = catalogue.find((study) => study.type === indicator.type)?.shortTitle ?? indicator.title;
  return [name, ...Object.values(indicator.inputs).filter((value) => typeof value === 'number')].join(' ');
}

export function IndicatorSheet({ chart, onClose }: IndicatorSheetProps) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState<MeridianIndicator[]>(() => chart.indicators());

  useEffect(() => chart.onIndicatorsChange(() => setActive(chart.indicators())), [chart]);

  const needle = query.trim().toLowerCase();
  const found = needle
    ? catalogue.filter((study) => study.title.toLowerCase().includes(needle) || study.shortTitle?.toLowerCase().includes(needle))
    : popularTypes.map((type) => catalogue.find((study) => study.type === type)).filter((study) => !!study);

  return (
    <Sheet title="Indicators" isTall onClose={onClose}>
      {!!active.length && (
        <section className="sheet-section">
          <h3>On this chart</h3>
          <ul className="list">
            {active.map((indicator) => (
              <li key={indicator.id} className="list-row">
                <span className="grow">{labelOf(indicator)}<small>{indicator.title}</small></span>
                <button className="icon-button tap" aria-label={`Settings for ${labelOf(indicator)}`} onClick={() => { onClose(); chart.openIndicatorSettings(indicator.id); }}><Icon name="sliders" /></button>
                <button className="icon-button tap" aria-label={`Remove ${labelOf(indicator)}`} onClick={() => chart.removeIndicator(indicator.id)}><Icon name="trash" /></button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <label className="search-field">
        <Icon name="search" />
        <input type="search" placeholder={`Search ${catalogue.length} indicators`} value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      <section className="sheet-section">
        <h3>{needle ? 'Results' : 'Popular'}</h3>
        <ul className="list">
          {found.map((study) => (
            <li key={study.type}>
              <button className="list-row tap" onClick={() => chart.addIndicator(study.type)}>
                <span className="grow">{study.title}</span>
                <span className="tag">{study.overlay ? 'On price' : 'Own pane'}</span>
                <Icon name="plus" />
              </button>
            </li>
          ))}
          {!found.length && <li className="empty"><p>No indicator matches "{query}".</p></li>}
        </ul>
      </section>
    </Sheet>
  );
}
