import { createTheme, meridianDark, meridianLight, type MeridianChartTokens, type MeridianTheme } from '@meridian/charts/themes';
import { lookSignature, skinOf, type Look } from './look';
import { guardedAccent, mix, over, parseColor, readableOn, toHex, withAlpha, type Rgba } from './look-color';
import { readTokens, skinChartTokens, uiTokens, type Tokens } from './theme-tokens';

// How a theme and the appearance choices reach an element and a chart engine. It reads no store, so
// the phone app paints a desktop chart's theme the way the desktop does.

const white: Rgba = { r: 255, g: 255, b: 255, a: 1 };
const black: Rgba = { r: 0, g: 0, b: 0, a: 1 };

// Inline variables this module may set on a surface, so a change of theme can clear the old ones.
const groundNames = ['--bg', '--glass', '--menu', '--solid', '--ring', '--thumb', '--label', '--label2'] as const;
const accentNames = ['--accent', '--accent-ink', '--accent-soft'] as const;
// Signal text is tuned for the two families' own grounds. On a derived theme's grounds each is
// checked and, where it falls short of 4.5:1, moved just far enough.
const signalNames = ['up-t', 'down-t', 'orange-t', 'accent-ink'] as const;

function color(value: string, fallback: Rgba): Rgba {
  return parseColor(value) ?? fallback;
}

function isOwnChrome(theme: MeridianTheme): boolean {
  return theme.ui.chrome !== meridianDark.ui.chrome && theme.ui.chrome !== meridianLight.ui.chrome;
}

// Grounds and neutrals for a theme the design system does not specify: the remaining application
// themes, a chart-only theme and a theme imported from TradingView. Everything else comes from the
// theme's family (dark or light) in the token stylesheet.
function derivedGrounds(theme: MeridianTheme): Record<(typeof groundNames)[number], string> {
  const isDark = theme.mode === 'dark';
  const bg = color(theme.chart.background, isDark ? black : white);
  const hasChrome = isOwnChrome(theme);
  const solid = hasChrome ? color(theme.ui.chrome, bg) : mix(bg, isDark ? white : black, isDark ? 0.07 : 0.04);
  const menu = hasChrome ? color(theme.ui.surfaceRaised, bg) : mix(bg, white, isDark ? 0.11 : 0.6);
  const glass = { ...solid, a: isDark ? 0.66 : 0.74 };
  const grounds = [bg, over(glass, bg), menu];
  return {
    '--bg': toHex(bg),
    '--glass': withAlpha(solid, glass.a),
    '--menu': toHex(menu),
    '--solid': toHex(solid),
    '--ring': toHex(mix(bg, isDark ? white : black, isDark ? 0.09 : 0.07)),
    '--thumb': isDark ? toHex(mix(menu, white, 0.22)) : '#FFFFFF',
    '--label': toHex(readableOn(color(theme.ui.text, isDark ? white : black), grounds, 7)),
    // 5.6:1 on the plain grounds keeps captions at 4.5:1 on a card or a fill over them as well.
    '--label2': toHex(readableOn(color(theme.ui.muted, isDark ? white : black), grounds, 5.6)),
  };
}

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// Puts a theme and the appearance choices on an element: the root for the application, a chart's
// container for a chart with a theme of its own. Every token below it then resolves to that theme.
// A preview (a theme's thumbnail) shows no signal text, so it skips the check that reads styles back.
export function applySurface(element: HTMLElement, theme: MeridianTheme, look: Look, isPreview = false): void {
  const skin = skinOf(theme.id);
  element.classList.add('a5');
  const attributes: Record<string, string> = {
    theme: skin ?? theme.mode,
    skin: theme.id,
    up: look.up,
    accent: look.hue === null ? look.accent : 'custom',
    corners: look.corners,
    glass: look.isSolid ? 'solid' : 'glass',
    font: look.font,
    grid: look.hasGrid ? 'on' : 'off',
    motion: look.motion === 'reduced' || look.motion === 'system' && prefersReducedMotion() ? 'reduced' : 'full',
  };
  for (const [name, value] of Object.entries(attributes)) if (element.dataset[name] !== value) element.dataset[name] = value;
  const grounds = skin ? null : derivedGrounds(theme);
  for (const name of groundNames) {
    if (grounds) element.style.setProperty(name, grounds[name]);
    else element.style.removeProperty(name);
  }
  for (const name of accentNames) element.style.removeProperty(name);
  for (const name of signalNames) element.style.removeProperty(`--${name}`);
  const hasSignalCheck = !!grounds && !isPreview;
  if (look.hue !== null || hasSignalCheck) {
    const tokens = readTokens(element);
    const bg = color(tokens.bg, theme.mode === 'dark' ? black : white);
    const glass = over(color(tokens.glass, bg), bg);
    const menu = color(tokens.menu, bg);
    const card = color(tokens.card, bg);
    if (look.hue !== null) {
      const accent = guardedAccent(look.hue, theme.mode, [bg, glass, menu, over(card, bg)]);
      element.style.setProperty('--accent', accent.accent);
      element.style.setProperty('--accent-ink', accent.accentInk);
      element.style.setProperty('--accent-soft', accent.accentSoft);
    }
    if (hasSignalCheck) {
      const surfaces = [bg, glass, menu, over(card, glass)];
      for (const name of signalNames) {
        const written = name === 'accent-ink' && look.hue !== null ? null : parseColor(tokens[name]);
        if (!written) continue;
        const readable = readableOn(written, surfaces);
        if (toHex(readable) !== toHex(written)) element.style.setProperty(`--${name}`, toHex(readable));
      }
    }
  }
  element.style.colorScheme = theme.mode;
}

const surfaceAttributes = ['theme', 'skin', 'up', 'accent', 'corners', 'glass', 'font', 'grid', 'motion'] as const;

// Takes a surface's own theme away again, so it follows the surface above it.
export function clearSurface(element: HTMLElement): void {
  if (!element.dataset.skin) return;
  for (const name of surfaceAttributes) delete element.dataset[name];
  for (const name of [...groundNames, ...accentNames]) element.style.removeProperty(name);
  for (const name of signalNames) element.style.removeProperty(`--${name}`);
  element.style.removeProperty('color-scheme');
  element.classList.remove('a5');
}

function chartTokens(theme: MeridianTheme, tokens: Tokens, look: Look, fontFamily: string, hasOwnCandles: boolean): Partial<MeridianChartTokens> {
  const hidden = look.hasGrid ? {} : { grid: 'rgba(0,0,0,0)' };
  if (hasOwnCandles) return { fontFamily, ...hidden };
  if (!skinOf(theme.id)) return { up: tokens.up, down: tokens.down, askLine: tokens.down, fontFamily, ...hidden };
  return skinChartTokens(tokens, look.hasGrid, fontFamily);
}

let probe: HTMLElement | null = null;
const cache = new Map<string, MeridianTheme>();

// The registry's theme with the tokens it resolves to: what a chart engine paints with and what
// the chart package's own controls read. Tokens are read from a hidden element carrying the theme,
// so the stylesheet stays the one place the eight specified themes are written down.
export function surfaceTheme(theme: MeridianTheme, look: Look, hasOwnCandles: boolean): MeridianTheme {
  const key = `${theme.id} ${lookSignature(look)} ${look.font} ${theme.chart.background} ${theme.chart.up}`;
  const cached = cache.get(key);
  if (cached) return cached;
  if (!probe) {
    probe = document.createElement('div');
    probe.className = 'a5';
    probe.hidden = true;
    document.documentElement.append(probe);
  }
  applySurface(probe, theme, look);
  const tokens = readTokens(probe);
  if (!tokens.bg) return theme;
  const built = createTheme(theme, { id: theme.id, label: theme.label, ui: uiTokens(theme, tokens), chart: chartTokens(theme, tokens, look, getComputedStyle(probe).fontFamily, hasOwnCandles), isChartOnly: theme.isChartOnly });
  if (cache.size > 64) cache.clear();
  cache.set(key, built);
  return built;
}

// Built themes hold the font as it was read, so they are built again once a bundled font arrives,
// and when a theme is imported anew under the same id.
export const forgetSurfaceThemes = (): void => cache.clear();
