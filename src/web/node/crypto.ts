import { gcm } from '@noble/ciphers/aes.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { Buffer } from 'buffer';

// The browser build's node:crypto: what account sync needs, synchronous like Node's, so the sync
// code runs unchanged. Everything else (scrypt, X25519) is for the desktop's GitHub and file sync.

type Data = string | Uint8Array;
type Encoding = 'hex' | 'base64' | 'base64url';

const bytesOf = (data: Data) => typeof data === 'string' ? Buffer.from(data, 'utf8') : data;

function digested(bytes: Uint8Array, encoding?: Encoding): Buffer | string {
  const buffer = Buffer.from(bytes);
  return encoding ? buffer.toString(encoding) : buffer;
}

function requireSha256(algorithm: string): void {
  if (algorithm !== 'sha256') throw new Error(`${algorithm} is not available in the browser.`);
}

class Digest {
  private readonly parts: Uint8Array[] = [];

  constructor(private readonly finish: (data: Uint8Array) => Uint8Array) {}

  update(data: Data): this {
    this.parts.push(bytesOf(data));
    return this;
  }

  digest(): Buffer;
  digest(encoding: Encoding): string;
  digest(encoding?: Encoding): Buffer | string {
    return digested(this.finish(Buffer.concat(this.parts)), encoding);
  }
}

export function createHash(algorithm: string): Digest {
  requireSha256(algorithm);
  return new Digest((data) => sha256(data));
}

export function createHmac(algorithm: string, key: Data): Digest {
  requireSha256(algorithm);
  const secret = bytesOf(key);
  return new Digest((data) => hmac(sha256, secret, data));
}

export function hkdfSync(algorithm: string, key: Data, salt: Data, info: Data, length: number): ArrayBuffer {
  requireSha256(algorithm);
  const output = hkdf(sha256, bytesOf(key), bytesOf(salt), bytesOf(info), length);
  return output.buffer.slice(output.byteOffset, output.byteOffset + output.byteLength) as ArrayBuffer;
}

export function randomBytes(size: number): Buffer {
  const bytes = Buffer.alloc(size);
  for (let offset = 0; offset < size; offset += 65_536) crypto.getRandomValues(bytes.subarray(offset, Math.min(size, offset + 65_536)));
  return bytes;
}

// Uniform over [min, max) by rejection, for ranges up to 2^48 like Node's.
export function randomInt(min: number, max?: number): number {
  const [low, high] = max === undefined ? [0, min] : [min, max];
  const range = high - low;
  if (!Number.isSafeInteger(low) || !Number.isSafeInteger(high) || range <= 0 || range > 2 ** 48) throw new RangeError('randomInt needs a range of 1 to 2^48.');
  const limit = 2 ** 48 - (2 ** 48 % range);
  for (;;) {
    const bytes = randomBytes(6);
    const value = bytes.readUIntBE(0, 6);
    if (value < limit) return low + (value % range);
  }
}

const TAG_BYTES = 16;

class AesGcm {
  private aad: Uint8Array = new Uint8Array();
  private tag: Uint8Array | null = null;
  private readonly parts: Uint8Array[] = [];

  constructor(private readonly key: Uint8Array, private readonly nonce: Uint8Array, private readonly isEncrypting: boolean) {}

  setAAD(aad: Uint8Array): this {
    this.aad = aad;
    return this;
  }

  setAuthTag(tag: Uint8Array): this {
    this.tag = tag;
    return this;
  }

  getAuthTag(): Buffer {
    if (!this.tag) throw new Error('The authentication tag is ready only after final().');
    return Buffer.from(this.tag);
  }

  // Node streams output from update(); this keeps it for final(), which the callers concatenate.
  update(data: Uint8Array): Buffer {
    this.parts.push(data);
    return Buffer.alloc(0);
  }

  final(): Buffer {
    const cipher = gcm(this.key, this.nonce, this.aad);
    const input = Buffer.concat(this.parts);
    if (this.isEncrypting) {
      const sealed = cipher.encrypt(input);
      this.tag = sealed.subarray(sealed.length - TAG_BYTES);
      return Buffer.from(sealed.subarray(0, sealed.length - TAG_BYTES));
    }
    if (!this.tag) throw new Error('Unsupported state or unable to authenticate data');
    return Buffer.from(cipher.decrypt(Buffer.concat([input, this.tag])));
  }
}

function requireAesGcm(algorithm: string): void {
  if (algorithm !== 'aes-256-gcm') throw new Error(`${algorithm} is not available in the browser.`);
}

export function createCipheriv(algorithm: string, key: Uint8Array, nonce: Uint8Array): AesGcm {
  requireAesGcm(algorithm);
  return new AesGcm(key, nonce, true);
}

export function createDecipheriv(algorithm: string, key: Uint8Array, nonce: Uint8Array): AesGcm {
  requireAesGcm(algorithm);
  return new AesGcm(key, nonce, false);
}

const desktopOnly = (name: string) => (): never => { throw new Error(`${name} is only in the OpenTerm desktop app.`); };

export const scryptSync = desktopOnly('Passphrase sync');
export const diffieHellman = desktopOnly('Pairing computers');
export const createPublicKey = desktopOnly('Pairing computers');
export const createPrivateKey = desktopOnly('Pairing computers');
export const generateKeyPairSync = desktopOnly('Pairing computers');
