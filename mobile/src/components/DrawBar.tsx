import { drawingToolInfo, type MeridianChart } from '@meridian/charts';
import { useEffect, useState } from 'react';
import { useStore } from '../../../src/lib/store';
import { favoriteTools } from '../drawings';
import { DrawToggle, MagnetButton } from './DrawControls';
import { Icon } from './Icon';
import { ToolIcon } from './ToolIcon';

interface DrawBarProps {
  readonly chart: MeridianChart;
  readonly onAllTools: () => void;
  readonly onDone: () => void;
}

// Takes the tool row's place while drawing: the starred tools as icons, the whole catalogue
// behind the first button, and Done, with the magnet and undo beside the hint. A tool stays
// armed until its drawing is placed, or until it is tapped again.
export function DrawBar({ chart, onAllTools, onDone }: DrawBarProps) {
  const [tools, setTools] = useState(() => chart.drawingTools());
  const [canUndo, setCanUndo] = useState(() => chart.canUndo());
  const favorites = useStore(favoriteTools, (state) => state.types);

  useEffect(() => {
    const stopTools = chart.onDrawingToolsChange(setTools);
    const stopDrawings = chart.onDrawingsChange(() => setCanUndo(chart.canUndo()));
    return () => {
      stopTools();
      stopDrawings();
    };
  }, [chart]);

  const armed = tools.tool ? drawingToolInfo.get(tools.tool) : undefined;
  const isOffBar = !!tools.tool && !favorites.includes(tools.tool);
  const shown = isOffBar && tools.tool ? [tools.tool, ...favorites] : favorites;

  return (
    <div className="draw-bar">
      <div className="draw-head">
        <p className="draw-hint" aria-live="polite">
          {armed ? <><b>{armed.label}</b> Tap or drag on the chart</> : 'Pick a tool, then tap or drag on the chart'}
        </p>
        <MagnetButton chart={chart} magnet={tools.magnet} />
        <DrawToggle icon="undo" title="Undo" isDisabled={!canUndo} onPress={() => chart.undo()} />
      </div>
      <div className="draw-row">
        <button className="draw-all tap" aria-label="All drawing tools" onClick={onAllTools}>
          <Icon name="layout" size={20} />
        </button>
        <div className="draw-quick">
          {shown.map((type) => (
            <button
              key={type}
              className={type === tools.tool ? 'draw-pick tap is-active' : 'draw-pick tap'}
              aria-label={drawingToolInfo.get(type)?.label ?? type}
              aria-pressed={type === tools.tool}
              onClick={() => chart.setTool(type === tools.tool ? null : type)}
            >
              <ToolIcon name={type} />
            </button>
          ))}
        </div>
        <button className="draw-done tap" onClick={onDone}>Done</button>
      </div>
    </div>
  );
}
