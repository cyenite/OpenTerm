import assert from 'node:assert/strict';
import test from 'node:test';
import { listedEntries, type LegendEntry } from './legend';

const entry = (id: string, values: LegendEntry['values'], isTitleHidden: boolean): LegendEntry => ({ id, title: id, values, isHidden: false, isTitleHidden });

test('without its name an indicator keeps its row only while it has a value or an error to show', () => {
  const value = [{ text: '1.08', color: '#ffffff' }];
  assert.deepEqual(listedEntries([entry('ema', value, true), entry('levels', [], true)]).map(({ id }) => id), ['ema']);
  assert.deepEqual(listedEntries([entry('ema', value, false), entry('levels', [], false)]).map(({ id }) => id), ['ema', 'levels']);
});
