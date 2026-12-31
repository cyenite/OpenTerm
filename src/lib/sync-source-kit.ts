import type { ThemePatch } from '@meridian/charts/themes';
import type { Json, SyncSourceChange } from '../../shared/sync';
import { restoreSynthetic, type SyntheticDefinition } from '../../shared/synthetics';
import { restorePineScript, type PineScript } from './pine/pine-record';
import { pineSourceProblem } from './pine/pine-script';
import { isObject, SINGLETON, toJson, type Records } from './sync-model';
import { restoreThemePatches } from './theme-patches';

// The pieces of a renderer sync source that the desktop and the phone app share. Nothing here
// reads a store, so the phone app can use them without the desktop's.

export interface RendererSource {
  // The very object returned last time means nothing changed, and the client answers with what
  // it sent then instead of copying and checking every record again.
  readonly snapshot: () => Records | Promise<Records>;
  // Throws when the record must not be applied under that id.
  readonly validate: (value: Json, id: string) => void;
  readonly apply: (change: SyncSourceChange) => void | Promise<void>;
  // Other kinds' records refer to these, so they are in place before those are written.
  readonly isAppliedFirst?: boolean;
}

export function fail(message: string): never {
  throw new Error(message);
}

// The singleton's new value, [] when it was deleted, or null when the change leaves it alone.
export function singletonValue(change: SyncSourceChange): Json | null {
  if (SINGLETON in change.upserts) return change.upserts[SINGLETON];
  return change.deletes.includes(SINGLETON) ? [] : null;
}

export function checkSingleton(id: string): void {
  if (id !== SINGLETON) fail(`Unknown record ${id}.`);
}

// Favourites keep the order they were added in here; ones from elsewhere go at the end.
export function setSource(read: () => readonly string[], write: (items: string[]) => void, isMember: (item: string) => boolean): RendererSource {
  return {
    snapshot: () => ({ [SINGLETON]: [...read()] }),
    validate: (value, id) => {
      checkSingleton(id);
      if (!Array.isArray(value) || value.some((item) => typeof item !== 'string' || !isMember(item))) fail('Favourites must be known names.');
    },
    apply: (change) => {
      const value = singletonValue(change);
      if (value === null) return;
      const next = value as string[];
      const current = read();
      write([...current.filter((item) => next.includes(item)), ...next.filter((item) => !current.includes(item))]);
    },
  };
}

// A TradingView script may come without its source: the receiving computer fetches it by id and
// version. A pasted script's source exists nowhere else, so it always travels.
export function checkPineScript(value: Json, id: string): void {
  const script = isObject(value) ? restorePineScript({ ...value, id }) : null;
  const source = isObject(value) ? value.source : undefined;
  const origin = script?.origin;
  const isFetchable = origin?.kind === 'tradingview' && typeof origin.scriptId === 'string' && Number.isInteger(origin.version) && source === undefined;
  if (!script || !(isFetchable || (typeof source === 'string' && !pineSourceProblem(source)))) fail(`Pine script ${id} is not readable.`);
}

export const themeRecords = (themes: readonly ThemePatch[]): Records => Object.fromEntries(restoreThemePatches(themes).map((theme) => [theme.id, toJson(theme)]));

export function syncedTheme(id: string, value: Json): ThemePatch {
  const [theme] = restoreThemePatches([value]);
  return theme?.id === id ? theme : fail(`Theme ${id} is not readable.`);
}

export const syntheticRecords = (definitions: readonly SyntheticDefinition[]): Records => Object.fromEntries(definitions.map(({ name, ...definition }) => [name, toJson(definition)]));

export function syncedSynthetic(name: string, value: Json): SyntheticDefinition {
  return (isObject(value) ? restoreSynthetic({ ...value, name }) : null) ?? fail(`Synthetic symbol ${name} is not readable.`);
}

const conflictPattern = /~conflict~[^~]*~(\d+)$/;

// A synced script record read back, with its source when it carried one. Both computers edited a
// script: the copy kept from the other one is named so it can be told apart.
export function syncedPineScript(value: Json, id: string): { readonly script: PineScript; readonly source: string | undefined } {
  checkPineScript(value, id);
  const { source, ...fields } = value as { source?: string };
  const script = restorePineScript({ ...fields, id })!;
  const conflict = conflictPattern.exec(id);
  const name = conflict && !script.name.includes('(conflict') ? `${script.name} (conflict, ${new Date(Number(conflict[1])).toISOString().slice(0, 10)})` : script.name;
  return { script: { ...script, name }, source };
}

// Each script as a record. A TradingView script travels without its source; a pasted one whose
// source cannot be read is still listed, so it reads as invalid rather than deleted.
export async function pineRecords(scripts: readonly PineScript[], sourceOf: (id: string) => Promise<string | undefined>): Promise<Records> {
  const entries = await Promise.all(scripts.map(async ({ id, ...script }) => {
    if (script.origin.kind === 'tradingview') return [id, toJson(script)] as const;
    const source = await sourceOf(id).catch(() => undefined);
    return [id, toJson(source === undefined ? script : { ...script, source })] as const;
  }));
  return Object.fromEntries(entries);
}
