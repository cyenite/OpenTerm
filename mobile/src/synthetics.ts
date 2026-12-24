import { restoreSynthetics, type SyntheticDefinition } from '../../shared/synthetics';
import { Store } from '../../src/lib/store';
import { syncedSynthetic, syntheticRecords, type RendererSource } from '../../src/lib/sync-source-kit';
import type { Records } from '../../src/lib/sync-model';

const KEY = 'openterm-charts.synthetics';

function load(): SyntheticDefinition[] {
  try {
    return restoreSynthetics(JSON.parse(localStorage.getItem(KEY) ?? '[]'));
  } catch {
    return [];
  }
}

// The user's own synthetic symbols, as they came from the desktop. They are written there: the
// phone only shows them.
export const synthetics = new Store<{ readonly definitions: readonly SyntheticDefinition[] }>({ definitions: load() });

synthetics.subscribe(() => localStorage.setItem(KEY, JSON.stringify(synthetics.get().definitions)));

export const forgetSynthetics = (): void => synthetics.set({ definitions: [] });

// Sync takes the same object to mean that nothing changed.
let served: { readonly records: Records; readonly definitions: readonly SyntheticDefinition[] } | null = null;

export const syntheticSource: RendererSource = {
  snapshot: () => {
    const { definitions } = synthetics.get();
    if (served?.definitions !== definitions) served = { definitions, records: syntheticRecords(definitions) };
    return served.records;
  },
  validate: (value, id) => void syncedSynthetic(id, value),
  apply: (change) => {
    const incoming = Object.entries(change.upserts).map(([id, value]) => syncedSynthetic(id, value));
    const replaced = new Set([...change.deletes, ...incoming.map((definition) => definition.name)]);
    synthetics.set(({ definitions }) => ({ definitions: [...definitions.filter((definition) => !replaced.has(definition.name)), ...incoming] }));
  },
};
