import { createTheme, meridianDark, meridianLight, registerTheme, type ThemePatch } from '@meridian/charts/themes';
import { Store } from '../../src/lib/store';
import type { Records } from '../../src/lib/sync-model';
import { syncedTheme, themeRecords, type RendererSource } from '../../src/lib/sync-source-kit';
import { forgetSurfaceThemes } from '../../src/lib/theme-surface';
import { restoreThemePatches } from '../../src/lib/theme-patches';
// Registers the themes the desktop's Settings page offers beside the engine's own.
import '../../src/lib/theme-gallery';

const KEY = 'openterm-charts.themes';

function load(): ThemePatch[] {
  try {
    return restoreThemePatches(JSON.parse(localStorage.getItem(KEY) ?? '[]'));
  } catch {
    return [];
  }
}

// The themes imported on the desktop, for its charts that use one. They are managed there: the
// phone only paints with them.
export const importedThemes = new Store<{ readonly themes: readonly ThemePatch[] }>({ themes: load() });

let registered: (() => void)[] = [];

function register(): void {
  registered.forEach((remove) => remove());
  registered = importedThemes.get().themes.map((patch) => registerTheme(createTheme(patch.mode === 'light' ? meridianLight : meridianDark, patch)));
  forgetSurfaceThemes();
}

register();

importedThemes.subscribe(() => {
  register();
  localStorage.setItem(KEY, JSON.stringify(importedThemes.get().themes));
});

export const forgetThemes = (): void => importedThemes.set({ themes: [] });

// Sync takes the same object to mean that nothing changed.
let served: { readonly themes: readonly ThemePatch[]; readonly records: Records } | null = null;

export const themeSource: RendererSource = {
  snapshot: () => {
    const { themes } = importedThemes.get();
    if (served?.themes !== themes) served = { themes, records: themeRecords(themes) };
    return served.records;
  },
  validate: (value, id) => void syncedTheme(id, value),
  apply: (change) => {
    const incoming = Object.entries(change.upserts).map(([id, value]) => syncedTheme(id, value));
    const replaced = new Set([...change.deletes, ...incoming.map((theme) => theme.id)]);
    importedThemes.set(({ themes }) => ({ themes: [...themes.filter((theme) => !replaced.has(theme.id)), ...incoming] }));
  },
};
