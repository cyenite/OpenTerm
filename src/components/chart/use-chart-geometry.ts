import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MeridianChart } from '@meridian/charts';

export interface PlotSize {
  readonly left: number;
  readonly width: number;
  readonly height: number;
}

export interface ChartGeometry<T> extends PlotSize {
  readonly placed: T;
}

// Where a host overlay's marks sit on a chart: measured again when the chart paints, which covers
// scrolling, zooming, autoscale and resizing, and when the overlay itself renders with other marks,
// such as a line being dragged. Only a changed result renders the overlay again.
export function useChartGeometry<T>(chart: MeridianChart | null, empty: T, place: (chart: MeridianChart, plot: PlotSize) => T): ChartGeometry<T> {
  const [geometry, setGeometry] = useState<ChartGeometry<T>>({ left: 0, width: 0, height: 0, placed: empty });
  const placeRef = useRef(place);
  const last = useRef('');
  const measure = useRef(() => {});
  placeRef.current = place;
  measure.current = () => {
    if (!chart) return;
    const { left, width, height } = chart.plotBox();
    const next = { left, width, height, placed: placeRef.current(chart, { left, width, height }) };
    const key = JSON.stringify(next);
    if (key === last.current) return;
    last.current = key;
    setGeometry(next);
  };
  useEffect(() => chart?.onPaint(() => measure.current()), [chart]);
  // Before the browser paints, so changed marks and their places appear together.
  useLayoutEffect(() => measure.current());
  return geometry;
}
