import { Buffer } from 'buffer';

// The shared sync code uses Node's Buffer as a global, so it is set before any of it loads.
(globalThis as { Buffer?: typeof Buffer }).Buffer ??= Buffer;
