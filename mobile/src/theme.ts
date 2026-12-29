import { appearanceOf, createTheme, defaultSettings, getTheme, meridianDark, meridianLight, type ChartAppearance, type ChartSettings, type MeridianTheme } from '@meridian/charts';
import { defaultLook, skins, type CandlePalette, type Look, type SkinKey } from '../../src/lib/look';
import { contrast, parseColor, type Rgba } from '../../src/lib/look-color';
import { Store } from '../../src/lib/store';
import { applySurface, forgetSurfaceThemes, surfaceTheme } from '../../src/lib/theme-surface';
import { readTokens } from '../../src/lib/theme-tokens';
import { styleSystemBars } from './native';
import { prefs, type ThemeChoice } from './prefs';
import { importedThemes } from './themes';

const white: Rgba = { r: 255, g: 255, b: 255, a: 1 };
const black: Rgba = { r: 0, g: 0, b: 0, a: 1 };

export const resolveSkin = (choice: ThemeChoice, prefersDark: boolean): SkinKey => choice === 'system' ? prefersDark ? 'dark' : 'light' : choice;

export interface Appearance {
  // What the chart engine paints with.
  readonly theme: MeridianTheme;
  // What the page around the chart is painted in.
  readonly ground: MeridianTheme;
  readonly settings: ChartAppearance;
}

const lookWith = (up: CandlePalette): Look => ({ ...defaultLook, up, motion: 'full', corners: 'round' });

// A chart with a background of its own takes the page with it, light or dark, so the header and the
// controls stay readable and read as one surface with the chart.
function groundOf(theme: MeridianTheme, background: string | null): MeridianTheme {
  const color = background === null ? null : parseColor(background);
  if (!color) return theme;
  const base = contrast(color, black) > contrast(color, white) ? meridianLight : meridianDark;
  return createTheme(base, { id: 'chart-background', label: theme.label, chart: { background: background! } });
}

export function appearanceWith(theme: MeridianTheme, up: CandlePalette, settings: ChartSettings = defaultSettings): Appearance {
  const hasOwnCandles = !!theme.isChartOnly || importedThemes.get().themes.some((patch) => patch.id === theme.id);
  return { theme: surfaceTheme(theme, lookWith(up), hasOwnCandles), ground: groundOf(theme, settings.background), settings: appearanceOf(settings) };
}

export function paintPage(ground: MeridianTheme, up: CandlePalette): void {
  const root = document.documentElement;
  applySurface(root, ground, lookWith(up));
  const { bg } = readTokens(root);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg);
  styleSystemBars(ground.mode, bg);
}

// The phone's own look, for the app and for charts outside a workspace.
export const themeStore = new Store<{ readonly appearance: Appearance }>({ appearance: { theme: meridianDark, ground: meridianDark, settings: appearanceOf(defaultSettings) } });

// Keeps the phone's look in step with the saved choice and the phone's light or dark setting.
export function startTheming(): void {
  const dark = window.matchMedia('(prefers-color-scheme: dark)');
  const lookKey = () => `${prefs.get().skin} ${prefs.get().up}`;
  const update = () => {
    const { skin, up } = prefs.get();
    const key = resolveSkin(skin, dark.matches);
    themeStore.set({ appearance: appearanceWith(getTheme(skins.find((candidate) => candidate.key === key)!.themeId) ?? meridianDark, up) });
  };
  let applied = lookKey();
  prefs.subscribe(() => {
    if (lookKey() === applied) return;
    applied = lookKey();
    update();
  });
  dark.addEventListener('change', update);
  update();
  paintPage(themeStore.get().appearance.ground, prefs.get().up);
  // The chart draws its text on a canvas, which does not redraw when the bundled font arrives.
  void document.fonts.ready.then(() => {
    forgetSurfaceThemes();
    update();
  });
}
