import { useEffect, useMemo, useRef } from 'react';
import { isWeb } from '../../lib/platform';
import { endTour, nextStep, onboarding, previousStep, skipMissingStep } from '../../lib/onboarding';
import { tourStepsFor, type TourStep } from '../../lib/onboarding-model';
import { useStore } from '../../lib/store';
import { placeCard } from '../../lib/tour-layout';
import { workspace } from '../../lib/workspace';
import { useBoxSize, useLit } from './useLit';
import { useModalKeys } from './useModalKeys';

interface TourDotsProps {
  index: number;
  steps: readonly TourStep[];
}

function TourDots({ index, steps }: TourDotsProps) {
  return (
    <span className="tour-dots" aria-hidden>
      {steps.map((step, at) => <i key={step.key} className={at === index ? 'is-on' : at < index ? 'is-past' : undefined} />)}
    </span>
  );
}

// The walkthrough: the window dims, one real part of it stays lit, and a card beside it says what
// it is for. Nothing under the dim can be pressed while it runs.
export function Tour() {
  const index = useStore(onboarding, (state) => state.index);
  const tourSteps = useStore(workspace, (state) => tourStepsFor(state.hasTradingAccount, isWeb));
  const step = tourSteps[index];
  const lit = useLit(step, skipMissingStep);
  const card = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const size = useBoxSize(card);
  const spot = lit?.spot ?? null;
  const shown = lit?.step ?? null;
  const shownIndex = shown ? tourSteps.indexOf(shown) : index;
  const isLast = shownIndex === tourSteps.length - 1;
  const actions = useMemo(() => ({ Escape: endTour, Enter: nextStep, ArrowRight: nextStep, ArrowLeft: previousStep }), []);
  useModalKeys(card, actions);

  useEffect(() => {
    if (shown) next.current?.focus({ preventScroll: true });
  }, [shown]);

  const place = spot && size && shown ? placeCard(spot, size, { width: window.innerWidth, height: window.innerHeight }, shown.side) : null;

  return (
    <div className="tour">
      <div className="tour-block" onMouseDown={(event) => event.preventDefault()} />
      {spot && <div className="tour-spot" style={{ top: spot.top, left: spot.left, width: spot.width, height: spot.height, borderRadius: spot.radius }} />}
      <div
        ref={card}
        className={`glass tour-card${place ? ' is-placed' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        style={place ? { transform: `translate(${place.left}px, ${place.top}px)` } : undefined}
      >
        <div className="tour-head">
          <TourDots index={shownIndex} steps={tourSteps} />
          <span className="tour-count">{shownIndex + 1} of {tourSteps.length}</span>
        </div>
        <h2 id="tour-title" className="tour-title">{(shown ?? step).title}</h2>
        <p id="tour-body" className="tour-body">{(shown ?? step).body}</p>
        <div className="tour-acts">
          <button type="button" className="plain tap tour-skip" onClick={endTour}>Skip</button>
          {shownIndex > 0 && <button type="button" className="pill tap tour-back" onClick={previousStep}>Back</button>}
          <button ref={next} type="button" className="tap tour-next" onClick={nextStep}>{isLast ? 'Finish' : 'Next'}</button>
        </div>
        <div className="tour-live" role="status" aria-live="polite">{shown ? `Step ${shownIndex + 1} of ${tourSteps.length}. ${shown.title}. ${shown.body}` : ''}</div>
      </div>
    </div>
  );
}
