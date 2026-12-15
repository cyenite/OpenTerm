import { toolGroups, type MeridianChart, type MeridianDrawingTools } from '@meridian/charts';
import { useEffect, useState } from 'react';
import { quickTools } from '../drawings';
import { SwitchRow, Segmented } from './Controls';
import { Icon } from './Icon';
import { Sheet } from './Sheet';

interface DrawToolsSheetProps {
  readonly chart: MeridianChart;
  readonly onClose: () => void;
}

type Magnet = MeridianDrawingTools['magnet'];

const magnets: readonly { key: Magnet; label: string }[] = [
  { key: 'off', label: 'Off' },
  { key: 'weak', label: 'Weak' },
  { key: 'strong', label: 'Strong' },
];

// The whole drawing catalogue, by group, and how drawings behave on this chart.
export function DrawToolsSheet({ chart, onClose }: DrawToolsSheetProps) {
  const [tools, setTools] = useState(() => chart.drawingTools());
  const [count, setCount] = useState(() => chart.drawings().length);

  useEffect(() => {
    const stopTools = chart.onDrawingToolsChange(setTools);
    const stopDrawings = chart.onDrawingsChange(() => setCount(chart.drawings().length));
    return () => {
      stopTools();
      stopDrawings();
    };
  }, [chart]);

  const arm = (type: string) => {
    chart.setTool(type);
    onClose();
  };

  return (
    <Sheet title="Drawing tools" isTall onClose={onClose}>
      <section className="sheet-section">
        <h3>Magnet</h3>
        <Segmented label="Magnet" value={tools.magnet} options={magnets} onChange={(magnet) => chart.setDrawingTools({ magnet })} />
        <p className="sheet-hint draw-note">Snaps anchors to the nearest open, high, low or close.</p>
        <div className="group-card">
          <SwitchRow label="Keep drawing" detail="The tool stays armed after each drawing" isOn={tools.isStayMode} onChange={(isStayMode) => chart.setDrawingTools({ isStayMode })} />
          <SwitchRow label="Lock drawings" detail="Drawings can't be moved by mistake" isOn={tools.isLocked} onChange={(isLocked) => chart.setDrawingTools({ isLocked })} />
          <SwitchRow label="Hide drawings" isOn={tools.isHidden} onChange={(isHidden) => chart.setDrawingTools({ isHidden })} />
        </div>
      </section>
      {toolGroups.map((group) => group.sections.map((section) => (
        <section key={`${group.id}-${section.title}`} className="sheet-section">
          <h3>{section.title}</h3>
          <div className="tool-grid">
            {section.tools.map((info) => {
              const icon = quickTools.find((quick) => quick.type === info.type)?.icon ?? 'pencil';
              return (
                <button key={info.type} className={info.type === tools.tool ? 'tool-tile tap is-sel' : 'tool-tile tap'} onClick={() => arm(info.type)}>
                  <Icon name={icon} size={18} />
                  <span>{info.label}</span>
                </button>
              );
            })}
          </div>
        </section>
      )))}
      <button className="danger-row tap" disabled={!count} onClick={() => chart.removeAllDrawings()}>
        <Icon name="trash" />
        {count ? `Remove ${count === 1 ? 'the drawing' : `all ${count} drawings`} on this market` : 'No drawings on this market'}
      </button>
    </Sheet>
  );
}
