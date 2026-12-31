import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MeridianChart, SerializedDrawing } from '@meridian/charts';
import { showDrawings } from './chart-drawings';

const drawing = (id: string, type = 'trend-line'): SerializedDrawing => ({ id, type, paneId: 'price', anchors: [], style: {} as SerializedDrawing['style'], locked: false, visible: true, zIndex: 0, createdAt: 1 });

// Holds drawings as the engine does: copies, without the tools it does not know.
class FakeChart {
  private held: SerializedDrawing[] = [];
  private readonly listeners = new Set<() => void>();
  drawings = () => structuredClone(this.held);
  setDrawings = (drawings: readonly SerializedDrawing[]) => { this.held = structuredClone(drawings.filter((item) => item.type !== 'unknown') as SerializedDrawing[]); };
  onDrawingsChange = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  edit(change: (held: SerializedDrawing[]) => SerializedDrawing[]) { this.held = change(this.held); this.listeners.forEach((listener) => listener()); }
  ids = () => this.held.map((item) => item.id);
}

function shown(own: SerializedDrawing[], shared: SerializedDrawing[], removed: readonly string[] = []) {
  const chart = new FakeChart();
  const saves: string[][] = [];
  const edits: { changed: string[]; removedIds: readonly string[] }[] = [];
  const stop = showDrawings(chart as unknown as MeridianChart, {
    own, shared,
    isRemoved: (id) => removed.includes(id),
    saveOwn: (drawings) => saves.push(drawings.map((item) => item.id)),
    saveShared: ({ changed, removedIds }) => edits.push({ changed: changed.map((item) => item.id), removedIds }),
  });
  return { chart, edits, saves, stop };
}

test('only the phone\'s own drawings are saved as its own', () => {
  const { chart, edits, saves, stop } = shown([drawing('mine')], [drawing('desk')]);
  assert.deepEqual(chart.ids(), ['desk', 'mine']);
  chart.edit((held) => [...held, drawing('new')]);
  assert.deepEqual(saves, [['mine', 'new']]);
  assert.deepEqual(edits, []);
  assert.deepEqual(chart.ids(), ['desk', 'mine', 'new']);
  stop();
  chart.edit((held) => held.slice(1));
  assert.equal(saves.length, 1);
});

test('a workspace drawing changed or removed on the phone is saved to its workspace, once', () => {
  const { chart, edits, saves } = shown([drawing('mine')], [drawing('desk'), drawing('other'), drawing('odd', 'unknown')]);
  chart.edit((held) => held.map((item) => item.id === 'desk' ? { ...item, visible: false } : item));
  chart.edit((held) => held);
  chart.edit((held) => held.filter((item) => item.id !== 'other'));
  assert.deepEqual(edits, [{ changed: ['desk'], removedIds: [] }, { changed: [], removedIds: ['other'] }], 'a drawing this build cannot show is not taken for removed');
  assert.deepEqual(saves, [['mine'], ['mine'], ['mine']]);
});

test('a workspace drawing brought back by undo goes back to its workspace', () => {
  const { chart, edits, saves } = shown([drawing('mine')], [], ['desk']);
  chart.edit((held) => [drawing('desk'), ...held]);
  assert.deepEqual(edits, [{ changed: ['desk'], removedIds: [] }]);
  assert.deepEqual(saves, [['mine']]);
});

test('a drawing the phone already has as its own stays its own', () => {
  const { chart, saves } = shown([drawing('both')], [drawing('both')]);
  assert.deepEqual(chart.ids(), ['both']);
  chart.edit(() => []);
  assert.deepEqual(saves, [[]]);
  assert.deepEqual(chart.ids(), []);
});
