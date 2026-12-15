// TradingView's public community scripts: the name search its own chart's Indicators dialog runs
// (read from its web build on 2026-12-15) and the Pine service that sends an open-source script's
// source. Neither needs a signed-in session. The desktop fetches them from Electron's main process,
// the phone app through Capacitor's native HTTP: TradingView refuses cross-site requests from a page.

export type JsonFetcher = (url: string) => Promise<unknown>;

const tradingViewSite = 'https://www.tradingview.com';

const pineFacade = 'https://pine-facade.tradingview.com/pine-facade';

// `access` in a search result. Only open-source scripts send their source; the others run on
// TradingView's servers.
export const scriptAccesses = [
  { key: 'open', code: 1, label: 'Open source' },
  { key: 'protected', code: 2, label: 'Protected' },
  { key: 'invite', code: 3, label: 'Invite-only' },
] as const;

export type ScriptAccess = (typeof scriptAccesses)[number]['key'];

// `type` in a search result; strategies (2) and libraries (3) cannot be added as a study.
const indicatorType = 1;

// One indicator a search found. `likes` is TradingView's boost count, `isOverlay` whether it draws
// on the price pane.
export interface TradingViewScriptMatch {
  readonly likes: number;
  readonly version: number;
  readonly url: string;
  readonly name: string;
  readonly author: string;
  readonly scriptId: string;
  readonly access: ScriptAccess;
  readonly isOverlay: boolean;
}

// A search answers 50 scripts at a time; `nextOffset` is null on the last page.
export interface TradingViewScriptSearch {
  readonly nextOffset: number | null;
  readonly scripts: readonly TradingViewScriptMatch[];
}

const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);

const text = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() ? value.trim() : undefined);

// Older published scripts have mixed-case ids (PUB;VfOPXWDH...), newer ones 32 hex digits.
const isScriptId = (value: unknown): value is string => typeof value === 'string' && /^PUB;[A-Za-z0-9]{32}$/.test(value);

export function scriptSearchUrl(query: string, offset = 0): string {
  return `${tradingViewSite}/pubscripts-suggest-json/?search=${encodeURIComponent(query.trim())}${offset > 0 ? `&offset=${offset}` : ''}`;
}

export function scriptSourceUrl(scriptId: string, version: number): string {
  return `${pineFacade}/get/${encodeURIComponent(scriptId)}/${version}?no_4xx=true`;
}

function matchOf(value: unknown): TradingViewScriptMatch | null {
  if (!isRecord(value) || value.type !== indicatorType || !isScriptId(value.scriptIdPart)) return null;
  const access = scriptAccesses.find((candidate) => candidate.code === value.access)?.key;
  const version = Number(value.version);
  const name = text(value.scriptName) ?? text(value.title);
  if (!access || !name || !Number.isInteger(version) || version < 1) return null;
  const extra = isRecord(value.extra) ? value.extra : {};
  const page = text(value.imageUrl);
  return {
    likes: typeof value.agreeCount === 'number' && Number.isFinite(value.agreeCount) ? value.agreeCount : 0,
    version,
    url: page && /^[A-Za-z0-9]+$/.test(page) ? `${tradingViewSite}/script/${page}/` : tradingViewSite,
    name,
    author: (isRecord(value.author) ? text(value.author.username) : undefined) ?? '',
    scriptId: value.scriptIdPart,
    access,
    isOverlay: extra.is_price_study === true,
  };
}

export function parseScriptSearch(body: unknown): TradingViewScriptSearch {
  if (!isRecord(body) || !Array.isArray(body.results)) throw new Error('TradingView sent a search without its results.');
  const offset = typeof body.next === 'string' ? Number(/[?&]offset=(\d+)/.exec(body.next)?.[1]) : Number.NaN;
  return {
    nextOffset: Number.isInteger(offset) && offset > 0 ? offset : null,
    scripts: body.results.map(matchOf).filter((match) => match !== null),
  };
}

export function parseScriptSource(body: unknown): string {
  if (isRecord(body) && body.success === false) {
    const reason = text(body.reason);
    throw new Error(`TradingView would not send the script's source${reason ? `: ${reason}` : ''}.`);
  }
  if (!isRecord(body) || typeof body.source !== 'string' || !body.source.trim()) throw new Error("TradingView did not send the script's source. Only open-source scripts can be imported.");
  return body.source;
}

export async function searchScripts(fetchJson: JsonFetcher, query: string, offset = 0): Promise<TradingViewScriptSearch> {
  if (!query.trim()) return { nextOffset: null, scripts: [] };
  return parseScriptSearch(await fetchJson(scriptSearchUrl(query, offset)));
}

export async function fetchScriptSource(fetchJson: JsonFetcher, scriptId: string, version: number): Promise<string> {
  if (!isScriptId(scriptId) || !Number.isInteger(version) || version < 1) throw new Error('That is not a published TradingView script.');
  return parseScriptSource(await fetchJson(scriptSourceUrl(scriptId, version)));
}
