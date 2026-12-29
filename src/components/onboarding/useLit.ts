import { useEffect, useLayoutEffect, useState, type RefObject } from 'react';
import { unionBox, type Box, type Size } from '../../lib/tour-layout';

// How long a step waits for its target (a panel sliding in) before it is passed over.
const TARGET_WAIT_MS = 900;
const SPOT_PAD = 6;
const SPOT_EDGE = 4;

interface Spot extends Box {
  readonly radius: number;
}

function measure(targets: readonly string[]): Spot | null {
  const found = targets.map((selector) => document.querySelector<HTMLElement>(selector)).filter((element): element is HTMLElement => !!element);
  const box = unionBox(found.map((element) => element.getBoundingClientRect()));
  if (!box) return null;
  const top = Math.max(SPOT_EDGE, box.top - SPOT_PAD);
  const left = Math.max(SPOT_EDGE, box.left - SPOT_PAD);
  const right = Math.min(window.innerWidth - SPOT_EDGE, box.left + box.width + SPOT_PAD);
  const bottom = Math.min(window.innerHeight - SPOT_EDGE, box.top + box.height + SPOT_PAD);
  const corner = found.length === 1 ? Number.parseFloat(getComputedStyle(found[0]).borderTopLeftRadius) || 0 : 12;
  return { top: Math.round(top), left: Math.round(left), width: Math.round(right - left), height: Math.round(bottom - top), radius: Math.round(Math.min(corner, 22) + SPOT_PAD) };
}

interface TargetStep {
  readonly targets: readonly string[];
}

interface Lit<Step> {
  readonly spot: Spot;
  readonly step: Step;
}

const isSameSpot = (first: Spot, second: Spot) => first.top === second.top && first.left === second.left && first.width === second.width && first.height === second.height && first.radius === second.radius;

// Follows the step's real elements every frame, so the highlight stays on a panel while it slides
// in and after the window is resized. The step before stays lit until the new one's target is on
// screen, so the card never describes one thing while pointing at another. A step whose target
// never shows is passed over.
export function useLit<Step extends TargetStep>(step: Step, onMissing: () => void, waitMs = TARGET_WAIT_MS): Lit<Step> | null {
  const [lit, setLit] = useState<Lit<Step> | null>(null);
  useEffect(() => {
    const startedAt = performance.now();
    let frame = 0;
    let hasFound = false;
    const tick = () => {
      const next = measure(step.targets);
      if (next) {
        hasFound = true;
        setLit((current) => (current?.step === step && isSameSpot(current.spot, next) ? current : { spot: next, step }));
      } else if (!hasFound && performance.now() - startedAt > waitMs) {
        onMissing();
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [step, onMissing, waitMs]);
  return lit;
}

// The card's own size, which its text and the window's width both change.
export function useBoxSize(box: RefObject<HTMLElement | null>): Size | null {
  const [size, setSize] = useState<Size | null>(null);
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const read = () => setSize((current) => (current?.width === element.offsetWidth && current.height === element.offsetHeight ? current : { width: element.offsetWidth, height: element.offsetHeight }));
    const observer = new ResizeObserver(read);
    observer.observe(element);
    read();
    return () => observer.disconnect();
  }, [box]);
  return size;
}
