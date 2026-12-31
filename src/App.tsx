import { useEffect, useLayoutEffect, useState } from 'react';
import { isWeb } from './lib/platform';
import { JournalingNotice } from './components/journaling/JournalingNotice';
import { PriceAlertNotice } from './components/PriceAlertNotice';
import { ChartWorkspace } from './components/ChartWorkspace';
import { ContextMenuHost } from './components/ContextMenu';
import { ChartPopouts } from './components/chart/ChartPopout';
import { TimeframePromptHost } from './components/chart/TimeframePrompt';
import { SymbolPromptHost } from './components/chart/SymbolPrompt';
import { SurfacePortal } from './components/ui/Surface';
import { focusedPopoutWindow } from './lib/popouts';
import { Toolbar } from './components/Toolbar';
import { HintBubble } from './components/ui/Hint';
import { DialogFailure, onDemand } from './components/ui/OnDemand';
import { ConfirmHost } from './components/ui/ConfirmDialog';
import { OnboardingHost } from './components/onboarding/OnboardingHost';
import { ResizeGrip, panelVariables } from './components/ui/ResizeGrip';
import { ControlCluster } from './components/shell/ControlCluster';
import { Inspector } from './components/shell/Inspector';
import { NoticeChip } from './components/shell/NoticeChip';
import { OutcomeBanner } from './components/shell/OutcomeBanner';
import { SidePanel } from './components/shell/SidePanel';
import { TopBar } from './components/shell/TopBar';
import { TradeActivity } from './components/shell/TradeActivity';
import { TradeHeader } from './components/shell/TradeHeader';
import { WindowButtons } from './components/shell/WindowButtons';
import { CommandPalette } from './components/shell/CommandPalette';
import { handleShortcut } from './lib/commands';
import { confirmStore } from './lib/confirm';
import { palette, togglePalette } from './lib/palette';
import { modeOf } from './lib/backtest/runtime';
import { visibleChartIds } from './lib/chart-tabs';
import { useStore } from './lib/store';
import { hasWindowButtons } from './lib/window-frame';
import { activeTab, closeDialog, pages, panelSizes, stageMinWidth, workspace, type Dialog, type SizedPanel, type WorkspaceState } from './lib/workspace';

// Loaded when idle in this order, so the tickets a trader opens first come first.
const OrderDialog = onDemand(() => import('./components/dialogs/OrderDialog').then((module) => module.OrderDialog), DialogFailure);
const ModifyPositionDialog = onDemand(() => import('./components/dialogs/ModifyDialogs').then((module) => module.ModifyPositionDialog), DialogFailure);
const ModifyOrderDialog = onDemand(() => import('./components/dialogs/ModifyDialogs').then((module) => module.ModifyOrderDialog), DialogFailure);
const IndicatorsDialog = onDemand(() => import('./components/dialogs/IndicatorsDialog').then((module) => module.IndicatorsDialog), DialogFailure);
const PineEditorDialog = onDemand(() => import('./components/dialogs/PineEditorDialog').then((module) => module.PineEditorDialog), DialogFailure);
const SymbolsDialog = onDemand(() => import('./components/dialogs/MiscDialogs').then((module) => module.SymbolsDialog), DialogFailure);
const CloseByDialog = onDemand(() => import('./components/dialogs/CloseByDialog').then((module) => module.CloseByDialog), DialogFailure);
const BacktestDialog = onDemand(() => import('./components/backtest/BacktestDialog').then((module) => module.BacktestDialog), DialogFailure);
const SyntheticsDialog = onDemand(() => import('./components/dialogs/SyntheticsDialog').then((module) => module.SyntheticsDialog), DialogFailure);
const PriceAlertsDialog = onDemand(() => import('./components/dialogs/PriceAlertsDialog').then((module) => module.PriceAlertsDialog), DialogFailure);
const ManagePositionDialog = onDemand(() => import('./components/dialogs/ManagePositionDialog').then((module) => module.ManagePositionDialog), DialogFailure);
const DrawingObjectsDialog = onDemand(() => import('./components/dialogs/DrawingObjectsDialog').then((module) => module.DrawingObjectsDialog), DialogFailure);
const WorkspacePresetDialog = onDemand(() => import('./components/dialogs/WorkspacePresetDialog').then((module) => module.WorkspacePresetDialog), DialogFailure);
const EconomicCalendarDialog = onDemand(() => import('./components/dialogs/EconomicCalendarDialog').then((module) => module.EconomicCalendarDialog), DialogFailure);
const BacktestPositionDialog = onDemand(() => import('./components/backtest/BacktestTickets').then((module) => module.BacktestPositionDialog), DialogFailure);
const BacktestOrderEditDialog = onDemand(() => import('./components/backtest/BacktestTickets').then((module) => module.BacktestOrderEditDialog), DialogFailure);
const SymbolSpecificationDialog = onDemand(() => import('./components/dialogs/SymbolSpecificationDialog').then((module) => module.SymbolSpecificationDialog), DialogFailure);

const AgentPanel = onDemand(() => import('./components/agent/AgentPanel').then((module) => module.AgentPanel));
const SignalsPage = onDemand(() => import('./components/pages/SignalsPage').then((module) => module.SignalsPage));
const SettingsPage = onDemand(() => import('./components/pages/SettingsPage').then((module) => module.SettingsPage));
const AccountsPage = onDemand(() => import('./components/pages/AccountsPage').then((module) => module.AccountsPage));
const BacktestPanel = onDemand(() => import('./components/backtest/BacktestPanel').then((module) => module.BacktestPanel));
const AutomationPage = onDemand(() => import('./components/pages/AutomationPage').then((module) => module.AutomationPage));
const JournalingPage = onDemand(() => import('./components/pages/JournalingPage').then((module) => module.JournalingPage));
const TradeCopierPage = onDemand(() => import('./components/pages/TradeCopierPage').then((module) => module.TradeCopierPage));

interface ActiveDialogProps {
  dialog: Dialog;
}

function ActiveDialog({ dialog }: ActiveDialogProps) {
  switch (dialog.kind) {
    case 'order':
      return <OrderDialog initialSymbol={dialog.symbol} initialVolume={dialog.volume} initialPrice={dialog.price} initialType={dialog.type} />;
    case 'closeBy': return <CloseByDialog ticket={dialog.ticket} />;
    case 'manage': return <ManagePositionDialog ticket={dialog.ticket} />;
    case 'modifyPosition':
      return <ModifyPositionDialog ticket={dialog.ticket} />;
    case 'modifyOrder':
      return <ModifyOrderDialog ticket={dialog.ticket} />;
    case 'symbols':
      return <SymbolsDialog />;
    case 'specification': return <SymbolSpecificationDialog symbol={dialog.symbol} />;
    case 'objects': return <DrawingObjectsDialog chartId={dialog.chartId} />;
    case 'profile': return <WorkspacePresetDialog />;
    case 'template': return <WorkspacePresetDialog chartId={dialog.chartId} />;
    case 'alerts': return <PriceAlertsDialog />;
    case 'synthetics': return <SyntheticsDialog name={dialog.name} formula={dialog.formula} />;
    case 'calendar': return <EconomicCalendarDialog />;
    case 'indicators': return <IndicatorsDialog initialSection={dialog.section} />;
    case 'pineEditor': return <PineEditorDialog scriptId={dialog.scriptId} isDescribed={dialog.isDescribed} />;
    case 'backtests': return <BacktestDialog />;
    case 'backtestPosition': return <BacktestPositionDialog ticket={dialog.ticket} />;
    case 'backtestOrderEdit': return <BacktestOrderEditDialog ticket={dialog.ticket} />;
  }
}

interface DialogHostProps {
  dialog: Dialog;
}

// A dialog opens in the window it was asked for from: a chart's pop-out window or the main one.
// Closing that window closes the dialog with it.
function DialogHost({ dialog }: DialogHostProps) {
  const [view] = useState(focusedPopoutWindow);
  useEffect(() => {
    if (!view) return;
    const close = () => closeDialog();
    view.addEventListener('pagehide', close);
    return () => view.removeEventListener('pagehide', close);
  }, [view]);
  return <SurfacePortal view={view}><ActiveDialog dialog={dialog} /></SurfacePortal>;
}

type Slot = 'side' | 'inspector' | 'agent' | 'none';

function useWindowWidth(): number {
  const [width, setWidth] = useState(window.innerWidth);
  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return width;
}

interface Frame {
  readonly left: Slot;
  readonly right: Slot;
  // The chart runs under the left panel: one chart, edge to edge, with the glass over it.
  readonly isUnder: boolean;
}

const isUtilityPage = (page: WorkspaceState['page']) => pages.some((item) => item.key === page && item.isUtility);

// Which panel sits on each edge. The agent panel takes an edge whole, covering the panel that
// lives there, so the chart never has to share its width with three panels.
function frameOf(state: WorkspaceState, page: WorkspaceState['page']): Frame {
  const mode = modeOf(state);
  const agent = state.isAgentPanelShown && page === 'trading' ? state.dock.sides.agent : null;
  if (page !== 'trading') return { left: 'side', right: 'none', isUnder: false };
  const tab = activeTab(state);
  const isSingle = !tab || visibleChartIds(tab).length < 2 || state.isChartMaximized;
  if (mode === 'trade') {
    const left = agent === 'left' ? 'agent' : state.isSideShown ? 'side' : 'none';
    return { left, right: agent === 'right' ? 'agent' : state.isToolboxShown ? 'inspector' : 'none', isUnder: left === 'side' && isSingle };
  }
  const own = mode === 'analysis' ? (state.isSideShown ? 'side' : 'none') : state.isBacktestPanelShown ? 'inspector' : 'none';
  return { left: agent === 'left' ? 'agent' : 'none', right: agent === 'right' ? 'agent' : own, isUnder: false };
}

const widthOf = (slot: Slot, widths: WorkspaceState['panelWidths']) => slot === 'none' ? 0 : widths[slot] + 20;

interface Fit {
  readonly frame: Frame;
  readonly widths: WorkspaceState['panelWidths'];
}

// A narrow window never squeezes the chart: remembered widths give way first, down to each
// panel's narrowest, and when two panels still cannot share the window the left one steps aside.
// It stays one press away, in the cluster's menu.
function fitted(frame: Frame, saved: WorkspaceState['panelWidths'], windowWidth: number, isChartShown: boolean): Fit {
  const slots = [frame.left, frame.right].filter((slot): slot is SizedPanel => slot !== 'none');
  if (!isChartShown || !slots.length) return { frame, widths: saved };
  const room = windowWidth - stageMinWidth - slots.length * 20;
  const wanted = slots.reduce((sum, slot) => sum + saved[slot], 0);
  const narrowest = slots.reduce((sum, slot) => sum + panelSizes[slot].min, 0);
  if (wanted <= room) return { frame, widths: saved };
  if (narrowest > room && slots.length === 2) return fitted({ ...frame, left: 'none', isUnder: false }, saved, windowWidth, isChartShown);
  const spare = Math.max(0, room - narrowest);
  const give = wanted - narrowest;
  const widths = { ...saved };
  for (const slot of slots) widths[slot] = Math.round(panelSizes[slot].min + (give > 0 ? (saved[slot] - panelSizes[slot].min) * spare / give : 0));
  return { frame, widths };
}

// The window is one stacking context: the chart edge to edge at the back, glass panels floating
// over it, popovers and dialogs in front. Trade, Analysis and Backtest move the same elements.
export function App() {
  const state = useStore(workspace, (current) => current);
  const mode = modeOf(state);
  const isAnalysis = state.isAnalysisMode;
  const page = isAnalysis && !isUtilityPage(state.page) ? 'trading' : state.page;
  const isTrading = page === 'trading';
  const windowWidth = useWindowWidth();
  const { frame, widths } = fitted(frameOf(state, page), state.panelWidths, windowWidth, isTrading);
  const isSideOnScreen = frame.left === 'side' || frame.right === 'side';
  const isAgentOnScreen = frame.left === 'agent' || frame.right === 'agent';
  const hasTopBar = isTrading && mode !== 'trade';

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        togglePalette();
        return;
      }
      if (!workspace.get().dialog && !palette.get().isOpen && !confirmStore.get().queue.length) {
        handleShortcut(event);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // One variable per panel on the root: a resize drag writes it directly, and everything that
  // depends on a width reads it.
  useLayoutEffect(() => {
    for (const panel of Object.keys(panelVariables) as SizedPanel[]) document.documentElement.style.setProperty(panelVariables[panel], `${widths[panel]}px`);
  }, [widths.side, widths.inspector, widths.agent]);

  const room = (panel: SizedPanel) => () => {
    const other = frame.left === panel ? frame.right : frame.left;
    return window.innerWidth - stageMinWidth - widthOf(other, widths) - 20;
  };
  const edgeOf = (panel: Slot) => frame.left === panel ? 'left' : 'right';

  return (
    <div className={`app${isAnalysis ? ' is-analysis' : ''}${state.isBacktestMode ? ' is-backtest' : ''}`} data-mode={mode} data-page={page} data-left={frame.left} data-right={frame.right} data-under={frame.isUnder ? 'on' : 'off'}>
      <a className="skip-link" href="#stage">Skip to the chart</a>
      {/* The stage stays mounted under every page and mode, so the charts survive a switch. */}
      <main id="stage" className={`stage mv${isTrading ? '' : ' is-offstage'}`} aria-hidden={!isTrading} aria-label="Charts">
        <h1 className="sr-only">{isWeb ? 'OpenTerm Charts' : 'OpenTerm'}</h1>
        {mode === 'trade' && <TradeHeader />}
        <div className="stage-body">
          <ChartWorkspace />
          {isTrading && <Toolbar />}
          {isTrading && mode !== 'backtest' && <OutcomeBanner />}
          <div className="stage-notices">
            {mode !== 'backtest' && <TradeActivity />}
            <NoticeChip />
          </div>
        </div>
      </main>
      {hasTopBar && <TopBar />}
      {isTrading && mode === 'trade' && <ControlCluster isSideOnScreen={isSideOnScreen} />}
      {isSideOnScreen && <SidePanel hasNavigation={!hasTopBar} />}
      {frame.right === 'inspector' && (mode === 'backtest' ? <aside className="glass insp mv" aria-label="Backtest panel"><BacktestPanel /></aside> : <Inspector />)}
      {isAgentOnScreen && <aside className={`glass agent-dock mv is-${edgeOf('agent')}`} aria-label="AI Agent"><AgentPanel /></aside>}
      {/* Grips sit beside the panels they size, positioned against the window, so their landmark takes no box. */}
      {isTrading && (
        <div className="panel-grips" role="region" aria-label="Panel sizes">
          {isSideOnScreen && <ResizeGrip panel="side" edge={edgeOf('side')} label="Resize the side panel" room={room('side')} />}
          {frame.right === 'inspector' && <ResizeGrip panel="inspector" edge="right" label={mode === 'backtest' ? 'Resize the backtest panel' : 'Resize the trading panel'} room={room('inspector')} />}
          {isAgentOnScreen && <ResizeGrip panel="agent" edge={edgeOf('agent')} label="Resize the agent panel" room={room('agent')} />}
        </div>
      )}
      {!isTrading && (
        <div className="page scroll">
          {page === 'copier' && <TradeCopierPage />}
          {page === 'signals' && <SignalsPage />}
          {page === 'automation' && <AutomationPage />}
          {page === 'journaling' && <JournalingPage />}
          {page === 'accounts' && <AccountsPage />}
          {page === 'settings' && <SettingsPage />}
        </div>
      )}
      {hasWindowButtons && <div className="window-grab" aria-hidden />}
      {hasWindowButtons && <WindowButtons />}
      <PriceAlertNotice />
      <JournalingNotice />
      {state.dialog && <DialogHost dialog={state.dialog} />}
      <CommandPalette />
      <OnboardingHost />
      <ConfirmHost />
      <ChartPopouts />
      <ContextMenuHost />
      <TimeframePromptHost />
      <SymbolPromptHost />
      <HintBubble />
    </div>
  );
}
