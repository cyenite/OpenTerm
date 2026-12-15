import { indicatorCatalogue, type MeridianChart, type MeridianIndicator } from '@meridian/charts';
import { useEffect, useState } from 'react';
import { indicatorFavorites, toggleFavoriteIndicator } from '../../../src/lib/indicator-favorites';
import type { PineScript } from '../../../src/lib/pine/pine-record';
import { pineStudyType } from '../../../src/lib/pine/pine-script';
import { useStore } from '../../../src/lib/store';
import { canSearchCommunity, community, isCommunityType } from '../community';
import { CommunitySearch, SavedScripts } from './CommunityScripts';
import { FavoriteStar } from './FavoriteStar';
import { Icon } from './Icon';
import { Sheet } from './Sheet';

interface IndicatorSheetProps {
  readonly chart: MeridianChart;
  readonly onClose: () => void;
}

interface IndicatorChoice {
  readonly type: string;
  readonly title: string;
  readonly caption?: string;
  readonly isOverlay: boolean;
}

interface IndicatorRowProps {
  readonly chart: MeridianChart;
  readonly choice: IndicatorChoice;
  readonly isFavorite: boolean;
}

// TradingView's search wants a couple of letters before it finds anything useful.
const MIN_COMMUNITY_QUERY = 2;

// Shown first while nothing is searched for: the studies most charts start with.
const popularTypes = ['ema', 'sma', 'bollinger-bands', 'vwap', 'rsi', 'macd', 'stochastic', 'atr', 'supertrend'];
// Community scripts register as studies too; they are listed apart, from the phone's own store.
const catalogue = indicatorCatalogue().filter((study) => !isCommunityType(study.type)).sort((left, right) => left.title.localeCompare(right.title));

// "EMA 21": the short name and the numbers it was set up with, so two of a kind can be told apart.
// A community script's inputs run long, so it shows its name only.
function labelOf(indicator: MeridianIndicator, scripts: readonly PineScript[]): string {
  if (isCommunityType(indicator.type)) return scriptOf(indicator, scripts)?.shortName || indicator.title;
  const name = catalogue.find((study) => study.type === indicator.type)?.shortTitle ?? indicator.title;
  return [name, ...Object.values(indicator.inputs).filter((value) => typeof value === 'number')].join(' ');
}

// A community script says who published it, or what of it the chart cannot draw yet.
function captionOf(indicator: MeridianIndicator, scripts: readonly PineScript[], notes: Readonly<Record<string, string>>): string {
  const origin = scriptOf(indicator, scripts)?.origin;
  if (!origin) return indicator.title;
  return notes[indicator.type] ?? (origin.kind === 'tradingview' && origin.author ? `Community, by ${origin.author}` : 'Community');
}

function scriptOf(indicator: MeridianIndicator, scripts: readonly PineScript[]): PineScript | undefined {
  return scripts.find((script) => pineStudyType(script.id) === indicator.type);
}

const builtInChoice = (study: (typeof catalogue)[number]): IndicatorChoice => ({ type: study.type, title: study.title, isOverlay: study.overlay });

// Favourites are study types shared with the desktop; a community script not on this phone is skipped.
function favoriteChoice(type: string, scripts: readonly PineScript[]): IndicatorChoice | undefined {
  const study = catalogue.find((candidate) => candidate.type === type);
  if (study) return builtInChoice(study);
  const script = scripts.find((candidate) => pineStudyType(candidate.id) === type);
  if (!script) return undefined;
  const author = script.origin.kind === 'tradingview' ? script.origin.author : script.author;
  return { type, title: script.name, caption: author ? `Community, by ${author}` : 'Community', isOverlay: script.overlay };
}

function IndicatorRow({ chart, choice, isFavorite }: IndicatorRowProps) {
  return (
    <li className="list-row indicator-row">
      <button className="indicator-pick tap" onClick={() => chart.addIndicator(choice.type)}>
        <span className="grow">{choice.title}{choice.caption && <small>{choice.caption}</small>}</span>
        <span className="tag">{choice.isOverlay ? 'On price' : 'Own pane'}</span>
        <Icon name="plus" />
      </button>
      <FavoriteStar isOn={isFavorite} onLabel={`Remove ${choice.title} from favorites`} offLabel={`Add ${choice.title} to favorites`} onToggle={() => toggleFavoriteIndicator(choice.type)} />
    </li>
  );
}

export function IndicatorSheet({ chart, onClose }: IndicatorSheetProps) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState<MeridianIndicator[]>(() => chart.indicators());
  const { scripts, notes, error } = useStore(community, (state) => state);
  const favorites = useStore(indicatorFavorites, (state) => state.types);

  useEffect(() => chart.onIndicatorsChange(() => setActive(chart.indicators())), [chart]);

  const needle = query.trim().toLowerCase();
  const found = needle
    ? catalogue.filter((study) => study.title.toLowerCase().includes(needle) || study.shortTitle?.toLowerCase().includes(needle))
    : popularTypes.filter((type) => !favorites.includes(type)).map((type) => catalogue.find((study) => study.type === type)).filter((study) => !!study);
  const saved = needle ? scripts.filter((script) => script.name.toLowerCase().includes(needle) || script.shortName.toLowerCase().includes(needle)) : scripts;
  const isCommunitySearched = canSearchCommunity && needle.length >= MIN_COMMUNITY_QUERY;
  const favoriteChoices = needle ? [] : favorites.map((type) => favoriteChoice(type, scripts)).filter((choice) => !!choice);

  return (
    <Sheet title="Indicators" isTall onClose={onClose}>
      {!!active.length && (
        <section className="sheet-section">
          <h3>On this chart</h3>
          <ul className="list">
            {active.map((indicator) => (
              <li key={indicator.id} className="list-row">
                <span className="grow">{labelOf(indicator, scripts)}<small>{captionOf(indicator, scripts, notes)}</small></span>
                <button className="icon-button tap" aria-label={`Settings for ${labelOf(indicator, scripts)}`} onClick={() => { onClose(); chart.openIndicatorSettings(indicator.id); }}><Icon name="sliders" /></button>
                <button className="icon-button tap" aria-label={`Remove ${labelOf(indicator, scripts)}`} onClick={() => chart.removeIndicator(indicator.id)}><Icon name="trash" /></button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <label className="search-field">
        <Icon name="search" />
        <input type="search" placeholder={canSearchCommunity ? 'Search built-in and community' : `Search ${catalogue.length} indicators`} value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      {!!error && <p className="notice">{error}</p>}
      {!!favoriteChoices.length && (
        <section className="sheet-section">
          <h3>Favorites</h3>
          <ul className="list">
            {favoriteChoices.map((choice) => <IndicatorRow key={choice.type} chart={chart} choice={choice} isFavorite />)}
          </ul>
        </section>
      )}
      {(!!found.length || !isCommunitySearched) && (
        <section className="sheet-section">
          <h3>{needle ? 'Built-in' : 'Popular'}</h3>
          {!needle && !favoriteChoices.length && <p className="sheet-hint fav-hint">Star an indicator to keep it at the top.</p>}
          <ul className="list">
            {found.map((study) => <IndicatorRow key={study.type} chart={chart} choice={builtInChoice(study)} isFavorite={favorites.includes(study.type)} />)}
            {!found.length && <li className="empty"><p>No indicator matches "{query}".</p></li>}
          </ul>
        </section>
      )}
      <SavedScripts chart={chart} title={needle ? 'Saved community scripts' : 'Your community scripts'} scripts={saved} />
      {isCommunitySearched && <CommunitySearch key={needle} chart={chart} query={query.trim()} />}
      {!canSearchCommunity && <p className="community-status">Community indicators from TradingView need the OpenTerm Feed, which this build has no address for.</p>}
    </Sheet>
  );
}
