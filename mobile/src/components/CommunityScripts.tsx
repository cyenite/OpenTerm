import type { MeridianChart } from '@meridian/charts';
import { useEffect, useState } from 'react';
import { scriptAccesses, type TradingViewScriptMatch } from '../../../shared/tradingview-scripts';
import { indicatorFavorites, removeFavoriteIndicators, toggleFavoriteIndicator } from '../../../src/lib/indicator-favorites';
import type { PineScript } from '../../../src/lib/pine/pine-record';
import { pineStudyType } from '../../../src/lib/pine/pine-script';
import { useStore } from '../../../src/lib/store';
import { removeCommunityScript, saveCommunityScript, searchCommunity } from '../community';
import { FavoriteStar } from './FavoriteStar';
import { Icon } from './Icon';

interface SavedScriptsProps {
  readonly chart: MeridianChart;
  readonly title: string;
  readonly scripts: readonly PineScript[];
}

interface SavedScriptRowProps {
  readonly chart: MeridianChart;
  readonly script: PineScript;
}

interface CommunitySearchProps {
  readonly chart: MeridianChart;
  readonly query: string;
}

interface CommunityResultRowProps {
  readonly chart: MeridianChart;
  readonly match: TradingViewScriptMatch;
}

interface SearchPage {
  readonly offset: number;
  readonly attempt: number;
}

interface SearchState {
  readonly error: string;
  readonly isLoading: boolean;
  readonly nextOffset: number | null;
  readonly scripts: readonly TradingViewScriptMatch[];
}

const DEBOUNCE_MS = 400;

const compact = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });

const placeOf = (isOverlay: boolean) => (isOverlay ? 'On price' : 'Own pane');

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

const searching: SearchState = { error: '', isLoading: true, nextOffset: null, scripts: [] };

// Community scripts already on this phone: added again without TradingView, or forgotten.
export function SavedScripts({ chart, title, scripts }: SavedScriptsProps) {
  if (!scripts.length) return null;
  return (
    <section className="sheet-section">
      <h3>{title}</h3>
      <ul className="list">
        {scripts.map((script) => <SavedScriptRow key={script.id} chart={chart} script={script} />)}
      </ul>
    </section>
  );
}

function SavedScriptRow({ chart, script }: SavedScriptRowProps) {
  const type = pineStudyType(script.id);
  const author = script.origin.kind === 'tradingview' ? script.origin.author : script.author;
  const isFavorite = useStore(indicatorFavorites, (state) => state.types.includes(type));

  const remove = () => {
    for (const indicator of chart.indicators()) if (indicator.type === type) chart.removeIndicator(indicator.id);
    removeFavoriteIndicators([type]);
    void removeCommunityScript(script.id);
  };

  return (
    <li className="list-row">
      <span className="grow">{script.name}{author && <small>by {author}</small>}</span>
      <span className="tag">{placeOf(script.overlay)}</span>
      <button className="icon-button tap" aria-label={`Add ${script.name}`} onClick={() => chart.addIndicator(type)}><Icon name="plus" /></button>
      <button className="icon-button tap" aria-label={`Remove ${script.name} from this phone`} onClick={remove}><Icon name="trash" /></button>
      <FavoriteStar isOn={isFavorite} onLabel={`Remove ${script.name} from favorites`} offLabel={`Add ${script.name} to favorites`} onToggle={() => toggleFavoriteIndicator(type)} />
    </li>
  );
}

// TradingView's open-source indicators matching the query, searched once typing pauses. The sheet
// mounts one per query, so a new query starts from nothing.
export function CommunitySearch({ chart, query }: CommunitySearchProps) {
  const [page, setPage] = useState<SearchPage>({ offset: 0, attempt: 0 });
  const [found, setFound] = useState<SearchState>(searching);
  const isSettled = !found.isLoading && !found.error;

  useEffect(() => {
    let isStale = false;
    const timer = setTimeout(() => {
      setFound((current) => ({ ...current, error: '', isLoading: true }));
      searchCommunity(query, page.offset)
        .then((result) => !isStale && setFound((current) => ({ error: '', isLoading: false, nextOffset: result.nextOffset, scripts: page.offset ? [...current.scripts, ...result.scripts.filter((match) => !current.scripts.some((shown) => shown.scriptId === match.scriptId))] : result.scripts })))
        .catch((error: unknown) => !isStale && setFound((current) => ({ ...current, isLoading: false, error: messageOf(error) })));
    }, page.offset || page.attempt ? 0 : DEBOUNCE_MS);
    return () => {
      isStale = true;
      clearTimeout(timer);
    };
  }, [query, page]);

  return (
    <section className="sheet-section">
      <h3>Community from TradingView</h3>
      <ul className="list">
        {found.scripts.map((match) => <CommunityResultRow key={match.scriptId} chart={chart} match={match} />)}
      </ul>
      {found.isLoading && <p className="community-status">Searching TradingView...</p>}
      {!!found.error && (
        <p className="community-status">
          {found.error}
          <button className="link tap" onClick={() => setPage((current) => ({ ...current, attempt: current.attempt + 1 }))}>Try again</button>
        </p>
      )}
      {isSettled && !found.scripts.length && <p className="community-status">No community indicator matches "{query}".</p>}
      {isSettled && found.nextOffset !== null && (
        <button className="community-more tap" onClick={() => setPage((current) => ({ ...current, offset: found.nextOffset ?? current.offset }))}>Show more</button>
      )}
    </section>
  );
}

function CommunityResultRow({ chart, match }: CommunityResultRowProps) {
  const [error, setError] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const isOpen = match.access === 'open';
  const access = scriptAccesses.find((candidate) => candidate.key === match.access)!;
  const byline = [match.author && `by ${match.author}`, `${compact.format(match.likes)} boosts`].filter(Boolean).join(' · ');

  const add = async () => {
    setError('');
    setIsAdding(true);
    try {
      const script = await saveCommunityScript(match);
      chart.addIndicator(pineStudyType(script.id));
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setIsAdding(false);
    }
  };

  return (
    <li>
      <button className="list-row tap community-row" disabled={!isOpen || isAdding} aria-busy={isAdding} onClick={() => void add()}>
        <span className="grow">
          {match.name}
          <small>{byline}</small>
          {!!error && <small className="community-error">{error}</small>}
        </span>
        <span className="tag">{isOpen ? placeOf(match.isOverlay) : access.label}</span>
        {isOpen && (isAdding ? <span className="community-spinner" aria-label="Adding" /> : <Icon name="plus" />)}
      </button>
    </li>
  );
}
