import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useBoxSize, useLit } from '../../../src/components/onboarding/useLit';
import { useModalKeys } from '../../../src/components/onboarding/useModalKeys';
import { placeCard } from '../../../src/lib/tour-layout';
import { onBack } from '../back';
import { endTour, nextStep, previousStep, skipMissingStep } from '../tour';
import { phoneTourSteps, type PhoneTourStep } from '../tour-steps';

// The phone's controls are there as soon as their tab is, so a missing one is passed over quickly.
const TARGET_WAIT_MS = 200;

interface TourProps {
  readonly step: PhoneTourStep;
  readonly onFinish: () => void;
}

// The walkthrough: the screen dims, one real control stays lit, and a card beside it says what it
// is for and how to use it. Nothing under the dim can be pressed while it runs.
export function Tour({ step, onFinish }: TourProps) {
  const lit = useLit(step, skipMissingStep, TARGET_WAIT_MS);
  const card = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const size = useBoxSize(card);
  const spot = lit?.spot ?? null;
  const shown = lit?.step ?? step;
  const index = phoneTourSteps.indexOf(shown);
  const isLast = index === phoneTourSteps.length - 1;
  const place = spot && size ? placeCard(spot, size, { width: window.innerWidth, height: window.innerHeight }, shown.side) : null;

  const goOn = useCallback(() => {
    nextStep();
    if (isLast) onFinish();
  }, [isLast, onFinish]);

  const actions = useMemo(() => ({ Escape: endTour, Enter: goOn, ArrowRight: goOn, ArrowLeft: previousStep }), [goOn]);
  useModalKeys(card, actions);

  useEffect(() => onBack(endTour), []);

  useEffect(() => {
    if (lit) next.current?.focus({ preventScroll: true });
  }, [lit?.step]);

  return (
    <div className="tour">
      {spot && <div className="tour-spot" style={{ top: spot.top, left: spot.left, width: spot.width, height: spot.height, borderRadius: spot.radius }} />}
      <div ref={card} className={place ? 'tour-card is-placed' : 'tour-card'} role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-body" style={place ? { transform: `translate(${place.left}px, ${place.top}px)` } : undefined}>
        <div className="tour-head">
          <span className="tour-dots" aria-hidden="true">
            {phoneTourSteps.map((item, at) => <i key={item.key} className={at === index ? 'is-on' : at < index ? 'is-past' : undefined} />)}
          </span>
          <span className="tour-count num">{index + 1} of {phoneTourSteps.length}</span>
        </div>
        <h2 id="tour-title">{shown.title}</h2>
        <p id="tour-body">{shown.body}</p>
        <div className="tour-acts">
          <button className="tour-skip tap" onClick={endTour}>Skip</button>
          {index > 0 && <button className="btn tap" onClick={previousStep}>Back</button>}
          <button ref={next} className="btn is-primary tap" onClick={goOn}>{isLast ? 'Done' : 'Next'}</button>
        </div>
        <span className="sr-only" role="status">{lit ? `Step ${index + 1} of ${phoneTourSteps.length}. ${shown.title}. ${shown.body}` : ''}</span>
      </div>
    </div>
  );
}
