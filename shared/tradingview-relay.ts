import { isTradingViewScriptId, scriptFeeds, scriptListPages, type TradingViewScript, type TradingViewScriptFeed, type TradingViewScriptListing, type TradingViewScriptPage } from './tradingview';

// The feed server's relay to TradingView's open-source scripts, for the web app: a web page cannot
// read TradingView's pages itself. Every route is a GET relative to the feed server's address:
// - scripts?feed=<feed>&page=<1..scriptListPages> answers a TradingViewScriptPage;
// - script?url=<script page link> answers a TradingViewScript, source included;
// - source?id=<PUB;...>&version=<n> answers a ScriptSourceReply.
// A refusal answers { error } with a status: 400 for a bad request, 429 (with Retry-After) while
// TradingView or the relay is limiting requests, 422 or 404 for a script TradingView will not share.
export const tradingViewRoutes = {
  scripts: 'tradingview/scripts',
  script: 'tradingview/script',
  source: 'tradingview/source',
} as const;

export const MAX_LINK_LENGTH = 512;
export const MAX_SOURCE_LENGTH = 2_000_000;
const MAX_TEXT_LENGTH = 300;

export interface ScriptSourceReply {
  readonly source: string;
}

export interface ScriptListQuery {
  readonly feed: TradingViewScriptFeed;
  readonly page: number;
}

export interface ScriptSourceQuery {
  readonly scriptId: string;
  readonly version: number;
}

export class RelayRequestError extends Error {}

const isFeed = (value: unknown): value is TradingViewScriptFeed => scriptFeeds.includes(value as TradingViewScriptFeed);
const isVersion = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 100_000;
const isPage = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= scriptListPages;
const wholeNumber = (value: string | null) => (value && /^\d{1,6}$/.test(value) ? Number(value) : NaN);

export const scriptListPath = ({ feed, page }: ScriptListQuery) => `${tradingViewRoutes.scripts}?${new URLSearchParams({ feed, page: String(page) })}`;
export const scriptPath = (url: string) => `${tradingViewRoutes.script}?${new URLSearchParams({ url })}`;
export const scriptSourcePath = ({ scriptId, version }: ScriptSourceQuery) => `${tradingViewRoutes.source}?${new URLSearchParams({ id: scriptId, version: String(version) })}`;

export function readScriptListQuery(query: URLSearchParams): ScriptListQuery {
  const feed = query.get('feed');
  const page = wholeNumber(query.get('page'));
  if (!isFeed(feed)) throw new RelayRequestError('TradingView has no such list of scripts.');
  if (!isPage(page)) throw new RelayRequestError(`A list of scripts has pages 1 to ${scriptListPages}.`);
  return { feed, page };
}

// The link itself is checked by the client that fetches it; here only its size.
export function readScriptQuery(query: URLSearchParams): string {
  const url = query.get('url') ?? '';
  if (!url.trim() || url.length > MAX_LINK_LENGTH) throw new RelayRequestError('Paste the address of a TradingView script page.');
  return url;
}

export function readSourceQuery(query: URLSearchParams): ScriptSourceQuery {
  const scriptId = query.get('id');
  const version = wholeNumber(query.get('version'));
  if (!isTradingViewScriptId(scriptId) || !isVersion(version)) throw new RelayRequestError('That is not a published TradingView script.');
  return { scriptId, version };
}

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const isText = (value: unknown, max = MAX_TEXT_LENGTH): value is string => typeof value === 'string' && value.length <= max;
const isScriptLink = (value: unknown): value is string => isText(value, MAX_LINK_LENGTH) && value.startsWith('https://www.tradingview.com/script/');
const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;

function readListing(value: unknown): TradingViewScriptListing | null {
  if (!isRecord(value)) return null;
  const { rank, likes, version, url, name, author, scriptId } = value;
  if (!isCount(rank) || !isCount(likes) || !isVersion(version) || !isScriptLink(url) || !isText(name) || !isText(author) || !isTradingViewScriptId(scriptId)) return null;
  return { rank, likes, version, url, name, author, scriptId };
}

// The relay's answers, checked before the app uses them: what fails a check is left out or refused.
export function readScriptPage(body: unknown): TradingViewScriptPage {
  if (!isRecord(body) || !Array.isArray(body.scripts) || !isCount(body.total) || typeof body.hasMore !== 'boolean') throw new Error('The script relay sent an unreadable list of scripts.');
  return { total: body.total, hasMore: body.hasMore, scripts: body.scripts.slice(0, 100).flatMap((item) => readListing(item) ?? []) };
}

export function readScriptSource(body: unknown): string {
  if (!isRecord(body) || !isText(body.source, MAX_SOURCE_LENGTH) || !body.source.trim()) throw new Error("The script relay did not send the script's source.");
  return body.source;
}

export function readScript(body: unknown): TradingViewScript {
  const listing = isRecord(body) ? readListing({ ...body, rank: 0, likes: 0 }) : null;
  if (!listing) throw new Error('The script relay sent an unreadable script.');
  const { version, url, name, author, scriptId } = listing;
  return { version, url, name, author, scriptId, source: readScriptSource(body) };
}
