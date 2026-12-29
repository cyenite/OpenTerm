import { drawingToolInfo, toolGroups, type HoldAction, type MeridianChart } from '@meridian/charts';
import { useState } from 'react';
import { useStore } from '../../../src/lib/store';
import { changeDrawingTools, useDrawingTools } from '../drawing-tools';
import { favoriteTools } from '../drawings';
import { prefs } from '../prefs';
import { useChartDrawings } from '../use-chart';
import { groupLabels, nextMagnet } from './DrawControls';
import { Icon } from './Icon';
import { ToolIcon } from './ToolIcon';

interface DrawDockProps {
  readonly chart: MeridianChart;
  readonly holdAction: HoldAction;
  readonly onDone: () => void;
  readonly onAllTools: () => void;
}

type Shelf = 'favorites' | 'groups' | (string & {});

// The drawing tools over the chart's controls. It opens on the starred tools; the first button
// swaps them for the groups, and a group opens in place. Undo and delete stay at hand. A tool stays
// armed until its drawing is placed or it is tapped again.
export function DrawDock({ chart, holdAction, onAllTools, onDone }: DrawDockProps) {
  const tools = useDrawingTools(chart);
  const { canUndo, selectedId, drawings } = useChartDrawings(chart);
  const favorites = useStore(favoriteTools, (state) => state.types);
  const [shelf, setShelf] = useState<Shelf>(favorites.length ? 'favorites' : 'groups');
  const group = toolGroups.find((candidate) => candidate.id === shelf);
  const armedGroup = tools.tool ? drawingToolInfo.get(tools.tool)?.groupId : undefined;
  const selected = drawings.find((drawing) => drawing.id === selectedId);
  const magnet = nextMagnet(tools.magnet);
  // A tool armed from the whole catalogue shows first, so it can be put away here.
  const starred = [...new Set([...(tools.tool ? [tools.tool] : []), ...favorites])].map((type) => drawingToolInfo.get(type)).filter((info): info is NonNullable<typeof info> => !!info);
  const shown = group ? group.sections.flatMap((section) => section.tools) : shelf === 'favorites' ? starred : null;

  return (
    <div className="draw-dock">
      <button className="dock-shelf tap" aria-label={shown ? 'Tool groups' : 'Starred tools'} onClick={() => setShelf(shown ? 'groups' : 'favorites')}>
        <Icon name={group ? 'chevl' : shown ? 'layout' : 'star'} size={18} />
      </button>
      <div className="dock-tools" key={shelf}>
        {shown ? shown.map((info) => (
          <DockItem key={info.type} icon={info.type} label={info.label} isOn={info.type === tools.tool} onPress={() => chart.setTool(info.type === tools.tool ? null : info.type)} />
        )) : (
          <>
            {toolGroups.map((candidate) => <DockItem key={candidate.id} icon={`group-${candidate.id}`} label={groupLabels[candidate.id] ?? candidate.label} isOn={armedGroup === candidate.id} hasLabel onPress={() => setShelf(candidate.id)} />)}
            <span className="chip-rule" aria-hidden="true" />
            <DockItem icon={magnet.current.icon} label={magnet.current.name} title={`${magnet.current.label}. Tap for ${magnet.next.label.toLowerCase()}`} isOn={tools.magnet !== 'off'} hasLabel onPress={() => changeDrawingTools(chart, { magnet: magnet.next.key })} />
            <DockItem icon="trend-line" label="Hold to draw" title="Holding a finger on the chart draws a line" isOn={holdAction === 'line'} hasLabel onPress={() => prefs.set({ holdAction: holdAction === 'line' ? 'crosshair' : 'line' })} />
            <DockItem icon="favorite" label="All tools" hasLabel onPress={onAllTools} />
          </>
        )}
      </div>
      {selected && !selected.locked
        ? <button className="dock-act is-danger tap" aria-label="Delete the drawing" onClick={() => chart.removeDrawing(selected.id)}><Icon name="trash" size={18} /></button>
        : <button className="dock-act tap" aria-label="Undo" disabled={!canUndo} onClick={() => chart.undo()}><Icon name="undo" size={18} /></button>}
      <button className="draw-done tap" onClick={onDone}>Done</button>
    </div>
  );
}

interface DockItemProps {
  readonly icon: string;
  readonly label: string;
  readonly title?: string;
  readonly isOn?: boolean;
  readonly hasLabel?: boolean;
  readonly onPress: () => void;
}

function DockItem({ icon, label, title = label, isOn = false, hasLabel = false, onPress }: DockItemProps) {
  return (
    <button className={['dock-item', 'tap', isOn ? 'is-on' : '', hasLabel ? 'has-label' : ''].filter(Boolean).join(' ')} aria-label={title} aria-pressed={isOn} onClick={onPress}>
      <ToolIcon name={icon} size={hasLabel ? 22 : 28} />
      {hasLabel && <span>{label}</span>}
    </button>
  );
}
