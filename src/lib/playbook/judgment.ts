import { isBeside, PlaybookError, type JudgmentAuthor, type JudgmentItem, type JudgmentState, type TradingPlaybook } from './model';
import { caseLines, type RecallFormat } from './recall';

// The playbook's judgment: rules of thumb in the trader's words, and the agent's proposals from
// their cases, which count only once the trader approves them. Pure.

export interface JudgmentDraft {
  readonly text: string;
  readonly author: JudgmentAuthor;
  readonly caseIds: readonly string[];
}

export const DISTIL_MARKER = '[Distil';
export const MIN_DISTIL_ENTRIES = 3;
export const MAX_PROPOSALS = 3;

const MAX_TEXT = 400;
const MAX_ITEMS = 30;
const MAX_PENDING = 5;
const ITEM_PREFIX = 'J';
const DISTIL_CASES = 60;

const numberOf = (id: string) => Number(id.slice(ITEM_PREFIX.length)) || 0;
const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export const approvedJudgment = (playbook: TradingPlaybook) => playbook.judgment.filter((item) => item.state === 'approved');
export const proposedJudgment = (playbook: TradingPlaybook) => playbook.judgment.filter((item) => item.state === 'proposed');

// The trader's own item stands at once; the agent's waits for them. Something they rejected, or
// already hold, is refused, so the same proposal does not come back.
export function addJudgment(playbook: TradingPlaybook, draft: JudgmentDraft, now: number): TradingPlaybook {
  const text = draft.text.trim().slice(0, MAX_TEXT);
  if (!text) throw new PlaybookError('A judgment item needs its text.');
  const same = playbook.judgment.find((item) => plain(item.text) === plain(text));
  if (same) throw new PlaybookError(same.state === 'rejected' ? 'The trader rejected this before; do not propose it again.' : `This is already item ${same.id}.`);
  if (playbook.judgment.filter((item) => item.state !== 'rejected').length >= MAX_ITEMS) throw new PlaybookError(`A playbook holds at most ${MAX_ITEMS} judgment items; remove one first.`);
  if (draft.author === 'agent' && proposedJudgment(playbook).length >= MAX_PENDING) throw new PlaybookError(`${MAX_PENDING} proposals are waiting for the trader; propose no more until they have decided.`);
  const known = new Set(playbook.cases.map((item) => item.id));
  const unknown = draft.caseIds.filter((id) => !known.has(id));
  if (unknown.length) throw new PlaybookError(`There is no case ${unknown.join(', ')} in "${playbook.name}".`);
  const id = `${ITEM_PREFIX}${Math.max(0, ...playbook.judgment.map((item) => numberOf(item.id))) + 1}`;
  const state: JudgmentState = draft.author === 'trader' ? 'approved' : 'proposed';
  return { ...playbook, updatedAt: now, judgment: [...playbook.judgment, { id, text, state, author: draft.author, isEdited: false, caseIds: [...new Set(draft.caseIds)] }] };
}

function change(playbook: TradingPlaybook, id: string, apply: (item: JudgmentItem) => JudgmentItem, now: number): TradingPlaybook {
  if (!playbook.judgment.some((item) => item.id === id)) throw new PlaybookError(`There is no judgment item ${id} in "${playbook.name}".`);
  return { ...playbook, updatedAt: now, judgment: playbook.judgment.map((item) => (item.id === id ? apply(item) : item)) };
}

export function decideJudgment(playbook: TradingPlaybook, id: string, state: Exclude<JudgmentState, 'proposed'>, now: number): TradingPlaybook {
  return change(playbook, id, (item) => ({ ...item, state }), now);
}

// The trader's rewording approves the item as they wrote it.
export function editJudgment(playbook: TradingPlaybook, id: string, text: string, now: number): TradingPlaybook {
  const wording = text.trim().slice(0, MAX_TEXT);
  if (!wording) throw new PlaybookError('A judgment item needs its text.');
  return change(playbook, id, (item) => ({ ...item, text: wording, state: 'approved', isEdited: true }), now);
}

export function removeJudgment(playbook: TradingPlaybook, id: string, now: number): TradingPlaybook {
  if (!playbook.judgment.some((item) => item.id === id)) throw new PlaybookError(`There is no judgment item ${id} in "${playbook.name}".`);
  return { ...playbook, updatedAt: now, judgment: playbook.judgment.filter((item) => item.id !== id) };
}

// The approved items as the agent reads them, or nothing.
export function judgmentLines(playbook: TradingPlaybook): string[] {
  const items = approvedJudgment(playbook);
  if (!items.length) return [];
  return ['The trader\'s judgment, in their words or approved by them:', ...items.map((item) => `- ${item.id}: ${item.text}${item.caseIds.length ? ` (cases ${item.caseIds.join(', ')})` : ''}`)];
}

// The message that asks the agent to read the cases and propose judgment items.
export function distilMessage(playbook: TradingPlaybook, format: RecallFormat): string {
  const takes = playbook.cases.filter((item) => item.decision === 'take');
  if (takes.length < MIN_DISTIL_ENTRIES) throw new PlaybookError(`Distilling needs at least ${MIN_DISTIL_ENTRIES} taught entries; this playbook has ${takes.length}.`);
  const shown = playbook.cases.slice(-DISTIL_CASES);
  const held = playbook.judgment.map((item) => `- ${item.id} (${item.state}): ${item.text}`);
  const beside = shown.some(isBeside) ? ' A bar beside an entry is one of the same setup they did not enter on: what separates it from the entry is their timing.' : '';
  return [
    `${DISTIL_MARKER} "${playbook.name}"] Read this trader's cases and propose up to ${MAX_PROPOSALS} judgment items: rules of thumb their written rules do not state, which would help you decide as they do. Place no trade and call no chart tool. Propose each with playbook_note, naming the cases it rests on. Build on what they said; where they said nothing, say what the cases share and word it as your reading ("You seem to..."). One item, one idea, at most two sentences. Propose nothing they already hold or rejected. They approve, edit or reject each on the playbook card; until then it is not part of the playbook.${beside}`,
    held.length ? `Held already:\n${held.join('\n')}` : '',
    `Their cases:\n${caseLines(playbook.cases, shown, format).join('\n')}`,
  ].filter(Boolean).join('\n\n');
}
