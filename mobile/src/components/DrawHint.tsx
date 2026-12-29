import { drawingToolInfo, toolPlacement, type HoldAction, type MeridianChart, type ToolPlacement } from '@meridian/charts';
import { useDrawingTools } from '../drawing-tools';

interface DrawHintProps {
  readonly chart: MeridianChart;
  readonly holdAction: HoldAction;
}

const hints: Readonly<Record<ToolPlacement, string>> = {
  path: 'Tap each point, double-tap to end',
  points: 'Tap to place, or drag to aim first',
  stroke: 'Draw with your finger',
};

// What to do with the tool in hand, over the chart while there is one.
export function DrawHint({ chart, holdAction }: DrawHintProps) {
  const { tool } = useDrawingTools(chart);
  const armed = tool ? drawingToolInfo.get(tool) : undefined;
  if (!armed) return null;
  // A held line arms its tool only while the finger draws it.
  if (holdAction === 'line' && tool === 'trend-line' && chart.activeAnchor()) return null;
  return <p className="draw-hint" role="status"><b>{armed.label}</b>{hints[toolPlacement(armed.type)]}</p>;
}
