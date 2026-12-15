import type { SerializedDrawing } from '@meridian/charts';
import { Store } from '../../src/lib/store';
import type { IconName } from './components/Icon';

type DrawingsBySymbol = Readonly<Record<string, readonly SerializedDrawing[]>>;

interface DrawingsState {
  readonly bySymbol: DrawingsBySymbol;
}

const KEY = 'openterm-charts.drawings';

// The tools on the drawing bar, in its order; the rest of the catalogue is in the tools sheet.
export const quickTools: readonly { type: string; label: string; icon: IconName }[] = [
  { type: 'trend-line', label: 'Trend', icon: 'trend' },
  { type: 'horizontal-line', label: 'Horizontal', icon: 'hline' },
  { type: 'ray', label: 'Ray', icon: 'ray' },
  { type: 'fib-retracement', label: 'Fib', icon: 'fib' },
  { type: 'rectangle', label: 'Box', icon: 'rect' },
  { type: 'vertical-line', label: 'Vertical', icon: 'vline' },
  { type: 'arrow', label: 'Arrow', icon: 'arrow' },
  { type: 'text', label: 'Text', icon: 'text' },
  { type: 'date-price-range', label: 'Measure', icon: 'measure' },
];

function load(): DrawingsBySymbol {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as unknown;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    return Object.fromEntries(Object.entries(raw).filter(([, list]) => Array.isArray(list))) as DrawingsBySymbol;
  } catch {
    return {};
  }
}

// Each market keeps its own drawings, on this phone.
export const drawings = new Store<DrawingsState>({ bySymbol: load() });

drawings.subscribe(() => localStorage.setItem(KEY, JSON.stringify(drawings.get().bySymbol)));

export function saveDrawings(symbol: string, list: readonly SerializedDrawing[]): void {
  const { [symbol]: previous, ...others } = drawings.get().bySymbol;
  if (!previous?.length && !list.length) return;
  drawings.set({ bySymbol: list.length ? { ...others, [symbol]: list } : others });
}
