import type { MeridianChart, MeridianIndicator, SerializedDrawing } from '@meridian/charts';
import { useEffect, useState } from 'react';

export interface CrosshairPrice {
  readonly y: number;
  readonly price: number;
}

// The price under the crosshair and its height in the chart's box; null while there is none.
export function useCrosshair(chart: MeridianChart): CrosshairPrice | null {
  const [crosshair, setCrosshair] = useState<CrosshairPrice | null>(null);
  useEffect(() => {
    let price: number | null = null;
    const place = () => {
      const y = price === null ? null : chart.priceToY(price);
      setCrosshair((held) => price === null || y === null ? null : held?.price === price && held.y === y ? held : { y, price });
    };
    const stops = [
      chart.onHover((hover) => {
        price = hover.time === null ? null : hover.price;
        place();
      }),
      chart.onPaint(place),
    ];
    return () => stops.forEach((stop) => stop());
  }, [chart]);
  return crosshair;
}

export function useIndicators(chart: MeridianChart): readonly MeridianIndicator[] {
  const [indicators, setIndicators] = useState(() => chart.indicators());
  useEffect(() => {
    const read = () => setIndicators(chart.indicators());
    read();
    return chart.onIndicatorsChange(read);
  }, [chart]);
  return indicators;
}

export interface ChartDrawings {
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly selectedId: string | null;
  readonly drawings: readonly SerializedDrawing[];
}

export function useChartDrawings(chart: MeridianChart): ChartDrawings {
  const read = (): ChartDrawings => ({ canUndo: chart.canUndo(), canRedo: chart.canRedo(), selectedId: chart.selectedDrawing(), drawings: chart.drawings() });
  const [state, setState] = useState(read);
  useEffect(() => {
    const update = () => setState(read());
    update();
    const stops = [chart.onDrawingsChange(update), chart.onSelectionChange(update), chart.onIndicatorsChange(update)];
    return () => stops.forEach((stop) => stop());
  }, [chart]);
  return state;
}

// The host replacing the drawings is told as a change of selection, not of drawings.
export function useDrawingCount(chart: MeridianChart | null): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!chart) return;
    const read = () => setCount(chart.drawings().length);
    read();
    const stops = [chart.onDrawingsChange(read), chart.onSelectionChange(read)];
    return () => stops.forEach((stop) => stop());
  }, [chart]);
  return count;
}
