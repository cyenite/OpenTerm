import type { SerializedDrawing } from '@meridian/charts';
import { systemThemeId } from '@meridian/charts/themes';
import { feedOf, feedSymbol, qualifiedSymbol } from '../../shared/feeds';
import { isSameJson, type Json, type SyncSourceChange } from '../../shared/sync';
import { candlePalettes, skinOf, skins, type CandlePalette } from '../../src/lib/look';
import { drawingMap, isObject, ORDER, orderedItems, restoreDrawingMap, type Records } from '../../src/lib/sync-model';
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
// prefix. Broker symbols have no market here, and synthetics are not worked out here yet.
export const desktopSymbol = (name: string) => feedOf(name) === 'broker' ? qualifiedSymbol('openterm', name) : name;

export function phoneSymbol(name: string): string | null {
  const feed = feedOf(name);
  return feed === 'broker' || feed === 'synthetic' ? null : feed === 'openterm' ? feedSymbol(name) : name;
}

const phoneSymbolOf = (entry: Json) => isObject(entry) && entry.kind === 'symbol' && typeof entry.name === 'string' ? phoneSymbol(entry.name) : null;

const unique = (names: readonly string[]) => [...new Set(names)];

function firstList(record: Json | undefined): [string, JsonObject] | null {
  if (!isObject(record)) return null;
  const [first] = orderedItems(record);
  return first && isObject(first[1]) ? [first[0], first[1]] : null;
}

const entriesOf = (list: JsonObject): readonly Json[] => Array.isArray(list.entries) ? list.entries : [];

// The phone's watchlist is the forex market's first list, as far as the phone can show it.
export function phoneWatchlist(record: Json | undefined): string[] {
  const list = firstList(record);
  return list ? unique(entriesOf(list[1]).map(phoneSymbolOf).filter((name): name is string => name !== null)) : [];
}

// Rows the phone removed go and rows it added come last. Sections and broker symbols, which the
// phone does not show, stay where they were; a reorder on the phone moves only its own rows.
function entriesWithNames(entries: readonly Json[], names: readonly string[]): Json[] {
  const wanted = new Set(names);
  const kept = entries.filter((entry) => { const name = phoneSymbolOf(entry); return name === null || wanted.has(name); });
  const shown = unique(kept.map(phoneSymbolOf).filter((name): name is string => name !== null));
  const added = names.filter((name) => !shown.includes(name)).map((name): Json => ({ kind: 'symbol', name: desktopSymbol(name) }));
  const order = names.filter((name) => shown.includes(name));
  if (order.every((name, index) => shown[index] === name)) return [...kept, ...added];
  const ordered = order.flatMap((name) => kept.filter((entry) => phoneSymbolOf(entry) === name));
  let next = 0;
  return [...kept.map((entry) => phoneSymbolOf(entry) === null ? entry : ordered[next++]), ...added];
}

// The forex market's record with the phone's list in its first list. `newId` names that list when
// the market has none yet.
export function watchlistRecord(base: Json | undefined, names: readonly string[], newId: string): Json {
  const list = firstList(base);
  if (!list || !isObject(base)) {
    const order = isObject(base) && Array.isArray(base[ORDER]) ? base[ORDER] : [];
    return { ...(isObject(base) ? base : {}), [newId]: { name: 'Watchlist', entries: names.map((name) => ({ kind: 'symbol', name: desktopSymbol(name) })) }, [ORDER]: [newId, ...order] };
  }
  const [id, current] = list;
  const entries = entriesWithNames(entriesOf(current), names);
  return isSameJson(entries, entriesOf(current)) ? base : { ...base, [id]: { ...current, entries } };
}

export interface DrawingRecords {
  readonly bySymbol: Readonly<Record<string, readonly SerializedDrawing[]>>;
  // Drawings on broker charts, which the phone has none of.
  readonly others: Records;
}

export function drawingRecords({ bySymbol, others }: DrawingRecords): Records {
  const mine = Object.entries(bySymbol).filter(([, list]) => list.length).map(([name, list]) => [desktopSymbol(name), drawingMap(list)]);
  return { ...others, ...Object.fromEntries(mine) };
}

export function applyDrawings({ bySymbol, others }: DrawingRecords, change: SyncSourceChange): DrawingRecords {
  const phone: Record<string, readonly SerializedDrawing[]> = { ...bySymbol };
  const kept: Record<string, Json> = { ...others };
  for (const id of change.deletes) {
    const name = phoneSymbol(id);
    if (name === null) delete kept[id];
    else delete phone[name];
  }
  for (const [id, value] of Object.entries(change.upserts)) {
    const name = phoneSymbol(id);
    if (name === null) kept[id] = value;
    else {
      const drawings = restoreDrawingMap(value);
      if (drawings.length) phone[name] = drawings;
      else delete phone[name];
    }
  }
  return { bySymbol: phone, others: kept };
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
