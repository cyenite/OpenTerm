import { getTheme, listThemes, meridianDark, meridianLight, systemThemeId, type MeridianTheme } from '@meridian/charts/themes';
import { importedThemes } from './custom-themes';
import { defaultLook, skins, type Look, type Typeface } from './look';
import { Store } from './store';
import { isGalleryTheme } from './theme-gallery';
import { applySurface, clearSurface, forgetSurfaceThemes, surfaceTheme } from './theme-surface';
import { workspace, type WorkspaceState } from './workspace';

// Hosted faces are bundled with the app and only fetched from disk once chosen.
const fontLoaders: Record<Exclude<Typeface, 'system'>, () => Promise<unknown>> = {
  inter: () => import('@fontsource-variable/inter/wght.css'),
  geist: () => import('@fontsource-variable/geist/wght.css'),
  plex: () => Promise.all([import('@fontsource/ibm-plex-sans/400.css'), import('@fontsource/ibm-plex-sans/500.css'), import('@fontsource/ibm-plex-sans/600.css'), import('@fontsource/ibm-plex-sans/700.css')]),
  rounded: () => import('@fontsource-variable/nunito/wght.css'),
};

// Imported and chart-only themes are a chart's own palette, candles included. Application themes
// take their candles from the appearance settings, so one palette choice reaches every theme.
function hasOwnCandles(theme: MeridianTheme): boolean {
  return !!theme.isChartOnly || importedThemes.get().themes.some((patch) => patch.id === theme.id);
}

function fallbackTheme(prefersDark: boolean): MeridianTheme {
  return prefersDark ? meridianDark : meridianLight;
}

// What the theme preference means right now: a picked theme, or with Match System the last dark or
// last light theme picked.
export function preferredTheme(state: Pick<WorkspaceState, 'theme' | 'look'>, prefersDark: boolean): MeridianTheme {
  if (state.theme !== systemThemeId) return getTheme(state.theme) ?? meridianDark;
  return getTheme(prefersDark ? state.look.darkTheme : state.look.lightTheme) ?? fallbackTheme(prefersDark);
}

// The application's theme as charts and the chart package's controls use it.
export const themeStore = new Store<{ theme: MeridianTheme }>({ theme: preferredTheme(workspace.get(), false) });

export function startTheming(): void {
  const dark = window.matchMedia('(prefers-color-scheme: dark)');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let applied = '';
  const update = () => {
    const state = workspace.get();
    const theme = preferredTheme(state, dark.matches);
    const key = `${theme.id} ${JSON.stringify(state.look)} ${motion.matches} ${importedThemes.get().themes.length}`;
    if (key === applied) return;
    applied = key;
    applySurface(document.documentElement, theme, state.look);
    document.documentElement.dataset.themeMode = theme.mode;
    if (state.look.font !== 'system') void fontLoaders[state.look.font]().catch(() => undefined);
    themeStore.set({ theme: surfaceTheme(theme, state.look, hasOwnCandles(theme)) });
  };
  update();
  workspace.subscribe(update);
  importedThemes.subscribe(() => {
    forgetSurfaceThemes();
    applied = '';
    update();
  });
  dark.addEventListener('change', update);
  motion.addEventListener('change', update);
}

// A chart's own theme, or the application's when it has none or its theme was removed.
export function chartTheme(themeId: string | undefined, appTheme: MeridianTheme): MeridianTheme {
  const own = themeId ? getTheme(themeId) : undefined;
  return own ? surfaceTheme(own, workspace.get().look ?? defaultLook, hasOwnCandles(own)) : appTheme;
}

// Menu groups, dark themes first. Only a chart offers the chart-only themes. The gallery themes
// stay out of menus: they are picked on the Settings page, which has the room to show them.
export function themeGroups(isForChart: boolean): MeridianTheme[][] {
  const themes = listThemes().filter((theme) => !isGalleryTheme(theme.id));
  const windowThemes = themes.filter((theme) => !theme.isChartOnly);
  const groups = [windowThemes.filter((theme) => theme.mode === 'dark'), windowThemes.filter((theme) => theme.mode === 'light')];
  if (isForChart) groups.push(themes.filter((theme) => theme.isChartOnly));
  return groups.filter((group) => group.length);
}

export interface ThemeShelf {
  readonly key: 'featured' | 'dark' | 'light';
  readonly label: string;
  readonly themes: readonly MeridianTheme[];
}

// The Settings page's theme sections: the eight the design system specifies in its order, then
// every other application theme by brightness and name. All of it comes from the registry.
export function themeShelves(): ThemeShelf[] {
  const featured = skins.map((skin) => getTheme(skin.themeId)).filter((theme): theme is MeridianTheme => !!theme);
  const others = listThemes().filter((theme) => !theme.isChartOnly && !featured.includes(theme));
  const named = (mode: MeridianTheme['mode']) => others.filter((theme) => theme.mode === mode).sort((first, second) => first.label.localeCompare(second.label));
  const shelves: ThemeShelf[] = [{ key: 'featured', label: 'Featured', themes: featured }, { key: 'dark', label: 'Dark', themes: named('dark') }, { key: 'light', label: 'Light', themes: named('light') }];
  return shelves.filter((shelf) => shelf.themes.length);
}

// Picking a theme turns Match System off and records the pick as the last dark or light theme.
export function setThemePreference(theme: string): void {
  const picked = getTheme(theme);
  workspace.set((state) => ({
    theme,
    ...(picked ? { look: { ...state.look, ...(picked.mode === 'dark' ? { darkTheme: picked.id } : { lightTheme: picked.id }) } } : {}),
  }));
}

export function setLook(patch: Partial<Look>): void {
  workspace.set((state) => ({ look: { ...state.look, ...patch } }));
}

export function resetLook(): void {
  workspace.set({ look: defaultLook, theme: defaultLook.darkTheme });
}

export { applySurface, clearSurface, systemThemeId };
