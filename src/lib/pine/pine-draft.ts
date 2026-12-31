import type { PineAsk, PineDraft, PineTask } from '../../../shared/agent';
import type { PineFinding, PineNames } from './pine-lint';

// Fix and Write with AI: the user's own agent proposes a script, PineTS checks it, and what is still
// wrong goes back to the agent. Nothing here changes the editor's text; the user chooses to.

export interface PineDraftDeps {
  readonly ask: (request: PineAsk) => Promise<PineDraft>;
  readonly lint: (source: string) => Promise<readonly PineFinding[]>;
  readonly names: (version: number) => Promise<PineNames>;
  readonly onStep: (text: string) => void;
  readonly isStopped: () => boolean;
}

export interface PineJob {
  readonly task: PineTask;
  // What the user asks for, in their words.
  readonly note: string;
  // The script on screen and what is wrong with it; empty for a new one.
  readonly source: string;
  readonly findings: readonly PineFinding[];
}

export interface CheckedDraft extends PineDraft {
  readonly task: PineTask;
  readonly findings: readonly PineFinding[];
}

const MAX_TRIES = 3;

const errorCount = (findings: readonly PineFinding[]) => findings.filter((finding) => finding.severity === 'error').length;

const isBetter = (next: CheckedDraft, best: CheckedDraft) => {
  const errors = errorCount(best.findings) - errorCount(next.findings);
  return errors > 0 || (errors === 0 && next.findings.length <= best.findings.length);
};

export const problemLine = ({ text, help, line, severity }: PineFinding): string => `${line ? `Line ${line}: ` : ''}${text}${help ? ` ${help}` : ''}${severity === 'warning' ? ' (warning)' : ''}`;

const isNamespace = ([, members]: [string, ReadonlySet<string>]) => members.size > 2;

const listed = (entries: [string, ReadonlySet<string>][]) => Object.fromEntries(entries.map(([owner, members]) => [owner, [...members]]));

// Every name the engine has in the namespaces the problems mention.
export function namesFor(findings: readonly PineFinding[], names: PineNames): Record<string, string[]> {
  const mentioned = findings.map(problemLine).join('\n');
  return listed([...names].filter((entry) => isNamespace(entry) && new RegExp(`(?<![\\w.])${entry[0]}\\.\\w`).test(mentioned)));
}

const firstSteps: Record<PineTask, string> = { write: 'Writing the indicator.', repair: 'Working on the script.' };

export async function draftPine({ task, note, source, findings }: PineJob, deps: PineDraftDeps): Promise<CheckedDraft> {
  const names = await deps.names(6).catch((): PineNames => new Map());
  const notes: string[] = [];
  let best: CheckedDraft | null = null;
  let current = { source, findings };
  for (let attempt = 1; attempt <= MAX_TRIES; attempt++) {
    deps.onStep(attempt === 1 ? firstSteps[task] : `Fixing what is left, try ${attempt} of ${MAX_TRIES}.`);
    let answer: PineDraft;
    try {
      const known = task === 'write' ? listed([...names].filter(isNamespace)) : namesFor(current.findings, names);
      answer = await deps.ask({ task, note, source: current.source, names: known, problems: current.findings.map(problemLine) });
    } catch (error) {
      if (!best || deps.isStopped()) throw error;
      return best;
    }
    deps.onStep('Checking the script.');
    // Each repair adds to what was changed; each draft of a new script describes the whole of it.
    if (task === 'write' && answer.changes.length) notes.length = 0;
    notes.push(...answer.changes);
    const next: CheckedDraft = { ...answer, task, changes: [...notes], findings: await deps.lint(answer.source) };
    if (deps.isStopped()) throw new Error('Stopped.');
    if (!best || isBetter(next, best)) best = next;
    // A warning may be all the engine can do, so only errors are worth asking about again.
    if (!errorCount(next.findings)) break;
    current = next;
  }
  return best!;
}
