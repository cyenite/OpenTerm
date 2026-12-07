import assert from 'node:assert/strict';
import test from 'node:test';
import type { TradingViewScriptFeed, TradingViewScriptPage } from '../../../shared/tradingview';
import { scriptTags } from '../../../shared/tradingview';
import { listScripts } from './pine-feeds';

const listing = (id: string) => ({ rank: 1, likes: 0, version: 1, url: `https://www.tradingview.com/script/${id}/`, name: id, author: 'a', scriptId: id });

// Lists of `ids` per feed, two to a page.
function fakeLists(lists: Partial<Record<TradingViewScriptFeed, string[]>>) {
  const reads: string[] = [];
  const read = async (feed: TradingViewScriptFeed, page: number): Promise<TradingViewScriptPage> => {
    reads.push(`${feed}:${page}`);
    const ids = lists[feed] ?? [];
    return { total: ids.length, hasMore: page * 2 < ids.length, scripts: ids.slice((page - 1) * 2, page * 2).map(listing) };
  };
  return { reads, read };
}

const [firstTag, secondTag] = scriptTags;

test('past the Popular list come the tags a page at a time, then the newest, without repeats', async () => {
  const { reads, read } = fakeLists({ popular: ['p1', 'p2', 'p3'], [firstTag]: ['p1', 'a1', 'a2', 'a3'], [secondTag]: ['b1', 'b2', 'b3'], newest: ['n1', 'a3'] });
  const listed: number[] = [];
  const scripts = await listScripts(Number.POSITIVE_INFINITY, read, (count) => listed.push(count));
  assert.deepEqual(scripts.map((script) => [script.rank, script.scriptId]), [[1, 'p1'], [2, 'p2'], [3, 'p3'], [4, 'a1'], [5, 'b1'], [6, 'b2'], [7, 'a2'], [8, 'a3'], [9, 'b3'], [10, 'n1']]);
  assert.deepEqual(reads.slice(0, 2), ['popular:1', 'popular:2']);
  assert.deepEqual(reads.filter((read) => read.startsWith(firstTag) || read.startsWith(secondTag)), [`${firstTag}:1`, `${secondTag}:1`, `${firstTag}:2`, `${secondTag}:2`]);
  assert.deepEqual(reads.at(-1), 'newest:1');
  assert.equal(listed.at(-1), 10);
});

test('a count stops reading as soon as it is reached', async () => {
  const { reads, read } = fakeLists({ popular: ['p1', 'p2', 'p3', 'p4'], [firstTag]: ['a1'] });
  assert.deepEqual((await listScripts(3, read)).map((script) => script.scriptId), ['p1', 'p2', 'p3']);
  assert.deepEqual(reads, ['popular:1', 'popular:2']);
});
