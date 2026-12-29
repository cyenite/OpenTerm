// Tells apart the gestures of the fingers on a chart: a tap, a double tap, a long press, a drag
// and a two-finger pinch. It knows nothing of the chart; what each gesture does is up to the
// handlers.

export interface TouchPoint {
  readonly x: number;
  readonly y: number;
}

// One step of a pinch: how much the fingers spread since the last step, and where the middle
// between them is and how far it went.
export interface PinchStep {
  readonly x: number;
  readonly y: number;
  readonly dx: number;
  readonly dy: number;
  readonly scale: number;
}

export interface TouchHandlers {
  readonly press: (p: TouchPoint) => void;
  readonly tap: (p: TouchPoint) => void;
  readonly doubleTap: (p: TouchPoint) => void;
  // False when nothing answers a long press there, so lifting the finger is still a tap.
  readonly longPress: (p: TouchPoint) => boolean;
  // `from` is where the finger went down and `p` where the drag was recognised. `isAfterPinch` when
  // it is the finger left over from a pinch.
  readonly dragStart: (from: TouchPoint, p: TouchPoint, time: number, isAfterPinch: boolean) => void;
  readonly drag: (p: TouchPoint, time: number) => void;
  readonly dragEnd: (p: TouchPoint, time: number) => void;
  // False while a second finger must not take over, as when a drawing is being moved.
  readonly canPinch: () => boolean;
  readonly pinchStart: (a: TouchPoint, b: TouchPoint) => void;
  readonly pinch: (step: PinchStep) => void;
  readonly cancel: () => void;
}

type Phase = 'idle' | 'pressed' | 'held' | 'dragging' | 'pinching' | 'spent';

interface Pinch {
  readonly x: number;
  readonly y: number;
  readonly distance: number;
}

// A finger rolls a few pixels while it taps; only further than this is a drag.
export const TOUCH_SLOP = 8;
// After a long press the finger is already known to be steering, so a drag starts sooner.
const HELD_SLOP = 2;
export const LONG_PRESS_MS = 333;
export const DOUBLE_TAP_MS = 350;
const DOUBLE_TAP_REACH = 30;
// Fingers closer than this are too close to tell a spread from a wobble.
const MIN_PINCH = 24;

const distanceOf = (a: TouchPoint, b: TouchPoint): number => Math.hypot(a.x - b.x, a.y - b.y);

export class TouchGestures {
  private from: TouchPoint = { x: 0, y: 0 };
  private phase: Phase = 'idle';
  private pinch: Pinch | null = null;
  private lastTap: { readonly p: TouchPoint; readonly time: number } | null = null;
  private activeId: number | null = null;
  private isAfterPinch = false;
  private pressTimer?: ReturnType<typeof setTimeout>;
  private readonly touches = new Map<number, TouchPoint>();

  constructor(private readonly handlers: TouchHandlers) {}

  get isActive(): boolean {
    return this.touches.size > 0;
  }

  down(id: number, p: TouchPoint, isPrimary: boolean): void {
    // The first finger of a new touch while others are still counted: their lift never arrived.
    if (isPrimary && this.touches.size) this.cancel();
    this.touches.set(id, p);
    if (this.touches.size === 1) {
      this.activeId = id;
      this.from = p;
      this.phase = 'pressed';
      this.isAfterPinch = false;
      this.pressTimer = setTimeout(() => this.hold(), LONG_PRESS_MS);
      this.handlers.press(p);
      return;
    }
    const canStart = this.phase === 'pressed' || this.phase === 'held' || this.phase === 'dragging';
    if (this.touches.size !== 2 || !canStart || !this.handlers.canPinch()) return;
    clearTimeout(this.pressTimer);
    const [a, b] = [...this.touches.values()];
    this.lastTap = null;
    this.phase = 'pinching';
    this.pinch = this.measure();
    this.handlers.pinchStart(a, b);
  }

  move(id: number, p: TouchPoint, time: number): void {
    if (!this.touches.has(id)) return;
    this.touches.set(id, p);
    if (this.phase === 'pinching') {
      const last = this.pinch!;
      const next = this.measure();
      this.pinch = next;
      this.handlers.pinch({ x: next.x, y: next.y, dx: next.x - last.x, dy: next.y - last.y, scale: next.distance / last.distance });
      return;
    }
    if (id !== this.activeId) return;
    if (this.phase === 'dragging') {
      this.handlers.drag(p, time);
      return;
    }
    const slop = this.phase === 'held' ? HELD_SLOP : TOUCH_SLOP;
    if ((this.phase !== 'pressed' && this.phase !== 'held') || distanceOf(p, this.from) <= slop) return;
    clearTimeout(this.pressTimer);
    this.lastTap = null;
    this.phase = 'dragging';
    this.handlers.dragStart(this.from, p, time, this.isAfterPinch);
  }

  up(id: number, p: TouchPoint, time: number): void {
    if (!this.touches.delete(id)) return;
    if (this.phase === 'pinching') {
      this.pinch = null;
      this.phase = 'spent';
      const [rest] = this.touches;
      if (this.touches.size !== 1 || !rest) return;
      // The finger still down goes on as a drag, once it moves: two fingers never lift together.
      [this.activeId, this.from] = rest;
      this.isAfterPinch = true;
      this.phase = 'pressed';
      return;
    }
    if (id !== this.activeId) return;
    clearTimeout(this.pressTimer);
    const phase = this.phase;
    this.activeId = null;
    this.phase = this.touches.size ? 'spent' : 'idle';
    if (phase === 'dragging') this.handlers.dragEnd(p, time);
    else if (phase === 'pressed' && !this.isAfterPinch) this.tap(time);
  }

  // The system took the fingers away, or the chart is going.
  cancel(): void {
    clearTimeout(this.pressTimer);
    const isUnderWay = this.phase !== 'idle';
    this.touches.clear();
    this.activeId = null;
    this.lastTap = null;
    this.pinch = null;
    this.phase = 'idle';
    if (isUnderWay) this.handlers.cancel();
  }

  private tap(time: number): void {
    const last = this.lastTap;
    if (last && time - last.time < DOUBLE_TAP_MS && distanceOf(last.p, this.from) < DOUBLE_TAP_REACH) {
      this.lastTap = null;
      this.handlers.doubleTap(this.from);
      return;
    }
    this.lastTap = { p: this.from, time };
    this.handlers.tap(this.from);
  }

  private hold(): void {
    if (this.phase === 'pressed' && this.handlers.longPress(this.from)) {
      this.lastTap = null;
      this.phase = 'held';
    }
  }

  // Straight-line distance: counted sideways only, one finger above the other gave a distance near
  // zero, and the chart leapt several zoom levels at the first movement.
  private measure(): Pinch {
    const [a, b] = [...this.touches.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.max(MIN_PINCH, distanceOf(a, b)) };
  }
}
