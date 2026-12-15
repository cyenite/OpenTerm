import type { MeridianChartTokens, MeridianTheme, MeridianUiTokens } from '@meridian/charts/themes';
import { over, parseColor, toHex, type Rgba } from './look-color';

const white: Rgba = { r: 255, g: 255, b: 255, a: 1 };
const black: Rgba = { r: 0, g: 0, b: 0, a: 1 };

// The tokens a chart engine needs as plain colours, read back from the surface they resolve on.
const readNames = ['bg', 'glass', 'menu', 'solid', 'card', 'card-hi', 'sep', 'grid', 'label', 'label2', 'up', 'up-t', 'down', 'down-t', 'good', 'orange', 'orange-t', 'accent', 'accent-ink', 'accent-soft', 'on-accent', 'focus', 'menu-shadow', 'fill', 'knob', 'thumb', 'on-signal', 'on-accent-ink', 'radius-tag', 'radius-menu', 'radius-field', 'radius-control', 'rs'] as const;

type TokenName = (typeof readNames)[number];

export type Tokens = Record<TokenName, string>;

const color = (value: string, fallback: Rgba): Rgba => parseColor(value) ?? fallback;

export function readTokens(element: HTMLElement): Tokens {
  const style = getComputedStyle(element);
  return Object.fromEntries(readNames.map((name) => [name, style.getPropertyValue(`--${name}`).trim()])) as Tokens;
}

// A chart painted in one of the design system's own themes: every colour comes from its tokens.
export function skinChartTokens(tokens: Tokens, hasGrid: boolean, fontFamily: string): Partial<MeridianChartTokens> {
  const bg = color(tokens.bg, black);
  return {
    background: toHex(bg),
    text: tokens.label2,
    grid: hasGrid ? toHex(over(color(tokens.grid, bg), bg)) : 'rgba(0,0,0,0)',
    border: toHex(over(color(tokens.sep, bg), bg)),
    up: tokens.up,
    down: tokens.down,
    line: tokens['accent-ink'],
    crosshair: tokens.label2,
    askLine: tokens.down,
    fontFamily,
  };
}

// A design-system radius at the person's corner scale, as the chart package's controls take it.
const radius = (size: string, scale: string) => `${Math.round((parseFloat(size) || 0) * (Number(scale) || 1))}px`;

export function uiTokens(theme: MeridianTheme, tokens: Tokens): MeridianUiTokens {
  const solid = color(tokens.solid, theme.mode === 'dark' ? black : white);
  return {
    ...theme.ui,
    chrome: tokens.solid,
    chromeBlur: tokens.glass,
    surface: tokens.bg,
    surfaceAlt: toHex(over(color(tokens.card, solid), solid)),
    surfaceRaised: tokens.menu,
    border: tokens.sep,
    borderSoft: tokens.sep,
    text: tokens.label,
    muted: tokens.label2,
    accent: tokens.accent,
    accentText: tokens['on-accent'],
    accentSoft: tokens['accent-soft'],
    selection: tokens['card-hi'],
    hover: tokens.card,
    buy: tokens.up,
    sell: tokens.down,
    profit: tokens['up-t'],
    loss: tokens['down-t'],
    up: tokens['up-t'],
    down: tokens['down-t'],
    good: tokens.good,
    warn: tokens['orange-t'],
    bad: tokens['down-t'],
    switchOn: tokens.good,
    controlShadow: '0 0 0 0 transparent',
    shadow: tokens['menu-shadow'],
    focus: `0 0 0 2px ${tokens.focus}`,
    fill: tokens.fill,
    knob: tokens.knob,
    thumb: tokens.thumb,
    onSignal: tokens['on-signal'],
    accentInk: tokens['accent-ink'],
    focusColor: tokens.focus,
    onAccentInk: tokens['on-accent-ink'],
    radiusTag: radius(tokens['radius-tag'], tokens.rs),
    radiusMenu: radius(tokens['radius-menu'], tokens.rs),
    radiusField: radius(tokens['radius-field'], tokens.rs),
    radiusControl: radius(tokens['radius-control'], tokens.rs),
  };
}
