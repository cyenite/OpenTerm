import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withCompared, type ComparedMarket } from './compare';
import { applyIndicatorSet, indicatorsOn, withIndicatorSet } from './indicator-sets';

const ema = { type: 'ema', inputs: { length: 21 } };

type SetChart = Parameters<typeof applyIndicatorSet>[0];

// The chart as far as sets go: it knows only the EMA, as after a community script was removed.
class FakeChart {
  private held: { id: string; type: string; inputs: Record<string, unknown>; isVisible: boolean }[] = [];
  indicators = () => this.held;
  removeAllStudies = () => { this.held = []; };
  toggleIndicator = (id: string) => { this.held = this.held.map((item) => item.id === id ? { ...item, isVisible: !item.isVisible } : item); };
  addIndicator = (type: string, inputs: Record<string, unknown> = {}) => {
    if (type !== 'ema') return null;
    const added = { id: `${this.held.length}`, type, inputs, isVisible: true };
    this.held.push(added);
    return added;
  };
}

test('a set replaces what is on the chart, hidden ones stay hidden, and what is missing is counted', () => {
  const chart = new FakeChart() as unknown as SetChart;
  chart.addIndicator('ema', { length: 200 });
  assert.equal(applyIndicatorSet(chart, { id: 'a', name: 'Trend', indicators: [ema, { ...ema, isHidden: true }, { type: 'gone', inputs: {} }] }), 1);
  assert.deepEqual(indicatorsOn(chart), [ema, { ...ema, isHidden: true }]);
});

test('saving under a used name replaces that set, whatever its capitals', () => {
  const sets = withIndicatorSet([], 'a', ' Trend ', [ema]);
  assert.deepEqual(sets, [{ id: 'a', name: 'Trend', indicators: [ema] }]);
  assert.deepEqual(withIndicatorSet(sets, 'b', 'trend', []), [{ id: 'a', name: 'trend', indicators: [] }]);
  assert.throws(() => withIndicatorSet(sets, 'b', '  ', []));
});

test('compared markets keep their colours, reuse freed ones and stop at four', () => {
  const add = (compared: readonly ComparedMarket[], ...names: string[]) => names.reduce(withCompared, compared);
  const four = add([], 'A', 'B', 'C', 'D');
  assert.equal(new Set(four.map((market) => market.color)).size, 4);
  assert.equal(add(four, 'E'), four);
  const swapped = add(four, 'B', 'E');
  assert.deepEqual(swapped.map((market) => market.symbol), ['A', 'C', 'D', 'E']);
  assert.equal(swapped[3].color, four[1].color);
});
