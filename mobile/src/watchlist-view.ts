import { moveEntry, type Watchlist } from '../../src/lib/watchlist-model';
import { marketGroups, type Market } from './markets';
import type { WatchSort } from './prefs';
import { marketFor } from './sync-records';

export interface WatchGroup {
  readonly key: string;
  // Null for markets under no heading.
  readonly label: string | null;
  // Set on one of the list's own sections, which can be folded.
  readonly sectionId: string | null;
  readonly isCollapsed: boolean;
  readonly markets: readonly Market[];
}

const headless = (markets: readonly Market[]): WatchGroup[] => [{ key: 'all', label: null, sectionId: null, isCollapsed: false, markets }];

// A list's markets as the phone shows them: under its own sections, or by kind of market when it
// has none. Any other order drops the headings. A market without a move yet goes last.
export function watchGroups(list: Watchlist, markets: readonly Market[], sort: WatchSort, percents: ReadonlyMap<string, number>): WatchGroup[] {
  const byName = new Map(markets.map((market) => [market.name, market]));
  const available = markets.map((market) => market.name);
  const groups: (WatchGroup & { markets: Market[] })[] = [{ key: 'top', label: null, sectionId: null, isCollapsed: false, markets: [] }];
  for (const entry of list.entries) {
    if (entry.kind === 'section') {
      groups.push({ key: entry.id, label: entry.name, sectionId: entry.id, isCollapsed: entry.isCollapsed, markets: [] });
      continue;
    }
    const market = byName.get(marketFor(entry.name, available) ?? '');
    if (!market) continue;
    byName.delete(market.name);
    groups.at(-1)!.markets.push(market);
  }
  const all = groups.flatMap((group) => group.markets);
  if (sort === 'name') return headless([...all].sort((left, right) => left.name.localeCompare(right.name)));
  if (sort === 'gainers' || sort === 'losers') {
    const direction = sort === 'gainers' ? -1 : 1;
    const hasMove = (market: Market) => percents.has(market.name);
    const ranked = all.filter(hasMove).sort((left, right) => (percents.get(left.name)! - percents.get(right.name)!) * direction);
    return headless([...ranked, ...all.filter((market) => !hasMove(market))]);
  }
  if (sort === 'list') return headless(all);
  if (groups.length > 1) return groups.filter((group) => group.markets.length);
  return marketGroups
    .map(({ key, label }) => ({ key, label, sectionId: null, isCollapsed: false, markets: all.filter((market) => market.group === key) }))
    .filter((group) => group.markets.length);
}

const sectionIndexes = (list: Watchlist): number[] => list.entries.flatMap((entry, index) => entry.kind === 'section' ? [index] : []);

// Moves a row to before the one at `to`, counted before the move. A section takes its markets with
// it, so it lands between sections: inside one, that section's later markets would become its own.
export function moveRow(list: Watchlist, from: number, to: number): Watchlist {
  if (list.entries[from]?.kind !== 'section') return moveEntry(list, from, to);
  const edges = [...sectionIndexes(list), list.entries.length];
  const edge = to > from ? edges.find((index) => index >= to) : edges.findLast((index) => index <= to);
  return moveEntry(list, from, edge ?? edges[0]);
}

// One step up or down for the keyboard and screen readers; a section steps over its neighbour.
export function stepRow(list: Watchlist, from: number, step: 1 | -1): Watchlist {
  if (list.entries[from]?.kind !== 'section') return moveRow(list, from, step === 1 ? from + 2 : Math.max(0, from - 1));
  const sections = sectionIndexes(list);
  const at = sections.indexOf(from);
  const target = step === 1 ? sections[at + 2] ?? list.entries.length : sections[at - 1];
  return target === undefined || (step === 1 && at === sections.length - 1) ? list : moveEntry(list, from, target);
}
