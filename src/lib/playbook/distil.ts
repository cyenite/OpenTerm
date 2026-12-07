import { agentStore, sendToAgent } from '../agent/agent';
import { formatChartTime } from '../agent/chart-tools-model';
import { runStore } from '../agent/run';
import { fail, type Args } from '../agent/tool-support';
import { symbolDigits } from '../feed-symbols';
import { Store } from '../store';
import { examStore, isExamRunning } from './exam';
import { addJudgment, decideJudgment, distilMessage, editJudgment, removeJudgment } from './judgment';
import { PlaybookError, type TradingPlaybook } from './model';
import { playbookById, playbookOf, playbookStore, putPlaybook } from './store';

// Judgment on the card: the trader's own items, and Distil, which asks the agent to read the cases
// and propose items with playbook_note for the trader to approve, edit or reject.

export interface DistilState {
  readonly playbookId: string | null;
  readonly error: string | null;
}

export const distilStore = new Store<DistilState>({ playbookId: null, error: null });

function change(playbookId: string, apply: (playbook: TradingPlaybook) => TradingPlaybook): void {
  const playbook = playbookById(playbookStore.get(), playbookId);
  if (!playbook) return;
  try {
    putPlaybook(apply(playbook));
    distilStore.set({ playbookId, error: null });
  } catch (error) {
    distilStore.set({ playbookId, error: (error as Error).message });
  }
}

export const addOwnJudgment = (playbookId: string, text: string) => change(playbookId, (playbook) => addJudgment(playbook, { text, author: 'trader', caseIds: [] }, Date.now()));
export const approveJudgment = (playbookId: string, id: string) => change(playbookId, (playbook) => decideJudgment(playbook, id, 'approved', Date.now()));
export const rejectJudgment = (playbookId: string, id: string) => change(playbookId, (playbook) => decideJudgment(playbook, id, 'rejected', Date.now()));
export const rewordJudgment = (playbookId: string, id: string, text: string) => change(playbookId, (playbook) => editJudgment(playbook, id, text, Date.now()));
export const dropJudgment = (playbookId: string, id: string) => change(playbookId, (playbook) => removeJudgment(playbook, id, Date.now()));

const messageFor = (playbook: TradingPlaybook) => distilMessage(playbook, { digits: symbolDigits(playbook.cases[0]?.symbol ?? ''), time: formatChartTime });

// What Distil would send, in tokens (characters over four); null while there is too little to read.
export function distilTokens(playbook: TradingPlaybook): number | null {
  try {
    return Math.round(messageFor(playbook).length / 4);
  } catch {
    return null;
  }
}

export async function startDistil(playbookId: string): Promise<void> {
  const playbook = playbookById(playbookStore.get(), playbookId);
  if (!playbook) return;
  const refuse = (error: string) => distilStore.set({ playbookId, error });
  const run = runStore.get().state;
  if (run !== 'off' && run !== 'finished') return refuse('A run is going. End it from the run bar, then distil.');
  if (isExamRunning(examStore.get())) return refuse('An exam is running. Wait for its score, then distil.');
  if (agentStore.get().conversation?.isRunning) return refuse('Wait for the agent to finish its turn, then distil.');
  try {
    distilStore.set({ playbookId, error: null });
    if (!(await sendToAgent(messageFor(playbook)))) refuse('The cases could not be sent to the agent.');
  } catch (error) {
    refuse((error as Error).message);
  }
}

// playbook_note: the agent's proposal, kept as proposed until the trader decides.
export function playbookNoteTool(args: Args) {
  const playbook = playbookOf(playbookStore.get(), agentStore.get().conversation?.id ?? null) ?? fail('This conversation has no playbook yet; the user teaches one from the run setup card.');
  const text = typeof args.text === 'string' ? args.text : '';
  const cases = Array.isArray(args.cases) ? args.cases.filter((id): id is string => typeof id === 'string') : [];
  try {
    const next = addJudgment(playbook, { text, author: 'agent', caseIds: cases }, Date.now());
    putPlaybook(next);
    return { id: next.judgment[next.judgment.length - 1].id, state: 'proposed', next: 'The trader approves, edits or rejects it on the playbook card. Until then it is not part of the playbook.' };
  } catch (error) {
    if (error instanceof PlaybookError) fail(error.message);
    throw error;
  }
}
