import './node/buffer';
import { HyperliquidFeed } from '../../electron/hyperliquid-feed';
import { HyperliquidInfo } from '../../electron/hyperliquid-rest';
import { HYPERLIQUID_STREAM, HyperliquidStream } from '../../electron/hyperliquid-stream';
import { feedOf, type FeedSymbol } from '../../shared/feeds';
import { OpenTermFeed } from '../../shared/openterm-feed';
import type { AgentApi } from '../../shared/agent';
import type { AutomationApi, AutomationMethod, AutomationMethods } from '../../shared/automation';
import type { JournalingApi } from '../../shared/journaling';
import type { UpdateApi } from '../../shared/updates';
import type { TerminalApi, TerminalEvent, TerminalEvents, TerminalMethod, TerminalMethods } from '../../shared/protocol';
import { FeedCalendar } from './calendar';
import { openBrowserSocket } from './socket';
import { WebSync } from './sync';
import { TradingViewRelayClient } from './tradingview';

export class DesktopOnlyError extends Error {
  constructor(what: string) { super(`${what} is in the OpenTerm desktop app.`); }
}

type Listener = (data: never) => void;

const listeners = new Map<string, Set<Listener>>();

function listen(event: string, listener: Listener): () => void {
  const set = listeners.get(event) ?? new Set<Listener>();
  set.add(listener);
  listeners.set(event, set);
  return () => { set.delete(listener); };
}

function publish<E extends TerminalEvent>(event: E, data: TerminalEvents[E]): void {
  for (const listener of listeners.get(event) ?? []) (listener as (data: TerminalEvents[E]) => void)(data);
}

const env = import.meta.env;
const feed = new OpenTermFeed({ url: env.VITE_OPENTERM_FEED_URL || undefined, filesUrl: env.VITE_OPENTERM_FEED_FILES_URL || undefined });
feed.on('event', (event, data) => publish(event, data));
feed.on('journal', (message) => console.info(`OpenTerm Feed: ${message}`));

// fetch is passed bound: browsers refuse it called as another object's method.
const hyperliquid = new HyperliquidFeed(
  new HyperliquidInfo(undefined, (url, init) => fetch(url, init)),
  new HyperliquidStream(HYPERLIQUID_STREAM, openBrowserSocket),
);
hyperliquid.on('event', (event: TerminalEvent, data: TerminalEvents[TerminalEvent]) => publish(event, data));
hyperliquid.on('journal', (message: string) => console.info(`Hyperliquid: ${message}`));

const tradingView = new TradingViewRelayClient(env.VITE_OPENTERM_FEED_URL || undefined, (url, init) => fetch(url, init));

const feedFor = (symbol: string) => feedOf(symbol) === 'hyperliquid' ? hyperliquid : feed;

// One feed failing leaves the other's markets listed, as on the desktop.
async function feedSymbols(): Promise<FeedSymbol[]> {
  const results = await Promise.allSettled([hyperliquid.symbols(), feed.symbols()]);
  const failures = results.flatMap((result) => result.status === 'rejected' ? [result.reason as Error] : []);
  if (failures.length === results.length) throw failures[0];
  for (const failure of failures) console.info(`Data feeds: ${failure.message}`);
  return results.flatMap((result) => result.status === 'fulfilled' ? result.value : []);
}

// The web version is analysis only: charts come from the OpenTerm Feed and Hyperliquid, TradingView's
// open-source scripts through the feed's relay, and there are no trading accounts. Anything else the
// interface asks for belongs to the desktop app.
async function request<M extends TerminalMethod>(method: M, params: TerminalMethods[M][0]): Promise<TerminalMethods[M][1]> {
  const answer = async (): Promise<unknown> => {
    if (method === 'feeds.symbols') return feedSymbols();
    if (method === 'feeds.bars') return feedFor((params as TerminalMethods['feeds.bars'][0]).symbol).bars(params as TerminalMethods['feeds.bars'][0]);
    if (method === 'feeds.subscribe') return feedFor((params as TerminalMethods['feeds.subscribe'][0]).symbol).subscribe(params as TerminalMethods['feeds.subscribe'][0]);
    if (method === 'feeds.unsubscribe') return feedFor((params as TerminalMethods['feeds.unsubscribe'][0]).symbol).unsubscribe(params as TerminalMethods['feeds.unsubscribe'][0]);
    if (method === 'feeds.watchQuotes') {
      const watch = params as TerminalMethods['feeds.watchQuotes'][0];
      await Promise.all([hyperliquid.watchQuotes(watch), feed.watchQuotes(watch)]);
      return true;
    }
    if (method === 'tradingview.scriptList') {
      const list = params as TerminalMethods['tradingview.scriptList'][0];
      return tradingView.scriptList(list.feed, list.page);
    }
    if (method === 'tradingview.scriptSource') {
      const { scriptId, version } = params as TerminalMethods['tradingview.scriptSource'][0];
      return tradingView.scriptSource(scriptId, version);
    }
    if (method === 'tradingview.script') return tradingView.script((params as TerminalMethods['tradingview.script'][0]).url);
    if (method === 'accounts.list') return [];
    if (method === 'accounts.signIn') return null;
    throw new DesktopOnlyError(`"${method}"`);
  };
  return answer() as Promise<TerminalMethods[M][1]>;
}

const terminal: TerminalApi = {
  request,
  on: (event, listener) => listen(event, listener as Listener),
  link: async () => ({ url: '', state: 'idle' }),
  settings: async () => ({ webEndpoint: '' }),
  saveSettings: async () => { throw new DesktopOnlyError('Broker connections'); },
  zoom: async () => { throw new DesktopOnlyError('Interface zoom'); },
  windowAction: async () => undefined,
  notify: async (title, body) => {
    if (!('Notification' in window)) throw new Error('This browser has no notifications.');
    if (Notification.permission !== 'granted') throw new Error('Notifications are blocked for this site. Allow them in the browser.');
    const notice = new Notification(title, { body, requireInteraction: true });
    notice.onclick = () => { window.focus(); notice.close(); };
  },
  platform: 'web',
};

const unavailable = (what: string) => ({
  request: async () => { throw new DesktopOnlyError(what); },
  on: () => () => undefined,
});

window.terminal = terminal;
const calendar = new FeedCalendar(env.VITE_OPENTERM_FEED_URL || undefined);

// The economic calendar is the one automation the web has: no broker, so no guards or copier.
const automation: AutomationApi = {
  request: async <M extends AutomationMethod>(method: M) => {
    if (method === 'news.week') return calendar.week() as Promise<AutomationMethods[M][1]>;
    if (method === 'news.refresh') return calendar.refresh() as Promise<AutomationMethods[M][1]>;
    if (method === 'news.view') return calendar.view() as AutomationMethods[M][1];
    throw new DesktopOnlyError('Automation');
  },
  on: () => () => undefined,
};

window.automation = automation;
window.journaling = unavailable('Journaling') as JournalingApi;
window.updates = unavailable('Updates') as UpdateApi;
window.sync = new WebSync({ accountUrl: env.VITE_OPENTERM_ACCOUNT_URL || undefined, appVersion: env.VITE_OPENTERM_VERSION });
window.agent = { ...unavailable('The AI agent'), serve: () => undefined } as AgentApi;
