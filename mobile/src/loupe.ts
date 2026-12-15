export const LOUPE_SIZE = 112;
export const LOUPE_ZOOM = 2;

const LIFT = 84;
const EDGE = 6;

export interface LoupeSpot {
  readonly left: number;
  readonly top: number;
}

const within = (value: number, room: number) => Math.min(Math.max(EDGE, value), Math.max(EDGE, room - LOUPE_SIZE - EDGE));

// Above the finger, where the hand does not cover it; beside the finger, on the side with more
// room, when there is no space above.
export function loupeSpot(x: number, y: number, width: number, height: number): LoupeSpot {
  const above = y - LIFT - LOUPE_SIZE;
  if (above >= EDGE) return { left: within(x - LOUPE_SIZE / 2, width), top: above };
  const beside = x > width / 2 ? x - LIFT - LOUPE_SIZE : x + LIFT;
  return { left: within(beside, width), top: within(y - LOUPE_SIZE / 2, height) };
}
