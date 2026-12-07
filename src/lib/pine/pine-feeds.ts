import type { TradingViewScriptFeed, TradingViewScriptListing, TradingViewScriptPage } from '../../../shared/tradingview';
import { scriptTags } from '../../../shared/tradingview';

export type ScriptPageReader = (feed: TradingViewScriptFeed, page: number) => Promise<TradingViewScriptPage>;

// TradingView stops every list at 1000 or 12,000 scripts, so going past the Popular list means
// reading others: the tags' own Popular lists, a page of each in turn so their tops come before
// their tails, then newest first. Each step starts once the one before runs out.
const walk: readonly (readonly TradingViewScriptFeed[])[] = [['popular'], scriptTags, ['newest']];

// The first `count` distinct scripts in that order, ranked by when they were first found.
export async function listScripts(count: number, read: ScriptPageReader, onListed: (listed: number) => void = () => {}): Promise<TradingViewScriptListing[]> {
  const found = new Map<string, TradingViewScriptListing>();
  for (const feeds of walk) {
    let open = [...feeds];
    for (let page = 1; open.length && found.size < count; page++) {
      const going: TradingViewScriptFeed[] = [];
      for (const feed of open) {
        if (found.size >= count) break;
        const result = await read(feed, page);
        for (const script of result.scripts) {
          if (found.size < count && !found.has(script.scriptId)) found.set(script.scriptId, { ...script, rank: found.size + 1 });
        }
        onListed(found.size);
        if (result.hasMore) going.push(feed);
      }
      open = going;
    }
  }
  return [...found.values()];
}
