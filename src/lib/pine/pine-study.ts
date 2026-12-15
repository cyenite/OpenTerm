import { timeframeMs, type StudyDefinition, type StudyOutput, type StudyRequest } from '@meridian/charts';
import { pineOverrides, studyInputs } from './pine-inputs';
import type { PineSymbolInfo } from './pine-protocol';
import type { PineScript } from './pine-record';
import { runPine } from './pine-runtime';
import { pineStudyType, pineTimeframeOf } from './pine-script';

// A Pine script as a chart study that runs in the Pine workers. The host app supplies the source,
// what it knows about the chart's symbol, and where to report what the script draws that the
// chart cannot.
export interface PineStudyHost {
  source(id: string): Promise<string>;
  symbolInfo(symbol: string): PineSymbolInfo;
  onUnsupported(script: PineScript, unsupported: readonly string[]): void;
}

// One run at a time per script, chart symbol and inputs, and not straight after the last one:
// ticks arrive faster than a script runs, and the chart only wants the newest result. `running`
// holds the worker's run itself, which an aborted request cannot cut short.
const running = new Map<string, Promise<unknown>>();

const lastRuns = new Map<string, { startedAt: number; durationMs: number }>();

// The newest request per key; an older one still waiting to start is skipped.
const latest = new Map<string, number>();

let requestCount = 0;

// The gap between runs for one key: at least this, and at least the last run's own length, so a
// slow script keeps a worker at most half busy.
const MIN_GAP_MS = 500;

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    signal.addEventListener('abort', onAbort, { once: true });
    // A study keeps one signal for all of its runs, so a listener left behind would hold every
    // run's output for as long as the study lives.
    void promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

async function compute(script: PineScript, request: StudyRequest, host: PineStudyHost): Promise<StudyOutput> {
  const key = JSON.stringify([script.id, request.symbol, request.timeframe, request.inputs]);
  const order = ++requestCount;
  latest.set(key, order);
  for (;;) {
    while (running.has(key)) await running.get(key)!.catch(() => undefined);
    const last = lastRuns.get(key);
    const wait = last ? last.startedAt + Math.max(MIN_GAP_MS, last.durationMs) - Date.now() : 0;
    if (wait > 0) await delay(wait);
    if (request.signal.aborted) throw request.signal.reason;
    if (latest.get(key) !== order) throw new Error('A newer request replaced this one.');
    if (!running.has(key)) break;
  }
  const source = await host.source(script.id);
  const startedAt = Date.now();
  const job = runPine({
    bars: [...request.bars],
    source,
    symbol: request.symbol,
    timeframe: pineTimeframeOf(request.timeframe),
    intervalMs: timeframeMs(request.timeframe),
    info: host.symbolInfo(request.symbol),
    inputs: pineOverrides(script.inputs, request.inputs),
  });
  running.set(key, job);
  void job.catch(() => undefined).finally(() => {
    lastRuns.set(key, { startedAt, durationMs: Date.now() - startedAt });
    if (running.get(key) === job) running.delete(key);
  });
  const { output, unsupported } = await abortable(job, request.signal);
  if (unsupported.length) host.onUnsupported(script, unsupported);
  return output;
}

export function pineStudyDefinition(script: PineScript, host: PineStudyHost): StudyDefinition {
  return {
    type: pineStudyType(script.id),
    title: script.name,
    ...(script.shortName && script.shortName !== script.name ? { shortTitle: script.shortName } : {}),
    overlay: script.overlay,
    inputs: studyInputs(script.inputs),
    computeAsync: (request) => compute(script, request, host),
  };
}
