import { drawingToolInfo, type SerializedDrawing } from '@meridian/charts';
import { Store } from '../../src/lib/store';

type DrawingsBySymbol = Readonly<Record<string, readonly SerializedDrawing[]>>;

interface DrawingsState {
  readonly bySymbol: DrawingsBySymbol;
  // Counts the times sync replaced the drawings, so a chart knows to show them again.
  readonly revision: number;
}

const KEY = 'openterm-charts.drawings';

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
export const drawings = new Store<DrawingsState>({ bySymbol: load(), revision: 0 });

drawings.subscribe(() => localStorage.setItem(KEY, JSON.stringify(drawings.get().bySymbol)));

export function saveDrawings(symbol: string, list: readonly SerializedDrawing[]): void {
  const { [symbol]: previous, ...others } = drawings.get().bySymbol;
  if (!previous?.length && !list.length) return;
  drawings.set({ bySymbol: list.length ? { ...others, [symbol]: list } : others });
}

export function replaceDrawings(bySymbol: DrawingsBySymbol): void {
  drawings.set((state) => ({ bySymbol, revision: state.revision + 1 }));
}

const FAVORITES_KEY = 'openterm-charts.draw-favorites';

const defaultFavorites: readonly string[] = ['trend-line', 'horizontal-line', 'ray', 'fib-retracement', 'rectangle', 'long-position', 'short-position', 'text', 'date-price-range', 'brush'];

function loadFavorites(): readonly string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(FAVORITES_KEY) ?? 'null') as unknown;
    return Array.isArray(raw) ? raw.filter((type): type is string => typeof type === 'string' && drawingToolInfo.has(type)) : defaultFavorites;
  } catch {
    return defaultFavorites;
  }
}

// The starred tools, in the order they were starred: the drawing bar shows these.
export const favoriteTools = new Store<{ readonly types: readonly string[] }>({ types: loadFavorites() });

favoriteTools.subscribe(() => localStorage.setItem(FAVORITES_KEY, JSON.stringify(favoriteTools.get().types)));

export function toggleFavoriteTool(type: string): void {
  const { types } = favoriteTools.get();
  favoriteTools.set({ types: types.includes(type) ? types.filter((each) => each !== type) : [...types, type] });
}
