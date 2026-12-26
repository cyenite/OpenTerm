import { useMemo } from 'react';
import type { MeridianChart } from '@meridian/charts';
import { replay } from '../../lib/replay-session';
import { useStore } from '../../lib/store';
import { watchedLines, watchStore } from '../../lib/watch/run-watches';
import { useChartGeometry } from './use-chart-geometry';

interface WatchLinesProps {
  symbol: string;
  controller: MeridianChart | null;
}

interface Placed {
  readonly y: number;
  readonly key: string;
  readonly name: string;
  readonly left: number;
  readonly right: number;
}

const LABEL_ROOM = 64;
const nothingPlaced: readonly Placed[] = [];

// Each trading day's value of the day levels the agent's watches have read (the Asian high and low,
// the previous day's high), from the bar it became known to the end of its day or the clock, so the
// range shows on days the agent was not woken.
export function WatchLines({ symbol, controller }: WatchLinesProps) {
  const levels = useStore(watchStore, (state) => state.levels);
  const clock = useStore(replay, (state) => state.session?.time ?? null);
  const lines = useMemo(() => watchedLines(symbol), [levels, symbol, clock]);
  const { left, width, height, placed } = useChartGeometry(controller, nothingPlaced, (chart, plot) => lines.flatMap((line): Placed[] => {
    const y = chart.priceToY(line.price);
    const from = chart.timeToX(line.from);
    const to = chart.timeToX(line.to);
    if (y === null || from === null || to === null || y < 0 || y > plot.height || to < 0 || from > plot.width) return [];
    return [{ y: Math.round(y) + 0.5, key: line.key, name: line.name, left: Math.round(Math.max(from, 0)), right: Math.round(Math.min(to, plot.width)) }];
  }));
  if (!placed.length) return null;
  return (
    <svg className="watch-lines" style={{ left, width, height }} aria-hidden="true">
      {placed.map((line) => (
        <g key={line.key} className="watch-line">
          <line x1={line.left} y1={line.y} x2={line.right} y2={line.y} />
          {line.right - line.left >= LABEL_ROOM && <text x={line.left + 4} y={line.y - 4}>{line.name}</text>}
        </g>
      ))}
    </svg>
  );
}
