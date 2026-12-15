import { Buffer } from 'buffer';
import { Inflate, deflateSync } from 'fflate';

// The browser build's node:zlib: raw deflate both ways. The bytes need not match Node's, since
// every sealed envelope differs anyway; any inflater reads either.

export function deflateRawSync(data: Uint8Array): Buffer {
  return Buffer.from(deflateSync(data));
}

// fflate inflates a whole push before reporting it, so the input goes in small slices: a slice can
// expand at most about a thousandfold, which keeps the overshoot past the limit bounded.
const SLICE = 16 * 1024;

export function inflateRawSync(data: Uint8Array, options: { readonly maxOutputLength?: number } = {}): Buffer {
  const limit = options.maxOutputLength ?? Infinity;
  const parts: Uint8Array[] = [];
  let size = 0;
  const inflater = new Inflate((chunk) => {
    size += chunk.length;
    if (size > limit) throw new RangeError('Cannot create a Buffer larger than maxOutputLength');
    parts.push(chunk);
  });
  for (let start = 0; start < data.length; start += SLICE) {
    const end = Math.min(start + SLICE, data.length);
    inflater.push(data.subarray(start, end), end === data.length);
  }
  if (data.length === 0) inflater.push(data, true);
  return Buffer.concat(parts);
}
