import { useMemo } from 'react';
import { feedSymbol } from '../../../shared/feeds';
import { useStore } from '../../../src/lib/store';
import type { NewsEvent } from '../../../shared/news';
import { calendar, countdown } from '../calendar';
import { formatPercent, formatPrice, useMarketPrice, useTopMoves } from '../use-market';
import { useNow } from '../use-now';
import { useMarketNames, useWatchlist } from '../watchlists';
import { workspaceMarkets } from '../workspace-view';
import { useOpenWorkspace, useWorkspaces } from '../workspaces';
import { BrandMark } from './BrandMark';
import { FeedNotice } from './FeedNotice';
import { Icon } from './Icon';
import { Page } from './Page';
import { SessionsCard } from './SessionsCard';
import { Sparkline } from './Sparkline';

interface HomePageProps {
  readonly onOpen: (name: string) => void;
  readonly onSearch: () => void;
  readonly onCalendar: () => void;
  readonly onWorkspaces: () => void;
}

const MOVES_SHOWN = 6;
const EVENTS_SHOWN = 3;
const selectEvents = (state: { events: readonly NewsEvent[] }) => state.events;

// The trading day at a glance: who is open, what is moving, what is coming and the workspaces.
export function HomePage({ onOpen, onSearch, onCalendar, onWorkspaces }: HomePageProps) {
  const now = useNow(30_000);
  const events = useStore(calendar, selectEvents).filter((event) => event.time > now && event.impact !== 'low').slice(0, EVENTS_SHOWN);
  const workspaces = useWorkspaces();
  const available = useMarketNames();
  const { names: watched } = useWatchlist();
  // Only markets the person follows: each one ranked costs a month of history from the feed.
  const followed = useMemo(() => [...new Set([...watched, ...workspaces.flatMap((workspace) => workspaceMarkets(workspace, available).flatMap((item) => item.market ?? []))])], [watched, workspaces, available]);
  const moves = useTopMoves(followed, MOVES_SHOWN);
  const openId = useOpenWorkspace()?.id;

  return (
    <Page title="Today" action={<BrandMark size={30} />}>
      <button className="search-field search-button tap" onClick={onSearch}><Icon name="search" />Search markets</button>
      <FeedNotice />
      <section className="page-section"><SessionsCard /></section>
      {!!moves.length && (
        <section className="page-section">
          <h2>Moving most</h2>
          <div className="move-strip">{moves.map((move) => <MoveCard key={move.name} name={move.name} onOpen={onOpen} />)}</div>
        </section>
      )}
      {!!workspaces.length && (
        <section className="page-section">
          <h2>Workspaces<button className="text-button tap" onClick={onWorkspaces}>See all</button></h2>
          <div className="move-strip">
            {workspaces.map((workspace) => {
              const symbols = workspaceMarkets(workspace, available).map((item) => feedSymbol(item.market ?? item.symbol));
              return (
                <button key={workspace.id} className="workspace-card tap" aria-current={workspace.id === openId || undefined} style={{ borderColor: workspace.color }} onClick={onWorkspaces}>
                  <b>{workspace.name}</b>
                  <span>{symbols.slice(0, 3).join(', ')}{symbols.length > 3 ? ` +${symbols.length - 3}` : ''}</span>
                  <small className="num">{workspace.drawingCount} drawing{workspace.drawingCount === 1 ? '' : 's'}</small>
                </button>
              );
            })}
          </div>
        </section>
      )}
      <section className="page-section">
        <h2>Coming up<button className="text-button tap" onClick={onCalendar}>Calendar</button></h2>
        <div className="group-card">
          {events.map((event) => (
            <button key={`${event.time}-${event.title}`} className="info-event tap" data-impact={event.impact} onClick={onCalendar}>
              <span className="impact-dot" />
              <span className="info-event-title">{event.currency} {event.title}</span>
              <span className="info-event-time num">in {countdown(event.time - now)}</span>
            </button>
          ))}
          {!events.length && <p className="card-hint">No medium or high impact events left this week.</p>}
        </div>
      </section>
    </Page>
  );
}

interface MoveCardProps {
  readonly name: string;
  readonly onOpen: (name: string) => void;
}

function MoveCard({ name, onOpen }: MoveCardProps) {
  const { price, change, digits, closes, percent } = useMarketPrice(name);
  const isUp = !(change < 0);
  return (
    <button className="move-card tap" onClick={() => onOpen(name)}>
      <b>{feedSymbol(name)}</b>
      <Sparkline values={closes} isUp={isUp} />
      <span className="num">{formatPrice(price, digits)}</span>
      <span className={`watch-change num ${isUp ? 'is-up' : 'is-down'}`}>{formatPercent(percent)}</span>
    </button>
  );
}
