import type { MeridianChartTokens, ThemePatch } from '@meridian/charts/themes';

const chartTokenKeys: readonly (keyof MeridianChartTokens)[] = ['background', 'backgroundGradient', 'text', 'grid', 'border', 'up', 'down', 'line', 'crosshair', 'askLine'];

const isHex = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

// Imported themes from storage; anything that no longer reads is dropped.
export function restoreThemePatches(value: unknown): ThemePatch[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.flatMap((item): ThemePatch[] => {
    if (item === null || typeof item !== 'object') return [];
    const patch = item as Record<string, unknown>;
    if (typeof patch.id !== 'string' || !patch.id.startsWith('tradingview-') || seen.has(patch.id)) return [];
    if (typeof patch.label !== 'string' || !patch.label || (patch.mode !== 'dark' && patch.mode !== 'light')) return [];
    const chart = patch.chart !== null && typeof patch.chart === 'object' ? patch.chart as Record<string, unknown> : {};
    seen.add(patch.id);
    const tokens = Object.fromEntries(chartTokenKeys.filter((key) => isHex(chart[key])).map((key) => [key, chart[key] as string]));
    return [{ id: patch.id, label: patch.label, mode: patch.mode, chart: tokens }];
  });
}
