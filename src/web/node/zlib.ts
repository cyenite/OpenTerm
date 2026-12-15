import { Buffer } from 'buffer';
import { Inflate, deflateSync } from 'fflate';

// The browser build's node:zlib: raw deflate both ways. The bytes need not match Node's, since
// every sealed envelope differs anyway; any inflater reads either.

export function deflateRawSync(data: Uint8Array): Buffer {
  return Buffer.from(deflateSync(data));
}

// Stops as soon as the output passes the limit, so a small payload cannot expand without bound.
export function inflateRawSync(data: Uint8Array, options: { readonly maxOutputLength?: number } = {}): Buffer {
  const limit = options.maxOutputLength ?? Infinity;
  const parts: Uint8Array[] = [];
  let size = 0;
  const inflater = new Inflate((chunk) => {
    size += chunk.length;
    if (size > limit) throw new RangeError('Cannot create a Buffer larger than maxOutputLength');
    parts.push(chunk);
  });
  inflater.push(data, true);
  return Buffer.concat(parts);
}
