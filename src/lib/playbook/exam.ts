import { agentLabel, agentStore, sendToAgent } from '../agent/agent';
import { formatChartTime } from '../agent/chart-tools-model';
import { runStore } from '../agent/run';
import { fail, type Args } from '../agent/tool-support';
import { symbolDigits } from '../feed-symbols';
import { Store } from '../store';
import { examMessage, examTokens, planExam, scoreExam, type ExamPlan } from './exam-model';
import { addExam, caseDecisions, examModes, type CaseDecision, type ExamMode } from './model';
import type { RecallFormat } from './recall';
import { playbookById, playbookStore, putPlaybook } from './store';

// Running an exam in the panel's own conversation: one message a batch, answered by the agent with
// exam_answer; when its turn ends the next batch goes, and after the last the score is kept on the
// playbook. It spends the user's own agent, so nothing is sent before they have seen the estimate.

export interface ExamEstimate {
  readonly mode: ExamMode;
  readonly tokens: number;
  readonly moments: number;
  readonly messages: number;
}

export interface ExamState {
  readonly playbookId: string | null;
  readonly error: string | null;
  readonly mode: ExamMode;
  // The message the agent is answering, from 1; 0 while the user is still reading the estimates.
  readonly message: number;
  readonly messages: number;
  readonly estimates: readonly ExamEstimate[];
}

const idle: ExamState = { playbookId: null, error: null, mode: 'recalled', message: 0, messages: 0, estimates: [] };

export const examStore = new Store<ExamState>(idle);

export const isExamRunning = (state: ExamState) => state.playbookId !== null && state.message > 0;

let plan: ExamPlan | null = null;
let answers = new Map<string, CaseDecision>();
let wasBusy = false;

const isBusy = () => !!agentStore.get().conversation?.isRunning;

function formatFor(symbol: string): RecallFormat {
  return { digits: symbolDigits(symbol), time: formatChartTime };
}

// An error stays with its playbook, so that playbook's card is the one that shows it.
function stop(error: string | null = null): void {
  plan = null;
  answers = new Map();
  examStore.set({ ...idle, error, playbookId: error ? examStore.get().playbookId : null });
}

// What an exam of this playbook would send, for each mode, before anything is sent.
export function proposeExam(playbookId: string): void {
  const playbook = playbookById(playbookStore.get(), playbookId);
  if (!playbook) return;
  try {
    plan = planExam(playbook.cases);
    const format = formatFor(playbook.cases[0].symbol);
    const moments = plan.batches.flat().length;
    examStore.set({ ...idle, playbookId, estimates: examModes.map((mode) => ({ mode: mode.key, tokens: examTokens(playbook, plan!, mode.key, format), moments, messages: plan!.batches.length })) });
  } catch (error) {
    stop((error as Error).message);
  }
}

export function cancelExam(): void {
  stop();
}

async function send(index: number): Promise<void> {
  const { playbookId, mode } = examStore.get();
  const playbook = playbookById(playbookStore.get(), playbookId);
  if (!plan || !playbook) return stop('The playbook is no longer there.');
  examStore.set({ message: index + 1, messages: plan.batches.length });
  const isSent = await sendToAgent(examMessage(playbook, plan, index, mode, formatFor(playbook.cases[0].symbol)));
  if (!isSent) stop('The exam could not be sent to the agent.');
}

export async function startExam(mode: ExamMode): Promise<void> {
  if (!plan || !examStore.get().playbookId) return;
  const run = runStore.get().state;
  if (run !== 'off' && run !== 'finished') return stop('A run is going. End it from the run bar, then start the exam.');
  if (isBusy()) return stop('Wait for the agent to finish its turn, then start the exam.');
  answers = new Map();
  examStore.set({ mode, estimates: [], error: null });
  await send(0);
}

function finish(): void {
  const { playbookId, mode } = examStore.get();
  const playbook = playbookById(playbookStore.get(), playbookId);
  const view = agentStore.get().view;
  if (plan && playbook) putPlaybook(addExam(playbook, scoreExam(plan, answers, mode, view ? agentLabel(view) : 'AI agent', Date.now())));
  stop();
}

// The agent's turn has ended: on to the next message, or the score.
function advance(): void {
  const state = examStore.get();
  if (!plan || !isExamRunning(state)) return;
  const asked = plan.batches[state.message - 1];
  if (!asked.some((moment) => answers.has(moment.id))) return stop('The agent ended its turn without answering the exam, so nothing was scored. Check that it lists the exam_answer tool, then try again.');
  if (state.message >= plan.batches.length) finish();
  else void send(state.message);
}

agentStore.subscribe(() => {
  const busy = isBusy();
  if (wasBusy && !busy) advance();
  wasBusy = busy;
});

// exam_answer: the agent's decisions for the moments of the message it was sent.
export function examAnswerTool(args: Args) {
  const state = examStore.get();
  if (!plan || !isExamRunning(state)) fail('No exam is running; exam_answer only answers a message that starts [Exam.');
  const asked = plan!.batches[state.message - 1];
  const given = Array.isArray(args.answers) ? args.answers : fail('answers lists {id, decision} for every moment of the exam message.');
  const unknown: string[] = [];
  for (const answer of given as Args[]) {
    const id = typeof answer?.id === 'string' ? answer.id.trim() : '';
    const decision = caseDecisions.find((candidate) => candidate.key === answer?.decision)?.key ?? fail(`decision for ${id || 'a moment'} must be "take" or "skip".`);
    if (asked.some((moment) => moment.id === id)) answers.set(id, decision);
    else unknown.push(id);
  }
  const missing = asked.filter((moment) => !answers.has(moment.id)).map((moment) => moment.id);
  return {
    recorded: asked.length - missing.length,
    ...(missing.length ? { missing, next: 'Call exam_answer again with the missing ids.' } : { next: 'All answered. End your turn; the app sends the next exam message or the score.' }),
    ...(unknown.length ? { notInThisMessage: unknown } : {}),
  };
}
