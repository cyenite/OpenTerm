import './node/buffer';
import { OpenTermFeed } from '../../shared/openterm-feed';
import type { AgentApi } from '../../shared/agent';
import type { AutomationApi } from '../../shared/automation';
import type { JournalingApi } from '../../shared/journaling';
import type { UpdateApi } from '../../shared/updates';
import type { TerminalApi, TerminalEvent, TerminalEvents, TerminalMethod, TerminalMethods } from '../../shared/protocol';
import { WebSync } from './sync';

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

// The web version is analysis only: charts come from the OpenTerm Feed, and there are no trading
// accounts. Anything else the interface asks for belongs to the desktop app.
async function request<M extends TerminalMethod>(method: M, params: TerminalMethods[M][0]): Promise<TerminalMethods[M][1]> {
  const answer = async (): Promise<unknown> => {
    if (method === 'feeds.symbols') return feed.symbols();
    if (method === 'feeds.bars') return feed.bars(params as TerminalMethods['feeds.bars'][0]);
    if (method === 'feeds.subscribe') return feed.subscribe(params as TerminalMethods['feeds.subscribe'][0]);
    if (method === 'feeds.unsubscribe') return feed.unsubscribe(params as TerminalMethods['feeds.unsubscribe'][0]);
    if (method === 'feeds.watchQuotes') return feed.watchQuotes(params as TerminalMethods['feeds.watchQuotes'][0]);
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
  platform: 'web',
};

const unavailable = (what: string) => ({
  request: async () => { throw new DesktopOnlyError(what); },
  on: () => () => undefined,
});

window.terminal = terminal;
window.automation = unavailable('Automation') as AutomationApi;
window.journaling = unavailable('Journaling') as JournalingApi;
window.updates = unavailable('Updates') as UpdateApi;
window.sync = new WebSync(env.VITE_OPENTERM_ACCOUNT_URL || undefined, env.VITE_OPENTERM_VERSION);
window.agent = { ...unavailable('The AI agent'), serve: () => undefined } as AgentApi;
