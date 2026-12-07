import { formatChartTime } from '../agent/chart-tools-model';
import { casesSection } from './recall';
import { readTimeframes, sessionChart } from './reading';
import { playbookOf, playbooksReady, playbookStore } from './store';

// The playbook's part of a run's wake: the conversation's taught cases nearest the bar the agent
// wakes on, read on the timeframes those cases were saved with. Null when there is nothing to add;
// a wake is never held up or lost over it.
export async function playbookWakeSection(conversationId: string | null, symbol: string, time: number, digits: number): Promise<string | null> {
  try {
    await playbooksReady;
    const playbook = playbookOf(playbookStore.get(), conversationId);
    if (!playbook?.cases.length) return null;
    const chart = sessionChart(symbol);
    if (!chart) return null;
    const timeframes = [...new Set(playbook.cases.flatMap((item) => item.readings.map((reading) => reading.timeframe)))];
    const readings = (await readTimeframes(chart, timeframes)).flatMap(({ timeframe, features }) => (features ? [{ timeframe, features }] : []));
    return casesSection(playbook, { time, readings }, { digits, time: formatChartTime });
  } catch {
    return null;
  }
}
