import assert from 'node:assert/strict';
import { test } from 'node:test';
import { phoneTourSteps } from './tour-steps';

const values = new Map<string, string>();
Object.assign(globalThis, { localStorage: { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) } });
// The preferences read storage as they load, so they wait for the stand-in above.
const load = async () => ({ ...await import('./tour'), ...await import('./prefs') });

const longDashes = new RegExp(`[${String.fromCharCode(0x2013, 0x2014)}]`);

test('the phone walkthrough is a short list of steps, each with something to point at', () => {
  assert.ok(phoneTourSteps.length <= 10);
  assert.equal(new Set(phoneTourSteps.map((step) => step.key)).size, phoneTourSteps.length);
  for (const step of phoneTourSteps) {
    assert.ok(step.targets.length > 0, step.key);
    assert.ok(step.title.length <= 24, step.key);
    assert.ok(step.body.length <= 160, step.key);
    assert.doesNotMatch(step.title + step.body, longDashes, step.key);
  }
});

test('starting it marks it as seen, and the last step ends it', async () => {
  const { prefs, tour, nextStep, previousStep, shownStep, startTour } = await load();
  const shownKey = () => shownStep(tour.get())?.key;
  assert.equal(prefs.get().hasSeenTour, false);
  startTour();
  assert.equal(prefs.get().hasSeenTour, true);
  previousStep();
  assert.equal(shownKey(), phoneTourSteps[0].key);
  phoneTourSteps.forEach(nextStep);
  assert.equal(shownKey(), undefined);
});

test('a step with nothing on screen is passed over in the direction of travel', async () => {
  const { tour, endTour, nextStep, previousStep, shownStep, skipMissingStep, startTour } = await load();
  const shownKey = () => shownStep(tour.get())?.key;
  startTour();
  nextStep();
  nextStep();
  previousStep();
  skipMissingStep();
  assert.equal(shownKey(), phoneTourSteps[0].key);
  nextStep();
  skipMissingStep();
  assert.equal(shownKey(), phoneTourSteps[2].key);
  endTour();
  nextStep();
  assert.equal(shownKey(), undefined);
});
