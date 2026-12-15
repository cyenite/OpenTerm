import { readScript, readScriptPage, readScriptSearch, readScriptSource, scriptListPath, scriptPath, scriptSearchPath, scriptSourcePath } from '../../shared/tradingview-relay';
import type { TradingViewScriptSearch } from '../../shared/tradingview-scripts';
import type { TradingViewScript, TradingViewScriptFeed, TradingViewScriptPage } from '../../shared/tradingview';

type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

const TIMEOUT_MS = 60_000;

const messageOf = (body: unknown) => (body && typeof body === 'object' && typeof (body as { error?: unknown }).error === 'string' ? (body as { error: string }).error.slice(0, 300) : undefined);

// TradingView's open-source scripts through the OpenTerm Feed's relay: a web page cannot read
// TradingView's pages itself. Refusals keep the relay's words, so a 429 still reads "limiting
// requests" and the popular import waits it out as it does on the desktop.
export class TradingViewRelayClient {
  constructor(private readonly feedUrl: string | undefined, private readonly fetcher: Fetcher) {}

  scriptList(feed: TradingViewScriptFeed, page: number): Promise<TradingViewScriptPage> {
    return this.read(scriptListPath({ feed, page })).then(readScriptPage);
  }

  script(url: string): Promise<TradingViewScript> {
    return this.read(scriptPath(url.trim())).then(readScript);
  }

  scriptSource(scriptId: string, version: number): Promise<string> {
    return this.read(scriptSourcePath({ scriptId, version })).then(readScriptSource);
  }

  scriptSearch(query: string, offset: number): Promise<TradingViewScriptSearch> {
    return this.read(scriptSearchPath({ query, offset })).then(readScriptSearch);
  }

  private async read(path: string): Promise<unknown> {
    if (!this.feedUrl) throw new Error('TradingView scripts need the OpenTerm Feed, which this build has no address for.');
    let response: Response;
    try {
      response = await this.fetcher(new URL(path, this.feedUrl.endsWith('/') ? this.feedUrl : `${this.feedUrl}/`).href, { credentials: 'omit', signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      throw new Error('The OpenTerm Feed could not be reached for TradingView scripts. Check your connection and try again.');
    }
    const body: unknown = await response.json().catch(() => undefined);
    if (response.ok) return body;
    if (response.status === 429) throw new Error(messageOf(body) ?? 'TradingView is limiting requests. Try again in a minute.');
    throw new Error(messageOf(body) ?? `The OpenTerm Feed answered HTTP ${response.status} for TradingView scripts.`);
  }
}
