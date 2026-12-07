import { Store } from '../store';
import { restorePlaybook, type TradingPlaybook } from './model';
import { loadPlaybookRecords, savePlaybookRecord } from './storage';

export interface PlaybookState {
  readonly isReady: boolean;
  readonly error: string | null;
  readonly playbooks: readonly TradingPlaybook[];
}

export const playbookStore = new Store<PlaybookState>({ isReady: false, error: null, playbooks: [] });

export const playbooksReady: Promise<void> = (typeof indexedDB === 'undefined' ? Promise.resolve([]) : loadPlaybookRecords())
  .then((records) => playbookStore.set({ isReady: true, playbooks: records.flatMap((record) => restorePlaybook(record) ?? []) }))
  .catch((error: Error) => playbookStore.set({ isReady: true, error: error.message }));

export const playbookById = (state: PlaybookState, id: string | null) => state.playbooks.find((candidate) => candidate.id === id);
export const playbookOf = (state: PlaybookState, conversationId: string | null) => (conversationId ? state.playbooks.find((candidate) => candidate.conversationId === conversationId) : undefined);

// The store first, so the card shows the change at once; a failed write is told, not hidden.
export function putPlaybook(next: TradingPlaybook): void {
  const { playbooks } = playbookStore.get();
  const isKnown = playbooks.some((candidate) => candidate.id === next.id);
  playbookStore.set({ error: null, playbooks: isKnown ? playbooks.map((candidate) => (candidate.id === next.id ? next : candidate)) : [...playbooks, next] });
  if (typeof indexedDB === 'undefined') return;
  savePlaybookRecord(next).catch((error: Error) => playbookStore.set({ error: `The playbook could not be saved: ${error.message}` }));
}
