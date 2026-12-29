import { Store } from '../../src/lib/store';
import { stepFrom } from '../../src/lib/tour-layout';
import { prefs } from './prefs';
import { phoneTourSteps, type PhoneTourStep } from './tour-steps';

interface TourState {
  // The step on screen, or null while no walkthrough runs.
  readonly index: number | null;
  readonly direction: 1 | -1;
}

const idle: TourState = { index: null, direction: 1 };

export const tour = new Store<TourState>(idle);

export const shownStep = ({ index }: TourState): PhoneTourStep | null => index === null ? null : phoneTourSteps[index];

// Taking the walkthrough or turning it down both end the offer of it.
export const declineTour = (): void => prefs.set({ hasSeenTour: true });

export function startTour(): void {
  prefs.set({ hasSeenTour: true });
  tour.set({ index: 0, direction: 1 });
}

export const endTour = (): void => tour.set(idle);

function move(direction: 1 | -1): void {
  const { index } = tour.get();
  if (index === null) return;
  const next = stepFrom(index, direction, phoneTourSteps.length);
  if (next !== null) tour.set({ index: next, direction });
  else if (direction === 1) endTour();
}

export const nextStep = (): void => move(1);
export const previousStep = (): void => move(-1);

// The step's target is not on screen (a replay takes the tray's place): carry on the way the
// walkthrough was going.
export const skipMissingStep = (): void => move(tour.get().direction);
