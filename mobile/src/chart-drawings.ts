import type { MeridianChart, SerializedDrawing } from '@meridian/charts';

type DrawingChart = Pick<MeridianChart, 'drawings' | 'setDrawings' | 'onDrawingsChange'>;

// Puts the phone's own drawings on the chart over the open workspace's. Only the phone's own are
// handed to `save`; a workspace drawing unlocked, moved or removed here goes back to how it was.
export function showDrawings(chart: DrawingChart, own: readonly SerializedDrawing[], viewed: readonly SerializedDrawing[], save: (drawings: readonly SerializedDrawing[]) => void): () => void {
  const ownIds = new Set(own.map((drawing) => drawing.id));
  const viewedIds = new Set(viewed.map((drawing) => drawing.id).filter((id) => !ownIds.has(id)));
  const isViewed = (drawing: SerializedDrawing) => viewedIds.has(drawing.id);
  chart.setDrawings([...viewed.filter(isViewed), ...own]);
  // As the chart holds them: it leaves out a tool it does not know.
  const held = chart.drawings().filter(isViewed);
  const heldText = JSON.stringify(held);
  return chart.onDrawingsChange(() => {
    const drawings = chart.drawings();
    const mine = drawings.filter((drawing) => !isViewed(drawing));
    save(mine);
    if (JSON.stringify(drawings.filter(isViewed)) !== heldText) chart.setDrawings([...held, ...mine]);
  });
}
