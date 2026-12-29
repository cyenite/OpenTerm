import type { SerializedDrawing } from '@meridian/charts';
import { systemThemeId } from '@meridian/charts/themes';
import { feedOf, feedSymbol, isSyntheticSymbol, qualifiedSymbol } from '../../shared/feeds';
import { instrumentKey, matchSymbol, syntheticFor } from '../../shared/symbol-match';
import type { Json, SyncSourceChange } from '../../shared/sync';
import { isBuiltInSynthetic } from '../../shared/synthetics';
import { candlePalettes, skinOf, skins, type CandlePalette } from '../../src/lib/look';
import { drawingMap, isObject, orderedMap, restoreDrawingMap, watchlistsFromMap, type Records } from '../../src/lib/sync-model';
import { addSymbols, removeSymbols, type Watchlist, type WatchlistsState } from '../../src/lib/watchlist-model';
import { starterNames } from './markets';
import type { ThemeChoice } from './prefs';

// The phone's stores read as the desktop's sync records and back. The phone keeps less than the
// desktop, so what it cannot show is kept as it came and sent back unchanged: a record applied
// here and read again comes out the same.

type JsonObject = { readonly [key: string]: Json };

export interface PhoneLook {
  readonly up: CandlePalette;
  readonly skin: ThemeChoice;
}

// The phone lists the OpenTerm Feed's markets by their own names, where the desktop adds the feed's
// prefix.
export const desktopSymbol = (name: string) => feedOf(name) === 'broker' ? qualifiedSymbol('openterm', name) : name;

// The markets builds before 2.5.1 could list; see `watchlistsBefore`.
export function phoneSymbol(name: string): string | null {
  const feed = feedOf(name);
  return feed === 'broker' || feed === 'synthetic' ? null : feed === 'openterm' ? feedSymbol(name) : name;
}

// The desktop files a symbol's drawings by its instrument, where a built-in synthetic shares its
// key with a broker's symbol for the same index: USDX for DXY.
const drawingKey = (market: string) => instrumentKey(desktopSymbol(market));

// The market whose drawings the phone edits under that key; null for a broker's instrument.
export function drawingMarket(key: string): string | null {
  const market = isSyntheticSymbol(key) ? key : phoneSymbol(key) ?? syntheticFor(key);
  return market !== null && drawingKey(market) === key ? market : null;
}

const isOwnSynthetic = (market: string) => isSyntheticSymbol(market) && !isBuiltInSynthetic(feedSymbol(market));

// The market the phone shows for a symbol named by the desktop. A broker's symbol follows its
// instrument to the feed's market (XAUUSD.m, GOLD), as it does between two brokers on the desktop,
// or to the built-in synthetic when the feed has none (DXY).
// `available` is matched against repeatedly, so a new array means a new list of markets.
export function marketFor(name: string, available: readonly string[]): string | null {
  const feed = feedOf(name);
  if (feed === 'openterm') return feedSymbol(name);
  if (feed === 'synthetic') return name;
  return feed === 'broker' && available.length ? matchSymbol(name, available) ?? syntheticFor(name) : null;
}

export interface ShownWatchlist {
  readonly names: readonly string[];
  // Rows of the list the feed has no market for, as the desktop names them.
  readonly missing: readonly string[];
}

export function shownWatchlist(list: Watchlist, available: readonly string[]): ShownWatchlist {
  const names = new Set<string>();
  const missing: string[] = [];
  for (const entry of list.entries) {
    if (entry.kind !== 'symbol') continue;
    const name = marketFor(entry.name, available);
    if (name !== null) names.add(name);
    if (available.length && (name === null || !available.includes(name))) missing.push(feedSymbol(entry.name));
  }
  return { missing, names: [...names] };
}

export const starterWatchlists = (id: string): WatchlistsState => ({ activeId: id, lists: [{ id, name: 'Watchlist', entries: starterNames.map((name) => ({ kind: 'symbol', name: desktopSymbol(name) })) }] });

// What stays on the phone after signing out: the open list's markets, without its name, the other
// lists, the user's own synthetics or rows the phone cannot show. The next account signed in here
// would be sent them.
export function signedOutWatchlists(state: WatchlistsState, available: readonly string[]): WatchlistsState {
  const open = state.lists.find((list) => list.id === state.activeId) ?? state.lists[0];
  const { names } = shownWatchlist(open, available);
  const shown = names.filter((name) => !isOwnSynthetic(name) && (!available.length || available.includes(name)));
  return shown.length ? { activeId: open.id, lists: [{ id: open.id, name: 'Watchlist', entries: shown.map((name) => ({ kind: 'symbol', name: desktopSymbol(name) })) }] } : starterWatchlists(open.id);
}

export const signedOutDrawings = (bySymbol: DrawingRecords['bySymbol']): DrawingRecords['bySymbol'] => Object.fromEntries(Object.entries(bySymbol).filter(([market]) => !isOwnSynthetic(market)));

export const signedOutSymbol = (symbol: string, fallback: string): string => isOwnSynthetic(symbol) ? fallback : symbol;

export const watchlistsRecord = (state: WatchlistsState): Json => orderedMap(state.lists, ({ name, entries }) => ({ name, entries }));

// Builds before 2.5.1 kept one list of names, the forex market's first, beside the record it came
// from. An edit made there that had not synced yet is made on the record's list.
export function watchlistsBefore(names: readonly string[], synced: Json, newId: string): WatchlistsState {
  const { watchlists, listId } = isObject(synced) ? synced : {} as JsonObject;
  const id = typeof listId === 'string' && listId ? listId : newId;
  const entries = names.map((name) => ({ kind: 'symbol' as const, name: desktopSymbol(name) }));
  const fresh: WatchlistsState = { activeId: id, lists: [{ id, name: 'Watchlist', entries }] };
  const record = isObject(watchlists) ? watchlists.fx : undefined;
  if (record === undefined) return fresh;
  try {
    const state = watchlistsFromMap('fx', record, '');
    const [first, ...others] = state.lists;
    const shown = [...new Set(first.entries.flatMap((entry) => entry.kind === 'symbol' ? phoneSymbol(entry.name) ?? [] : []))];
    const isSame = (name: string) => name;
    const kept = removeSymbols(first, shown.filter((name) => !names.includes(name)).map(desktopSymbol), isSame);
    const next = addSymbols(kept, names.filter((name) => !shown.includes(name)).map(desktopSymbol), isSame);
    return { activeId: first.id, lists: [next, ...others] };
  } catch {
    return fresh;
  }
}

export interface DrawingRecords {
  readonly bySymbol: Readonly<Record<string, readonly SerializedDrawing[]>>;
  // Drawings on broker charts, which the phone has none of.
  readonly others: Records;
}

export function drawingRecords({ bySymbol, others }: DrawingRecords): Records {
  const mine = Object.entries(bySymbol).filter(([, list]) => list.length).map(([name, list]) => [drawingKey(name), drawingMap(list)]);
  return { ...others, ...Object.fromEntries(mine) };
}

export function applyDrawings({ bySymbol, others }: DrawingRecords, change: SyncSourceChange): DrawingRecords {
  const phone: Record<string, readonly SerializedDrawing[]> = { ...bySymbol };
  const kept: Record<string, Json> = { ...others };
  for (const id of change.deletes) {
    const name = drawingMarket(id);
    if (name === null) delete kept[id];
    else delete phone[name];
  }
  for (const [id, value] of Object.entries(change.upserts)) {
    const name = drawingMarket(id);
    if (name === null) kept[id] = value;
    else {
      const drawings = restoreDrawingMap(value);
      if (drawings.length) phone[name] = drawings;
      else delete phone[name];
    }
  }
  return { bySymbol: phone, others: kept };
}

// Builds before synthetics came to the phone kept their drawings with the broker charts'. Left there,
// the first drawing made on DXY here would replace every one the desktop has. Null when none are.
export function adoptDrawings(records: DrawingRecords): DrawingRecords | null {
  return Object.entries(records.others).reduce<DrawingRecords | null>((adopted, [key, value]) => {
    if (drawingMarket(key) === null) return adopted;
    const { bySymbol, others } = adopted ?? records;
    const { [key]: _, ...kept } = others;
    try {
      return applyDrawings({ bySymbol, others: kept }, { upserts: { [key]: value }, deletes: [] });
    } catch {
      // This runs as the app starts, so a record that does not read stays where it is.
      return adopted;
    }
  }, null);
}

export const themeIdOf = (skin: ThemeChoice) => skin === 'system' ? systemThemeId : skins.find((item) => item.key === skin)!.themeId;

// The look the phone can show from the desktop's workspace preferences. A theme the phone does not
// have (one imported on the desktop) leaves the phone's as it is.
export function phoneLookOf(workspace: Json | undefined): Partial<PhoneLook> {
  if (!isObject(workspace)) return {};
  const skin = workspace.theme === systemThemeId ? 'system' : typeof workspace.theme === 'string' ? skinOf(workspace.theme) : null;
  const up = isObject(workspace.look) ? candlePalettes.find((palette) => palette.key === (workspace.look as JsonObject).up)?.key : undefined;
  return { ...(skin ? { skin } : {}), ...(up ? { up } : {}) };
}

// The desktop's window theme when it is one the phone does not offer; its charts without a theme of
// their own are painted in it. Null once the phone has picked another.
export function desktopThemeId(base: Records, look: PhoneLook, seen: PhoneLook | null): string | null {
  const { workspace } = preferenceRecords(base, look, seen);
  const id = isObject(workspace) ? workspace.theme : null;
  return typeof id === 'string' && id !== systemThemeId && !skinOf(id) ? id : null;
}

// The preference records with the phone's look in the workspace's. `seen` is the phone's look as
// the last synced record left it: only what changed since is written, so a theme the phone does not
// have is never replaced by the phone's own. With no workspace record yet, only the theme is sent:
// the look is one field, and sending the phone's half of it would reset the rest on the desktop.
export function preferenceRecords(base: Records, look: PhoneLook, seen: PhoneLook | null): Records {
  const workspace = base.workspace;
  if (!isObject(workspace)) return { ...base, workspace: { theme: themeIdOf(look.skin) } };
  const isSkinChanged = look.skin !== seen?.skin;
  const isUpChanged = look.up !== seen?.up;
  if (!isSkinChanged && !isUpChanged) return base;
  return {
    ...base,
    workspace: {
      ...workspace,
      ...(isSkinChanged ? { theme: themeIdOf(look.skin) } : {}),
      ...(isUpChanged ? { look: { ...(isObject(workspace.look) ? workspace.look : {}), up: look.up } } : {}),
    },
  };
}
