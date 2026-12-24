const pad = (value: number, width = 2) => String(value).padStart(width, '0');

export function formatPrice(value: number | undefined, digits: number): string {
  if (value === undefined || !Number.isFinite(value) || value === 0) {
    return '';
  }
  return value.toFixed(digits);
}

export function formatMoney(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) {
    return '';
  }
  const [whole, fraction] = Math.abs(value).toFixed(2).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${value < 0 ? '-' : ''}${grouped}.${fraction}`;
}

export function formatVolume(value: number): string {
  return value.toFixed(2);
}

export function formatTime(milliseconds: number, hasSeconds = true): string {
  if (!milliseconds) {
    return '';
  }
  const date = new Date(milliseconds);
  const day = `${date.getUTCFullYear()}.${pad(date.getUTCMonth() + 1)}.${pad(date.getUTCDate())}`;
  const clock = `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
  return hasSeconds ? `${day} ${clock}:${pad(date.getUTCSeconds())}` : `${day} ${clock}`;
}

export function formatClock(milliseconds: number): string {
  const date = new Date(milliseconds);
  return `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
}

export function roundToStep(value: number, step: number): number {
  // A step of 0 (a symbol whose limits have not arrived) used to throw from toFixed, which left the
  // volume buttons doing nothing.
  if (!(step > 0) || !Number.isFinite(value)) return value;
  const decimals = Math.max(0, Math.min(8, Math.ceil(-Math.log10(step) - 1e-9)));
  return Number((Math.round(value / step) * step).toFixed(decimals));
}

export interface VolumeRange {
  min: number;
  max: number;
  step: number;
  // False while the broker has not sent the symbol's limits; the values above are then guesses.
  isKnown: boolean;
}

// A symbol listed before its details load has 0 for its limits, which `??` does not replace.
export function volumeLimits(spec: { volumeMin?: number; volumeMax?: number; volumeStep?: number } | undefined): VolumeRange {
  const step = spec?.volumeStep && spec.volumeStep > 0 ? spec.volumeStep : 0.01;
  const min = spec?.volumeMin && spec.volumeMin > 0 ? spec.volumeMin : step;
  const max = spec?.volumeMax && spec.volumeMax >= min ? spec.volumeMax : 100;
  return { min, max, step, isKnown: !!(spec?.volumeStep && spec.volumeStep > 0 && spec.volumeMin && spec.volumeMin > 0 && spec.volumeMax && spec.volumeMax > 0) };
}

// Into the symbol's range and onto its step, so a volume never goes below the minimum or negative.
export function clampVolume(value: number, limits: VolumeRange): number {
  if (!Number.isFinite(value)) return limits.min;
  return roundToStep(Math.min(limits.max, Math.max(limits.min, value)), limits.step);
}

// A typed volume: commas as decimal points, anything else that is not a positive number is null.
export function parseVolume(text: string): number | null {
  const value = Number(text.trim().replace(',', '.'));
  return Number.isFinite(value) && value > 0 ? value : null;
}
