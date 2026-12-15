import type { Bar } from '@meridian/charts';
import { setStrategyProgress, strategyStore } from '../agent/strategy';
import { timeframeSeconds, type ChartTimeframe } from '../mt5-timeframes';
import { Store } from '../store';
import { archiveBars, readBarsAt } from './archive-reading';
import { isOpenUntil, newEntries, parseEntries } from './entries';
import { addCase, BESIDE_BARS, newPlaybook, PlaybookError, sayCase, withCard, type CaseReading, type TradingPlaybook } from './model';
import { playbookOf, playbooksReady, playbookStore, putPlaybook } from './store';

// Import entries on the setup card: a journal's trades become takes of the conversation's playbook,
// each read from the bar archive as the charts stood at its bar, with the bars beside it for the exam.

export interface ImportState {
  readonly playbookId: string | null;
  readonly summary: string | null;
}

export const importStore = new Store<ImportState>({ playbookId: null, summary: null });

const PROGRESS_EVERY = 10;

const pause = () => new Promise((resolve) => setTimeout(resolve, 0));

export async function importEntries(text: string): Promise<void> {
  const { card, setup, conversationId } = strategyStore.get();
  if (!card?.isApproved || !setup) return;
  try {
    const file = parseEntries(text);
    if (file.symbol !== setup.symbol) throw new PlaybookError(`The file is for ${file.symbol}; this card's run setup is for ${setup.symbol}.`);
    setStrategyProgress('Reading the bar archive');
    const series = new Map<ChartTimeframe, readonly Bar[]>();
    for (const timeframe of [setup.focus, ...setup.context]) {
      const bars = await archiveBars(file.symbol, timeframe);
      if (bars) series.set(timeframe, bars);
    }
    const focus = series.get(setup.focus) ?? (() => { throw new PlaybookError(`The bar archive holds no ${file.symbol} ${setup.focus} bars. Sign in to the account that has them, download the history from the chat, then import again.`); })();
    await playbooksReady;
    const now = Date.now();
    let playbook: TradingPlaybook = withCard(playbookOf(playbookStore.get(), conversationId) ?? newPlaybook(crypto.randomUUID(), card, conversationId, now), card, now);
    const fresh = newEntries(playbook.cases, file);
    const interval = timeframeSeconds(setup.focus) * 1000;
    const gap = BESIDE_BARS * interval;
    let unread = 0;
    for (const [index, entry] of fresh.entries()) {
      if (index % PROGRESS_EVERY === 0) {
        setStrategyProgress(`Reading entry ${index + 1} of ${fresh.length}`);
        await pause();
      }
      const readings = readBarsAt(file.symbol, series, entry.time);
      if (!readings.length) {
        unread++;
        continue;
      }
      const base = { symbol: file.symbol, side: entry.side, ticket: null, marks: [] } as const;
      playbook = addCase(playbook, { ...base, source: 'journal', decision: 'take', time: entry.time, levels: entry.levels, pairedWith: null, readings }, now);
      const takeId = playbook.cases[playbook.cases.length - 1].id;
      if (entry.said) playbook = sayCase(playbook, takeId, entry.said, now);
      const beside = (time: number, read: readonly CaseReading[]) => {
        if (read.length) playbook = addCase(playbook, { ...base, source: 'beside', decision: 'skip', time, levels: null, pairedWith: takeId, readings: read }, now);
      };
      beside(entry.time - gap, readBarsAt(file.symbol, series, entry.time - gap));
      if (isOpenUntil(focus, interval, entry, entry.time + gap)) beside(entry.time + gap, readBarsAt(file.symbol, series, entry.time + gap));
    }
    putPlaybook(playbook);
    const held = file.entries.length - fresh.length;
    const added = fresh.length - unread;
    const parts = [`${added} ${added === 1 ? 'entry' : 'entries'} imported`, held ? `${held} already here` : '', unread ? `${unread} outside the archive's bars and left out` : ''];
    importStore.set({ playbookId: playbook.id, summary: `${parts.filter(Boolean).join('; ')}.` });
    setStrategyProgress(null);
  } catch (error) {
    setStrategyProgress(null, (error as Error).message);
  }
}
