import { readPineInputs, type PineInput } from './pine-inputs';

// An imported Pine script as it is saved, apart from its source (pine-storage.ts), which loads
// when a chart first runs the script. The desktop and the phone app keep the same record.

export type PineOrigin =
  // `author` is the TradingView user who published the script. `rank` and `likes` come from the
  // popular list when the script was imported from it.
  | { kind: 'tradingview'; rank?: number; likes?: number; version: number; url: string; author: string; scriptId: string }
  | { kind: 'pasted' };

export interface PineScript {
  id: string;
  name: string;
  shortName: string;
  author: string | null;
  license: string | null;
  importedAt: number;
  overlay: boolean;
  origin: PineOrigin;
  inputs: readonly PineInput[];
}

const isText = (value: unknown): value is string => typeof value === 'string';

// Saved records read back, anything unreadable left out.
export function restorePineScripts(value: readonly unknown[]): PineScript[] {
  return value.flatMap((entry): PineScript[] => {
    if (!entry || typeof entry !== 'object') return [];
    const script = entry as Record<string, unknown>;
    const origin = script.origin as PineOrigin | undefined;
    if (!isText(script.id) || !isText(script.name) || !origin || (origin.kind !== 'tradingview' && origin.kind !== 'pasted')) return [];
    return [{
      id: script.id,
      name: script.name,
      shortName: isText(script.shortName) ? script.shortName : '',
      author: isText(script.author) ? script.author : null,
      license: isText(script.license) ? script.license : null,
      importedAt: typeof script.importedAt === 'number' ? script.importedAt : 0,
      overlay: script.overlay === true,
      origin,
      inputs: readPineInputs(script.inputs),
    }];
  });
}

export const restorePineScript = (value: unknown): PineScript | null => restorePineScripts([value])[0] ?? null;
