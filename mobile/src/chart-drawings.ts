import type { MeridianChart, SerializedDrawing } from '@meridian/charts';
import type { DrawingEdits } from './workspace-view';

type DrawingChart = Pick<MeridianChart, 'drawings' | 'setDrawings' | 'onDrawingsChange'>;

type Drawings = readonly SerializedDrawing[];

export interface ShownDrawings {
  readonly own: Drawings;
  // The workspaces' drawings.
  readonly shared: Drawings;
  // A workspace drawing removed here, which undo can bring back.
  readonly isRemoved: (id: string) => boolean;
  readonly saveOwn: (drawings: Drawings) => void;
  readonly saveShared: (edits: DrawingEdits) => void;
}

const textsOf = (drawings: Drawings) => new Map(drawings.map((drawing) => [drawing.id, JSON.stringify(drawing)]));

function editsBetween(before: Drawings, after: Drawings): DrawingEdits {
  const texts = textsOf(before);
  const kept = new Set(after.map((drawing) => drawing.id));
  return {
    changed: after.filter((drawing) => texts.get(drawing.id) !== JSON.stringify(drawing)),
    removedIds: [...texts.keys()].filter((id) => !kept.has(id)),
  };
}

const isSame = (left: Drawings, right: Drawings) => {
  const texts = textsOf(left);
  return left.length === right.length && right.every((drawing) => texts.get(drawing.id) === JSON.stringify(drawing));
};

const hasEdits = ({ changed, removedIds }: DrawingEdits) => changed.length > 0 || removedIds.length > 0;

// Puts the phone's own drawings on the chart over the workspaces', and saves a change to either
// where that drawing is kept.
export function showDrawings(chart: DrawingChart, { own, shared, isRemoved, saveOwn, saveShared }: ShownDrawings): () => void {
  const ownIds = new Set(own.map((drawing) => drawing.id));
  const sharedIds = new Set(shared.map((drawing) => drawing.id).filter((id) => !ownIds.has(id)));
  const isShared = ({ id }: SerializedDrawing) => sharedIds.has(id) || (!ownIds.has(id) && isRemoved(id));
  const shown = [...shared.filter(isShared), ...own];
  // Saving an edit leads back here; replacing the drawings then would only disturb the one in hand.
  if (!isSame(chart.drawings(), shown)) chart.setDrawings(shown);
  // As the chart holds them: it leaves out a tool it does not know.
  let held: Drawings = chart.drawings().filter(isShared);
  return chart.onDrawingsChange(() => {
    const drawings = chart.drawings();
    const mine = drawings.filter((drawing) => !isShared(drawing));
    const theirs = drawings.filter(isShared);
    const edits = editsBetween(held, theirs);
    saveOwn(mine);
    if (!hasEdits(edits)) return;
    held = theirs;
    for (const { id } of theirs) sharedIds.add(id);
    saveShared(edits);
  });
}
