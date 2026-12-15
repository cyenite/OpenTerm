import { drawingToolInfo, type MeridianChart } from '@meridian/charts';
import { useEffect, useState } from 'react';
import { quickTools } from '../drawings';
import { Icon } from './Icon';

interface DrawBarProps {
  readonly chart: MeridianChart;
  readonly onAllTools: () => void;
  readonly onDone: () => void;
}

// Takes the tool row's place while drawing: the common tools, every other tool behind All, undo,
// and Done. A tool stays armed until its drawing is placed, or until it is tapped again.
export function DrawBar({ chart, onAllTools, onDone }: DrawBarProps) {
  const [tool, setTool] = useState<string | null>(() => chart.drawingTools().tool);
  const [canUndo, setCanUndo] = useState(() => chart.canUndo());

  useEffect(() => {
    const stopTool = chart.onDrawingToolsChange((tools) => setTool(tools.tool));
    const stopDrawings = chart.onDrawingsChange(() => setCanUndo(chart.canUndo()));
    return () => {
      stopTool();
      stopDrawings();
    };
  }, [chart]);

  const isQuick = quickTools.some((quick) => quick.type === tool);
  const armed = tool ? drawingToolInfo.get(tool)?.label ?? quickTools.find((quick) => quick.type === tool)?.label ?? tool : null;

  return (
    <div className="draw-bar">
      <p className={armed ? 'draw-hint is-shown' : 'draw-hint'} aria-live="polite">{armed ? `Drag on the chart to place ${armed.toLowerCase()}` : 'Pick a tool, then drag on the chart'}</p>
      <div className="draw-row">
        <button className={tool && !isQuick ? 'draw-tool tap is-active' : 'draw-tool tap'} onClick={onAllTools}>
          <span className="dock-glyph"><Icon name="layout" size={20} /></span>
          <span className="dock-label">All tools</span>
        </button>
        <div className="draw-quick">
          {quickTools.map((quick) => (
            <button key={quick.type} className={quick.type === tool ? 'draw-tool tap is-active' : 'draw-tool tap'} aria-pressed={quick.type === tool} onClick={() => chart.setTool(quick.type === tool ? null : quick.type)}>
              <span className="dock-glyph"><Icon name={quick.icon} size={20} /></span>
              <span className="dock-label">{quick.label}</span>
            </button>
          ))}
        </div>
        <button className="draw-tool tap" aria-label="Undo" disabled={!canUndo} onClick={() => chart.undo()}>
          <span className="dock-glyph"><Icon name="undo" size={20} /></span>
          <span className="dock-label">Undo</span>
        </button>
        <button className="draw-done tap" onClick={onDone}>Done</button>
      </div>
    </div>
  );
}
