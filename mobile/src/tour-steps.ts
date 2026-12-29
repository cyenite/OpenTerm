import type { CardSide } from '../../src/lib/tour-layout';
import type { AppTab } from './components/TabBar';

export interface PhoneTourStep {
  readonly key: string;
  // The tab the step is on; it opens while the step shows.
  readonly tab: AppTab;
  readonly body: string;
  readonly title: string;
  readonly side: CardSide;
  // Shows the drawing tools for as long as the step does.
  readonly hasDrawDock?: boolean;
  // Selectors of the real elements. The highlight surrounds every one that is on screen.
  readonly targets: readonly string[];
}

// The phone's walkthrough, in the order it is given. The chart's buttons are pictures without
// names, so each step says what one opens and how it is used.
export const phoneTourSteps: readonly PhoneTourStep[] = [
  { key: 'market', tab: 'chart', title: 'Pick a market', body: 'Tap the name to choose another market. Swipe sideways across this bar for the next one in your list.', side: 'below', targets: ['.top-bar'] },
  { key: 'touch', tab: 'chart', title: 'Move around the chart', body: 'Drag to look back and pinch to zoom. Hold your finger still to read a candle, or to set an alert at that price.', side: 'over', targets: ['.chart-cell.is-primary'] },
  { key: 'frames', tab: 'chart', title: 'Timeframe and chart type', body: 'These buttons set how much time one candle covers, and the arrow lists them all. The picture after it switches candles to bars or a line.', side: 'above', targets: ['.tool-frames', '.frame-more', '[data-tour="type"]'] },
  { key: 'draw', tab: 'chart', title: 'Draw on the chart', body: 'The pencil opens these tools. Pick one, then tap the chart to place each point. The first button shows every group of tools, and Done puts them away.', side: 'above', hasDrawDock: true, targets: ['.draw-dock', '[data-tour="draw"]'] },
  { key: 'indicators', tab: 'chart', title: 'Indicators and objects', body: 'Add averages, RSI, MACD and many more here. The button beside it lists everything on the chart, to hide, lock or remove.', side: 'above', targets: ['[data-tour="indicators"]', '[data-tour="objects"]'] },
  { key: 'more', tab: 'chart', title: 'More tools', body: 'Compare markets, go to a date, replay the past bar by bar, share a picture, or put several charts on screen.', side: 'above', targets: ['[data-tour="more"]'] },
  { key: 'sessions', tab: 'chart', title: 'Sessions and events', body: 'See which sessions are open and what is coming up for this market. Tap it for the day\'s range and more.', side: 'above', targets: ['.session-tray'] },
  { key: 'markets', tab: 'today', title: 'Today and Markets', body: 'Today shows what is moving and what is coming up. Markets has your watchlists and a search for everything else.', side: 'above', targets: ['[data-tour="tab-today"]', '[data-tour="tab-markets"]'] },
  { key: 'alerts', tab: 'alerts', title: 'Alerts', body: 'Set a price and be told when the market reaches it. Every alert you have set is listed here.', side: 'above', targets: ['[data-tour="tab-alerts"]'] },
  { key: 'menu', tab: 'menu', title: 'Menu', body: 'Your account, theme and colours are here, and so is this walkthrough when you want it again.', side: 'above', targets: ['[data-tour="tab-menu"]'] },
];
