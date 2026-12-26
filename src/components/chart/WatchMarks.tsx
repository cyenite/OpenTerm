import { useMemo } from 'react';
import type { MeridianChart } from '@meridian/charts';
import { replay } from '../../lib/replay-session';
import { useStore } from '../../lib/store';
import { watchedLevels, watchStore } from '../../lib/watch/run-watches';
import { workspace } from '../../lib/workspace';
import { useChartGeometry } from './use-chart-geometry';

interface WatchMarksProps {
  symbol: string;
  controller: MeridianChart | null;
}

const noHeights: readonly (number | null)[] = [];

// The levels the agent's watches wait on (its labelled zones and levels, and the prices its conditions
// read, such as the Asian high), tagged at the chart's right edge with the watch they belong to.
export function WatchMarks({ symbol, controller }: WatchMarksProps) {
  const watches = useStore(watchStore, (state) => state.watches);
  const charts = useStore(workspace, (state) => state.charts);
  const clock = useStore(replay, (state) => state.session?.time ?? null);
  const levels = useMemo(() => watchedLevels(watches, symbol), [watches, symbol, charts, clock]);
  const { left, width, height, placed } = useChartGeometry(controller, noHeights, (chart) => levels.map((level) => chart.priceToY(level.price)));
  const shown = levels.flatMap((level, index) => {
    const y = placed[index];
    return y === null || y === undefined || y < 0 || y > height ? [] : [{ ...level, y }];
  });
  if (!shown.length) return null;
  return (
    <div className="watch-marks" style={{ left, width, height }} aria-hidden="true">
      {shown.map((level) => (
        <div key={level.key} className="watch-mark" style={{ top: level.y }}>
          <span className="watch-mark-line" />
          <span className="watch-mark-tag">{level.label}</span>
        </div>
      ))}
    </div>
  );
}
