import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MeridianChart, MeridianTimeRange } from '@meridian/charts';
import type { TerminalApi } from '../../shared/protocol';

const terminal = { platform: 'linux', on: () => () => undefined, request: async () => null } as unknown as TerminalApi;
Object.defineProperty(globalThis, 'window', { configurable: true, value: { terminal } });

const modules = Promise.all([import('./chart-instances'), import('./layout-sync'), import('./workspace')]);

// An engine as the layout sync sees one: a view that others can move, and that a user can.
class FakeChart {
  isLoading = false;
  scrolls: number[] = [];
  range: MeridianTimeRange;
  private timeClick: (time: number) => void = () => undefined;
  private rangeChange: (range: MeridianTimeRange) => void = () => undefined;

  constructor(from: number) {
    this.range = { from, to: from + 100 };
  }

  onHover = () => () => undefined;
  onHistoryChange = () => () => undefined;
  onReplayChange = () => () => undefined;
  onObjectTreeChange = () => () => undefined;
  canUndo = () => false;
  canRedo = () => false;
  isReplaying = () => false;
  isObjectTreeShown = () => false;
  ready = async () => undefined;
  setExternalCrosshair = () => undefined;
  visibleRange = () => (this.isLoading ? null : this.range);
  scrollToTime = (time: number) => void this.scrolls.push(time);
  onTimeClick = (listener: (time: number) => void) => { this.timeClick = listener; return () => undefined; };
  onVisibleRangeChange = (listener: (range: MeridianTimeRange) => void) => { this.rangeChange = listener; return () => undefined; };
  setVisibleRange = (range: MeridianTimeRange) => this.move(range);

  move(range: MeridianTimeRange): void {
    if (range.from === this.range.from && range.to === this.range.to) return;
    this.range = range;
    this.rangeChange(range);
  }

  release(time: number): void {
    this.timeClick(time);
  }
}

async function layoutOf(sync: 'time' | 'dateRange') {
  const [{ registerChart }, { loadMarket, pressChart, startLayoutSync, wheelChart }, { focusChart, openChart, setTabLayout, tabOfChart, toggleLayoutSync, workspace }] = await modules;
  openChart('EURUSD');
  const tab = tabOfChart(workspace.get(), workspace.get().charts.at(-1)!.id)!;
  setTabLayout(tab.id, '3v');
  const ids = tabOfChart(workspace.get(), tab.chartIds[0])!.chartIds.slice(0, 3);
  focusChart(ids[0]);
  const charts = ids.map((id, index) => {
    const chart = new FakeChart(index * 1000);
    registerChart(id, chart as unknown as MeridianChart);
    startLayoutSync(id, chart as unknown as MeridianChart);
    return chart;
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  if (!tabOfChart(workspace.get(), ids[0])!.syncs.includes(sync)) toggleLayoutSync(tab.id, sync);
  const activeId = () => tabOfChart(workspace.get(), ids[0])!.activeChartId;
  return { ids, charts, activeId, loadMarket, pressChart, wheelChart };
}

test('clicking another chart of a layout that syncs its dates moves no chart', async () => {
  const { ids, charts, activeId, pressChart } = await layoutOf('dateRange');
  charts[1].range = { from: 5000, to: 5050 };
  charts[2].range = { from: 7000, to: 7900 };
  const before = charts.map((chart) => chart.range);
  for (const index of [1, 2, 0]) {
    pressChart(ids[index]);
    charts[index].release(1);
    assert.equal(activeId(), ids[index]);
    assert.deepEqual(charts.map((chart) => chart.range), before);
  }
});

test('the others follow the active chart, and the chart under the wheel', async () => {
  const { ids, charts, activeId, pressChart, wheelChart } = await layoutOf('dateRange');
  pressChart(ids[1]);
  charts[1].move({ from: 10, to: 20 });
  assert.deepEqual(charts.map((chart) => chart.range), Array(3).fill({ from: 10, to: 20 }));
  wheelChart(ids[2]);
  charts[2].move({ from: 30, to: 40 });
  assert.equal(activeId(), ids[1]);
  assert.deepEqual(charts.map((chart) => chart.range), Array(3).fill({ from: 30, to: 40 }));
});

test('time sync ignores the click that makes a chart active, not a drag or the next click', async () => {
  const { ids, charts, pressChart } = await layoutOf('time');
  pressChart(ids[1]);
  charts[1].release(500);
  assert.deepEqual(charts.map((chart) => chart.scrolls), [[], [], []]);
  pressChart(ids[1]);
  charts[1].release(600);
  assert.deepEqual(charts.map((chart) => chart.scrolls), [[600], [], [600]]);
  pressChart(ids[2]);
  charts[2].move({ from: 1, to: 2 });
  charts[2].release(700);
  assert.deepEqual(charts.map((chart) => chart.scrolls), [[600, 700], [700], [600]]);
});

test('a symbol loaded into the active chart keeps the shared dates', async () => {
  const { ids, charts, loadMarket } = await layoutOf('dateRange');
  charts[0].move({ from: 10, to: 20 });
  const load = (index: number) => loadMarket(ids[index], true, async () => {
    charts[index].isLoading = true;
    charts[index].range = { from: 900, to: 1000 };
  });
  const loads = [load(0), load(1)];
  assert.deepEqual(charts.map((chart) => chart.range), Array(3).fill({ from: 10, to: 20 }));
  await Promise.all(loads);
});
