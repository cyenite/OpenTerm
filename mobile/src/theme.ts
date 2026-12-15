import { createTheme, getTheme, meridianDark, type MeridianTheme } from '@meridian/charts';
import { skins, type SkinKey } from '../../src/lib/look';
import { readTokens, skinChartTokens, uiTokens } from '../../src/lib/theme-tokens';
import { Store } from '../../src/lib/store';
import { styleSystemBars } from './native';
import { prefs, type Prefs, type ThemeChoice } from './prefs';

export const resolveSkin = (choice: ThemeChoice, prefersDark: boolean): SkinKey => choice === 'system' ? prefersDark ? 'dark' : 'light' : choice;

// Puts the theme and candle colours on the page and returns the chart theme they resolve to. The
// token stylesheet stays the one place the eight themes are written down: the chart's colours are
// read back from it.
export function applyLook(look: Pick<Prefs, 'skin' | 'up'>, prefersDark: boolean): MeridianTheme {
  const root = document.documentElement;
  const skin = resolveSkin(look.skin, prefersDark);
  root.classList.add('a5');
  root.dataset.theme = skin;
  root.dataset.up = look.up;
  const base = getTheme(skins.find((candidate) => candidate.key === skin)!.themeId) ?? meridianDark;
  root.style.colorScheme = base.mode;
  const tokens = readTokens(root);
  const chart = skinChartTokens(tokens, true, getComputedStyle(root).fontFamily);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', tokens.bg);
  styleSystemBars(base.mode, chart.background!);
  return createTheme(base, { id: base.id, label: base.label, ui: uiTokens(base, tokens), chart });
}

export const themeStore = new Store<{ theme: MeridianTheme }>({ theme: meridianDark });

// Keeps the page and the chart theme in step with the saved look and the phone's light or dark setting.
export function startTheming(): void {
  const dark = window.matchMedia('(prefers-color-scheme: dark)');
  const lookKey = () => `${prefs.get().skin} ${prefs.get().up}`;
  const update = () => themeStore.set({ theme: applyLook(prefs.get(), dark.matches) });
  let applied = lookKey();
  prefs.subscribe(() => {
    if (lookKey() === applied) return;
    applied = lookKey();
    update();
  });
  dark.addEventListener('change', update);
  update();
  // The chart draws its text on a canvas, which does not redraw when the bundled font arrives.
  void document.fonts.ready.then(update);
}
