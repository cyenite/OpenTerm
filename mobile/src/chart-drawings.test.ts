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

function shown(own: SerializedDrawing[], viewed: SerializedDrawing[]) {
  const chart = new FakeChart();
  const saves: string[][] = [];
  const stop = showDrawings(chart as unknown as MeridianChart, own, viewed, (drawings) => saves.push(drawings.map((item) => item.id)));
  return { chart, saves, stop };
}

test('only the phone\'s own drawings are saved', () => {
  const { chart, saves, stop } = shown([drawing('mine')], [drawing('desk')]);
  assert.deepEqual(chart.ids(), ['desk', 'mine']);
  chart.edit((held) => [...held, drawing('new')]);
  assert.deepEqual(saves, [['mine', 'new']]);
  assert.deepEqual(chart.ids(), ['desk', 'mine', 'new']);
  stop();
  chart.edit((held) => held.slice(1));
  assert.equal(saves.length, 1);
});

test('a workspace drawing changed or removed on the phone goes back to how it was', () => {
  const { chart, saves } = shown([drawing('mine')], [drawing('desk'), drawing('odd', 'unknown')]);
  chart.edit((held) => held.map((item) => item.id === 'desk' ? { ...item, visible: false } : item));
  assert.equal(chart.drawings().find((item) => item.id === 'desk')?.visible, true);
  chart.edit(() => []);
  assert.deepEqual(chart.ids(), ['desk']);
  assert.deepEqual(saves, [['mine'], []]);
});

test('a drawing the phone already has as its own stays its own', () => {
  const { chart, saves } = shown([drawing('both')], [drawing('both')]);
  assert.deepEqual(chart.ids(), ['both']);
  chart.edit(() => []);
  assert.deepEqual(saves, [[]]);
  assert.deepEqual(chart.ids(), []);
});
