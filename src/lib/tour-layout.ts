// Where a walkthrough's highlight and card go, for the window's tour and the phone's.

export type TourSide = 'right' | 'left' | 'below' | 'above';
export type CardSide = TourSide | 'over';

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface Box extends Size {
  readonly top: number;
  readonly left: number;
}

export interface Placement {
  readonly top: number;
  readonly left: number;
  readonly side: CardSide;
}

export function unionBox(boxes: readonly Box[]): Box | null {
  const shown = boxes.filter((box) => box.width > 0 && box.height > 0);
  if (!shown.length) return null;
  const top = Math.min(...shown.map((box) => box.top));
  const left = Math.min(...shown.map((box) => box.left));
  return { top, left, width: Math.max(...shown.map((box) => box.left + box.width)) - left, height: Math.max(...shown.map((box) => box.top + box.height)) - top };
}

// The step after `index` in the direction of travel, or null past either end.
export function stepFrom(index: number, direction: 1 | -1, count: number): number | null {
  const next = index + direction;
  return next < 0 || next >= count ? null : next;
}

const opposite: Record<TourSide, TourSide> = { right: 'left', left: 'right', below: 'above', above: 'below' };
const crossways: Record<TourSide, readonly TourSide[]> = { right: ['below', 'above'], left: ['below', 'above'], below: ['right', 'left'], above: ['right', 'left'] };

// Where the card goes: beside the target on the side asked for, on another side when it does not
// fit there, and always inside the window. 'over' is for a target too large to stand beside.
export function placeCard(target: Box, card: Size, view: Size, side: CardSide, gap = 14, margin = 12): Placement {
  const clamp = (value: number, size: number, limit: number) => Math.max(margin, Math.min(value, limit - size - margin));
  if (side === 'over') return { side, top: Math.round(clamp(target.top + (target.height - card.height) / 2, card.height, view.height)), left: Math.round(clamp(target.left + (target.width - card.width) / 2, card.width, view.width)) };
  const room: Record<TourSide, number> = {
    right: view.width - (target.left + target.width) - gap - margin,
    left: target.left - gap - margin,
    below: view.height - (target.top + target.height) - gap - margin,
    above: target.top - gap - margin,
  };
  const fits = (candidate: TourSide) => (candidate === 'right' || candidate === 'left' ? room[candidate] >= card.width : room[candidate] >= card.height);
  const chosen = [side, opposite[side], ...crossways[side]].find(fits) ?? side;
  const along = (start: number, span: number, size: number) => (span > size ? start + (span - size) / 2 : start);
  const raw = chosen === 'right' ? { left: target.left + target.width + gap, top: along(target.top, target.height, card.height) }
    : chosen === 'left' ? { left: target.left - gap - card.width, top: along(target.top, target.height, card.height) }
      : chosen === 'below' ? { left: target.left + (target.width - card.width) / 2, top: target.top + target.height + gap }
        : { left: target.left + (target.width - card.width) / 2, top: target.top - gap - card.height };
  return { side: chosen, top: Math.round(clamp(raw.top, card.height, view.height)), left: Math.round(clamp(raw.left, card.width, view.width)) };
}
