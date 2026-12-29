import type { HoldAction, MeridianChart } from '@meridian/charts';
import { useEffect } from 'react';
import { useCrosshair } from '../use-chart';
import { DrawHint } from './DrawHint';
import { Icon } from './Icon';

interface ChartOverlayProps {
  readonly chart: MeridianChart;
  readonly canAlert: boolean;
  readonly isExpanded: boolean;
  readonly holdAction: HoldAction;
  readonly onAlert: (price: number) => void;
  readonly onShrink: () => void;
}

// What sits on the chart without being drawn by it: how to use the tool in hand, an alert at the
// crosshair's price and the way out of the full screen.
export function ChartOverlay({ chart, canAlert, isExpanded, holdAction, onAlert, onShrink }: ChartOverlayProps) {
  const crosshair = useCrosshair(chart);

  useEffect(() => chart.setHoldAction(holdAction), [chart, holdAction]);

  return (
    <div className="chart-overlay">
      <DrawHint chart={chart} holdAction={holdAction} />
      {crosshair && canAlert && (
        <button className="crosshair-alert tap" style={{ top: crosshair.y }} aria-label="Set an alert at this price" onClick={() => onAlert(crosshair.price)}><Icon name="bell" size={15} />Alert</button>
      )}
      {isExpanded && <button className="round-button is-shrink tap" aria-label="Leave full screen" onClick={onShrink}><Icon name="shrink" size={17} /></button>}
    </div>
  );
}
