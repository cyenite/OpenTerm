import { CapacitorHttp } from '@capacitor/core';
import { defineIndicator, timeframeMs, type Bar } from '@meridian/charts';
import { fetchScriptSource, searchScripts, type TradingViewScriptMatch, type TradingViewScriptSearch } from '../../shared/tradingview-scripts';
import { restorePineScripts, type PineScript } from '../../src/lib/pine/pine-record';
import { inspectPine, setPineBarSource } from '../../src/lib/pine/pine-runtime';
import { chartTimeframeOf, pineSourceProblem, pineStudyPrefix, pineStudyType, readPineHeader } from '../../src/lib/pine/pine-script';
import { deleteScripts, loadScriptRecords, loadSource, saveScript, saveSource } from '../../src/lib/pine/pine-storage';
import { pineStudyDefinition, type PineStudyHost } from '../../src/lib/pine/pine-study';
import { Store } from '../../src/lib/store';
import { TradingViewRelayClient } from '../../src/web/tradingview';
import { feedUrl } from './config';
import { feed } from './feed';
import { isNativeApp } from './native';

// Community indicators from TradingView, kept on the phone and run with the desktop's Pine engine.
// Records and sources live in IndexedDB (the desktop's pine-storage), so a script added once is
// there after a restart without TradingView. Charts wait for `communityReady` before restoring
// their studies, or a saved script's study would be dropped as unknown.

export interface CommunityState {
  readonly scripts: readonly PineScript[];
  // Per study type: what the script draws that the chart does not yet.
  readonly notes: Readonly<Record<string, string>>;
  // Why saved scripts could not be read or changed, for the indicator sheet to show.
  readonly error: string;
}

// TradingView refuses cross-site requests: the native app asks it through native HTTP, a phone's
// browser through the OpenTerm Feed's relay.
export const canSearchCommunity = isNativeApp || !!feedUrl;

export const community = new Store<CommunityState>({ scripts: [], notes: {}, error: '' });

export const isCommunityType = (type: string) => type.startsWith(pineStudyPrefix);

// Bars fetched for request.security(): at most this many per request.
const SECURITY_BARS = 5000;

const TIMEOUT_MS = 20_000;

const sources = new Map<string, Promise<string>>();

const registered = new Map<string, () => void>();

const byName = (left: PineScript, right: PineScript) => left.name.localeCompare(right.name);

const relay = new TradingViewRelayClient(feedUrl || undefined, (url, init) => fetch(url, init));

async function nativeJson(url: string): Promise<unknown> {
  // TradingView answers 403 to a request without a user agent; the WebView's own is sent.
  const request = CapacitorHttp.get({ url, headers: { Accept: 'application/json', 'User-Agent': navigator.userAgent }, responseType: 'json', connectTimeout: TIMEOUT_MS, readTimeout: TIMEOUT_MS });
  const response = await request.catch(() => {
    throw new Error('TradingView can\'t be reached. Check the connection and try again.');
  });
  if (response.status < 200 || response.status >= 300) throw new Error(`TradingView answered ${response.status}. Try again in a moment.`);
  if (typeof response.data !== 'string') return response.data;
  try {
    return JSON.parse(response.data) as unknown;
  } catch {
    throw new Error('TradingView sent a page instead of an answer. Try again in a moment.');
  }
}

const fetchSource = (scriptId: string, version: number): Promise<string> => (isNativeApp ? fetchScriptSource(nativeJson, scriptId, version) : relay.scriptSource(scriptId, version));

async function savedOrFetchedSource(id: string): Promise<string> {
  const saved = await loadSource(id);
  if (saved !== undefined) return saved;
  const origin = community.get().scripts.find((script) => script.id === id)?.origin;
  if (origin?.kind !== 'tradingview') throw new Error('The script\'s source is missing; add it again.');
  const fetched = await fetchSource(origin.scriptId, origin.version);
  await saveSource(id, fetched);
  return fetched;
}

function sourceOf(id: string): Promise<string> {
  let source = sources.get(id);
  if (!source) {
    source = savedOrFetchedSource(id);
    source.catch(() => sources.delete(id));
    sources.set(id, source);
  }
  return source;
}

const studyHost: PineStudyHost = {
  source: sourceOf,
  symbolInfo: (symbol) => {
    const market = feed.market(symbol);
    return { tickSize: market ? 10 ** -market.digits : 0, description: market?.description ?? symbol };
  },
  onUnsupported: (script, unsupported) => {
    const note = `${unsupported.join(' and ')} ${unsupported.length > 1 ? 'are' : 'is'} not drawn yet.`;
    const type = pineStudyType(script.id);
    if (community.get().notes[type] !== note) community.set((state) => ({ notes: { ...state.notes, [type]: note } }));
  },
};

function register(script: PineScript): void {
  registered.get(script.id)?.();
  registered.set(script.id, defineIndicator(pineStudyDefinition(script, studyHost)));
}

async function securityBars(symbol: string, pineTimeframe: string, limit?: number, from?: number, to?: number): Promise<Bar[]> {
  if (!feed.market(symbol)) throw new Error(`${symbol} is not on the OpenTerm Feed.`);
  const timeframe = chartTimeframeOf(pineTimeframe);
  const span = from && to ? Math.ceil((to - from) / timeframeMs(timeframe)) + 2 : 0;
  const bars = await feed.provider.getBars(symbol, timeframe, { limit: Math.min(SECURITY_BARS, Math.max(limit ?? 0, span, 500)), ...(to ? { to: to + 1 } : {}) });
  return from ? bars.filter((bar) => bar.time >= from) : bars;
}

setPineBarSource(securityBars);

// Resolves once saved scripts are registered, failed loads included: charts must not wait forever.
export const communityReady: Promise<void> = (typeof indexedDB === 'undefined' ? Promise.resolve([]) : loadScriptRecords())
  .then((records) => {
    const scripts = restorePineScripts(records).sort(byName);
    scripts.forEach(register);
    community.set({ scripts });
  })
  .catch((error: unknown) => community.set({ error: `Saved community scripts could not be loaded: ${(error as Error).message}` }));

export const searchCommunity = (query: string, offset = 0): Promise<TradingViewScriptSearch> => (isNativeApp ? searchScripts(nativeJson, query, offset) : relay.scriptSearch(query, offset));

export function savedScriptOf(scriptId: string): PineScript | undefined {
  return community.get().scripts.find((script) => script.origin.kind === 'tradingview' && script.origin.scriptId === scriptId);
}

// Fetches, checks, saves and registers a script, ready for `addIndicator`. A script saved before
// at the same version is used as it is; a newer version replaces it under the same id.
export async function saveCommunityScript(match: TradingViewScriptMatch): Promise<PineScript> {
  const existing = savedScriptOf(match.scriptId);
  if (existing?.origin.kind === 'tradingview' && existing.origin.version === match.version) return existing;
  if (match.access !== 'open') throw new Error('Its source is not public, so it runs on TradingView only.');
  const source = await fetchSource(match.scriptId, match.version);
  const problem = pineSourceProblem(source);
  if (problem) throw new Error(problem);
  const declaration = await inspectPine(source);
  const header = readPineHeader(source);
  const script: PineScript = {
    id: existing?.id ?? crypto.randomUUID(),
    name: declaration.title,
    shortName: declaration.shortTitle,
    // The copyright line names who the licence's attribution is owed to; the publisher may differ.
    author: header.author ?? (match.author || null),
    license: header.license,
    importedAt: Date.now(),
    overlay: declaration.overlay,
    origin: { kind: 'tradingview', likes: match.likes, version: match.version, url: match.url, author: match.author, scriptId: match.scriptId },
    inputs: declaration.inputs,
  };
  await saveScript(script, source);
  sources.set(script.id, Promise.resolve(source));
  register(script);
  community.set((state) => ({ scripts: [...state.scripts.filter((saved) => saved.id !== script.id), script].sort(byName) }));
  return script;
}

// A script from sync. One that comes without its source keeps the source saved here when the
// version is the same, and fetches the new one from TradingView when a chart runs it.
export async function putSyncedScript(script: PineScript, source: string | undefined): Promise<void> {
  const saved = community.get().scripts.find((candidate) => candidate.id === script.id)?.origin;
  const isSameVersion = saved?.kind === 'tradingview' && script.origin.kind === 'tradingview' && saved.scriptId === script.origin.scriptId && saved.version === script.origin.version;
  await saveScript(script, source ?? (isSameVersion ? undefined : null));
  if (source !== undefined) sources.set(script.id, Promise.resolve(source));
  else if (!isSameVersion) sources.delete(script.id);
  register(script);
  community.set((state) => ({ scripts: [...state.scripts.filter((kept) => kept.id !== script.id), script].sort(byName) }));
}

// Forgets a script. Its studies must be off every chart first: a chart keeps the definition it
// was added with.
export async function removeCommunityScript(id: string): Promise<void> {
  registered.get(id)?.();
  registered.delete(id);
  sources.delete(id);
  community.set((state) => ({
    scripts: state.scripts.filter((script) => script.id !== id),
    notes: Object.fromEntries(Object.entries(state.notes).filter(([type]) => type !== pineStudyType(id))),
  }));
  try {
    await deleteScripts([id]);
  } catch (error) {
    community.set({ error: `The script could not be removed from this phone: ${(error as Error).message}` });
  }
}
