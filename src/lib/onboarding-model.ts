import type { TourSide } from './tour-layout';
import { panelSizes, stageMinWidth, type WorkspaceState } from './workspace';

// The walkthrough's steps and the panels they need. Nothing here touches the window, so it is
// tested as it stands; `onboarding.ts` runs it.

type TourPanel = 'side' | 'inspector';

export interface TourStep {
  readonly key: string;
  readonly body: string;
  readonly title: string;
  readonly side: TourSide;
  // The panel the step points at or into; a narrow window shows only that one.
  readonly panel: TourPanel | null;
  // Selectors of the real elements. The highlight surrounds every one that is on screen.
  readonly targets: readonly string[];
}

// The tour, in the order it is given. Every count, dot and key reads this list.
export const tourSteps: readonly TourStep[] = [
  { key: 'account', title: 'Your accounts', body: 'Log in to a broker here and switch between saved accounts. The cog beside it opens Settings.', side: 'right', panel: 'side', targets: ['.side-account'] },
  { key: 'search', title: 'Find anything', body: 'Ctrl K searches every symbol and command. Under it are the other pages: Trade Copier, Signals, Automation and Journal.', side: 'right', panel: 'side', targets: ['.side-search', '.page-nav'] },
  { key: 'watchlist', title: 'Watchlist', body: 'Live prices for the symbols you follow. Drag one onto a chart to show it, or right-click it for more.', side: 'right', panel: 'side', targets: ['.side-tabs', '.side-body'] },
  { key: 'chart', title: 'The chart', body: 'Timeframes, indicators, alerts, replay and layouts are in this bar. On the chart, drag to move through time and scroll to zoom.', side: 'below', panel: null, targets: ['.stage-body > .tb'] },
  { key: 'modes', title: 'Three ways to work', body: 'Trade places and manages orders. Analysis clears the window for drawing. Backtest replays history on a simulated account.', side: 'below', panel: null, targets: ['.mode-switch'] },
  { key: 'trading', title: 'Trading panel', body: 'Equity, positions, orders and history. New Order (F9) opens the ticket, and a stop or target can be dragged on the chart. One-click trading stays off until you turn it on.', side: 'left', panel: 'inspector', targets: ['.insp'] },
  { key: 'agent', title: 'The agent', body: 'Ask it to read the chart, mark levels or backtest your rules. It works on simulated and demo accounts, never a live one.', side: 'below', panel: null, targets: ['.agent-button'] },
];

// The tour without a trading account, over the Analysis layout: nothing in it trades.
export const analysisTourSteps: readonly TourStep[] = [
  { key: 'pages', title: 'Settings and accounts', body: 'Settings, search and accounts open from here. OpenTerm stays in analysis until you connect a trading account.', side: 'below', panel: null, targets: ['.topbar > .bar-button'] },
  { key: 'symbol', title: 'Any market', body: 'Pick a market here, or press Ctrl K and type its name. Prices and history come from the OpenTerm Feed and Hyperliquid.', side: 'below', panel: null, targets: ['.topbar .symbol-button'] },
  { key: 'watchlist', title: 'Watchlist', body: 'Live prices for the markets you follow. Click one to chart it, or right-click it for more.', side: 'left', panel: 'side', targets: ['.side-tabs', '.side-body'] },
  { key: 'chart', title: 'The chart', body: 'Timeframes, indicators, alerts, replay and layouts are in this bar. On the chart, drag to move through time and scroll to zoom.', side: 'below', panel: null, targets: ['.stage-body > .tb'] },
  { key: 'drawing', title: 'Draw and measure', body: 'Trend lines, levels, shapes and notes, kept with the chart they were drawn on.', side: 'right', panel: null, targets: ['.drawing-rail'] },
  { key: 'agent', title: 'The agent', body: 'Ask it to read the chart, mark levels or test a rule on history.', side: 'below', panel: null, targets: ['.agent-button'] },
];

const analysisStep = (key: string): TourStep => analysisTourSteps.find((step) => step.key === key)!;

// The browser build has no accounts page and no agent. The people who open it have often not used
// OpenTerm before, so each part of the chart's bar gets a step of its own.
export const webTourSteps: readonly TourStep[] = [
  analysisStep('symbol'),
  analysisStep('watchlist'),
  { key: 'timeframes', title: 'Timeframes', body: 'Each button sets how much time one candle covers. The arrow lists them all; star one to keep it here. On the chart, drag to look back and scroll to zoom.', side: 'below', panel: null, targets: ['.chart-toolbar .tf-group'] },
  { key: 'indicators', title: 'Indicators', body: 'Moving averages, RSI, MACD and dozens more. Search TradingView community scripts here too, or write your own under My scripts.', side: 'below', panel: null, targets: ['.chart-toolbar .tool-split'] },
  { key: 'alerts', title: 'Alerts and events', body: 'Alert tells you when price reaches a level, also with this page closed once you allow notifications. Calendar lists the week\'s economic releases and how much each may matter.', side: 'below', panel: null, targets: ['.chart-toolbar [data-tour="alert"]', '.chart-toolbar [data-tour="calendar"]'] },
  { key: 'replay', title: 'Replay the past', body: 'Press Replay and pick a candle. The later ones are hidden, and you play the chart forward to practise reading it.', side: 'below', panel: null, targets: ['.chart-toolbar [data-tour="replay"]'] },
  { key: 'layouts', title: 'Several charts at once', body: 'Put charts side by side and choose what they keep in sync. The tabs at the top are your workspaces, and + adds another.', side: 'below', panel: null, targets: ['.chart-toolbar [data-tour="layouts"]'] },
  { ...analysisStep('drawing'), body: 'Pick a tool, then click the chart to place each point. The small arrow beside a tool opens the rest of its group. Drawings stay with their chart.' },
  { key: 'pages', title: 'Settings and help', body: 'Settings, search and this walkthrough are in this menu. Ctrl K finds any market or command from anywhere.', side: 'below', panel: null, targets: ['.topbar > .bar-button'] },
];

export const tourStepsFor = (hasTradingAccount: boolean, isWeb = false): readonly TourStep[] => isWeb ? webTourSteps : hasTradingAccount ? tourSteps : analysisTourSteps;

export const hasSeenOnboarding = (value: unknown): boolean => typeof value === 'object' && value !== null && (value as { isSeen?: unknown }).isSeen === true;

export type TourPanels = Pick<WorkspaceState, 'isSideShown' | 'isToolboxShown' | 'isAgentPanelShown'>;

// The panels as they stood before a tour that never reached its end (the app was closed or
// reloaded part-way), read back from storage so they can be put right on the next start.
export function restorePanels(value: unknown): TourPanels | null {
  const panels = typeof value === 'object' && value !== null ? (value as { panels?: Partial<Record<keyof TourPanels, unknown>> }).panels : undefined;
  if (!panels || typeof panels.isSideShown !== 'boolean' || typeof panels.isToolboxShown !== 'boolean' || typeof panels.isAgentPanelShown !== 'boolean') return null;
  return { isSideShown: panels.isSideShown, isToolboxShown: panels.isToolboxShown, isAgentPanelShown: panels.isAgentPanelShown };
}

// Which panels a step needs on screen. A window too narrow for both keeps only the one the step
// is about, the same rule the shell uses when it lets the left panel step aside.
export function panelsFor(panel: TourPanel | null, windowWidth: number): Partial<Pick<WorkspaceState, 'isSideShown' | 'isToolboxShown'>> {
  const canFitBoth = windowWidth - stageMinWidth - 40 >= panelSizes.side.min + panelSizes.inspector.min;
  if (canFitBoth) return { isSideShown: true, isToolboxShown: true };
  if (!panel) return {};
  return { isSideShown: true, isToolboxShown: panel === 'inspector' };
}
