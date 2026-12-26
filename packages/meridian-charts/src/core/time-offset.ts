// What to add to a bar's time to print it in another time zone. It depends on the time, because of
// daylight saving.
export type TimeOffset = (time: number) => number;

export const shiftTime = (time: number, offsetAt: TimeOffset): number => time + offsetAt(time);

// The bar time behind a printed one. The offset at the printed time can be the wrong side of a clock
// change, so it is looked up again at the time it leads to.
export const unshiftTime = (shown: number, offsetAt: TimeOffset): number => shown - offsetAt(shown - offsetAt(shown));
