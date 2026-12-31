import { drawingToolInfo, toolGroups, type MeridianChart, type ToolInfo } from '@meridian/charts';
import { useState } from 'react';
import { useStore } from '../../../src/lib/store';
import { changeDrawingTools, useDrawingTools } from '../drawing-tools';
import { favoriteTools, toggleFavoriteTool } from '../drawings';
import { useChartDrawings } from '../use-chart';
import { DrawToggle, groupLabels, MagnetButton } from './DrawControls';
import { Sheet } from './Sheet';
import { FavoriteStar } from './FavoriteStar';
import { ToolIcon } from './ToolIcon';

interface DrawToolsSheetProps {
  readonly chart: MeridianChart;
  // Drawings that come from the desktop's workspaces.
  readonly sharedIds: ReadonlySet<string>;
  readonly onClose: () => void;
}

const FAVORITES = 'favorites';

// The whole drawing catalogue, a group at a time, with stars for the drawing bar, and how
// drawings behave on this chart.
export function DrawToolsSheet({ chart, sharedIds, onClose }: DrawToolsSheetProps) {
  const tools = useDrawingTools(chart);
  const { drawings } = useChartDrawings(chart);
  const [isClearing, setIsClearing] = useState(false);
  const favorites = useStore(favoriteTools, (state) => state.types);
  const [groupId, setGroupId] = useState(() => (tools.tool ? drawingToolInfo.get(tools.tool)?.groupId : undefined) ?? FAVORITES);

  const sharedCount = drawings.filter((drawing) => sharedIds.has(drawing.id)).length;

  const clear = () => {
    chart.removeAllDrawings();
    setIsClearing(false);
  };

  const arm = (type: string) => {
    chart.setTool(type);
    onClose();
  };

  const group = toolGroups.find((each) => each.id === groupId);
  const starred = favorites.map((type) => drawingToolInfo.get(type)).filter((info): info is NonNullable<typeof info> => !!info);

  return (
    <Sheet title="Drawing tools" isTall onClose={onClose}>
      <div className="draw-controls">
        <MagnetButton chart={chart} magnet={tools.magnet} hasLabel />
        <DrawToggle icon="stay-in-drawing-mode" label="Stay" title="Keep the tool armed after each drawing" isOn={tools.isStayMode} onPress={() => changeDrawingTools(chart, { isStayMode: !tools.isStayMode })} />
        <DrawToggle icon={tools.isLocked ? 'lock' : 'unlock'} label={tools.isLocked ? 'Locked' : 'Lock'} title="Lock all drawings" isOn={tools.isLocked} onPress={() => changeDrawingTools(chart, { isLocked: !tools.isLocked })} />
        <DrawToggle icon={tools.isHidden ? 'eye-off' : 'eye'} label={tools.isHidden ? 'Hidden' : 'Hide'} title="Hide all drawings" isOn={tools.isHidden} onPress={() => changeDrawingTools(chart, { isHidden: !tools.isHidden })} />
        <DrawToggle icon="remove-all" label="Clear" title="Remove every drawing on this market" isDanger isDisabled={!drawings.length} onPress={() => sharedCount ? setIsClearing(true) : clear()} />
      </div>
      {isClearing && !!sharedCount && (
        <div className="notice list-confirm" role="alertdialog" aria-label="Remove every drawing on this market?">
          <p>{sharedCount === 1 ? 'One of these drawings is' : `${sharedCount} of these drawings are`} from your workspaces and will be removed from OpenTerm on your computer too.</p>
          <div className="list-actions">
            <button className="secondary-button tap" onClick={() => setIsClearing(false)}>Keep them</button>
            <button className="danger-button tap" onClick={clear}>Remove all</button>
          </div>
        </div>
      )}
      <div className="chips draw-groups" role="tablist" aria-label="Tool groups">
        <GroupChip id={FAVORITES} label="Favorites" icon="favorite" isOn={groupId === FAVORITES} onPick={setGroupId} />
        {toolGroups.map((each) => (
          <GroupChip key={each.id} id={each.id} label={groupLabels[each.id] ?? each.label} icon={`group-${each.id}`} isOn={groupId === each.id} onPick={setGroupId} />
        ))}
      </div>
      {group ? group.sections.map((section) => (
        <section key={section.title} className="tool-section">
          <h3>{section.title}</h3>
          <ToolList tools={section.tools} armed={tools.tool} favorites={favorites} onArm={arm} />
        </section>
      )) : (
        <section className="tool-section">
          {starred.length ? (
            <ToolList tools={starred} armed={tools.tool} favorites={favorites} onArm={arm} />
          ) : (
            <p className="sheet-hint">Star a tool in any group to keep it on the drawing bar.</p>
          )}
        </section>
      )}
    </Sheet>
  );
}

interface GroupChipProps {
  readonly id: string;
  readonly icon: string;
  readonly label: string;
  readonly isOn: boolean;
  readonly onPick: (id: string) => void;
}

function GroupChip({ id, icon, label, isOn, onPick }: GroupChipProps) {
  return (
    <button className={isOn ? 'chip group-chip tap is-on' : 'chip group-chip tap'} role="tab" aria-selected={isOn} onClick={() => onPick(id)}>
      <ToolIcon name={icon} size={20} />
      {label}
    </button>
  );
}

interface ToolListProps {
  readonly armed: string | null;
  readonly tools: readonly ToolInfo[];
  readonly favorites: readonly string[];
  readonly onArm: (type: string) => void;
}

function ToolList({ armed, tools, favorites, onArm }: ToolListProps) {
  return (
    <ul className="tool-list">
      {tools.map((info) => {
        const isStarred = favorites.includes(info.type);
        return (
          <li key={info.type} className={info.type === armed ? 'tool-row is-armed' : 'tool-row'}>
            <button className="tool-pick tap" onClick={() => onArm(info.type)}>
              <ToolIcon name={info.type} />
              <span>{info.label}</span>
            </button>
            <FavoriteStar isOn={isStarred} onLabel={`Remove ${info.label} from the drawing bar`} offLabel={`Add ${info.label} to the drawing bar`} onToggle={() => toggleFavoriteTool(info.type)} />
          </li>
        );
      })}
    </ul>
  );
}
