import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasSeenOnboarding, panelsFor, restorePanels, tourSteps, tourStepsFor } from './onboarding-model';

const longDashes = new RegExp(`[${String.fromCharCode(0x2013, 0x2014)}]`);

test('both tours are short lists of steps with unique keys, each with something to point at', () => {
  for (const steps of [tourStepsFor(true), tourStepsFor(false), tourStepsFor(false, true)]) {
    assert.ok(steps.length >= 5 && steps.length <= 9);
    assert.equal(new Set(steps.map((step) => step.key)).size, steps.length);
    for (const step of steps) {
      assert.ok(step.targets.length > 0, step.key);
      assert.ok(step.title.length <= 24, step.key);
      assert.ok(step.body.length <= 190, step.key);
      assert.doesNotMatch(step.title + step.body, longDashes, step.key);
    }
  }
  assert.equal(tourStepsFor(true), tourSteps);
  assert.ok(tourStepsFor(false).every((step) => !/order|one-click|trade copier/i.test(step.body)), 'the analysis tour mentions no trading');
});

test('the web tour points at nothing only the desktop app has', () => {
  const steps = tourStepsFor(false, true);
  assert.equal(tourStepsFor(true, true), steps);
  assert.ok(steps.every((step) => !step.targets.includes('.agent-button')));
  assert.ok(steps.every((step) => !/account|agent|order/i.test(step.title + step.body)));
});

test('only a saved "seen" mark counts as seen', () => {
  assert.equal(hasSeenOnboarding({ isSeen: true }), true);
  for (const value of [null, undefined, 'true', {}, { isSeen: 'yes' }, []]) assert.equal(hasSeenOnboarding(value), false);
});

test('panels saved by an unfinished tour are read back only when whole', () => {
  const panels = { isSideShown: true, isToolboxShown: false, isAgentPanelShown: true };
  assert.deepEqual(restorePanels({ isSeen: true, panels: { ...panels, extra: 1 } }), panels);
  for (const value of [null, { isSeen: true }, { panels: { isSideShown: true } }, { panels: { ...panels, isToolboxShown: 'no' } }]) assert.equal(restorePanels(value), null);
});

test('a wide window keeps both panels; a narrow one shows the panel the step is about', () => {
  assert.deepEqual(panelsFor('side', 1440), { isSideShown: true, isToolboxShown: true });
  assert.deepEqual(panelsFor(null, 1440), { isSideShown: true, isToolboxShown: true });
  assert.deepEqual(panelsFor('side', 1100), { isSideShown: true, isToolboxShown: false });
  assert.deepEqual(panelsFor('inspector', 1100), { isSideShown: true, isToolboxShown: true });
  assert.deepEqual(panelsFor(null, 1100), {});
});
