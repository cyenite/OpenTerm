import { exitBacktestMode } from './backtest/runtime';
import { session } from './session';
import { workspace } from './workspace';

// Trading is offered once a trading account is saved, and the first one opens Trade mode. Until the
// saved accounts have been read, the flag kept from the last run stands, so a trader's window
// does not flash into Analysis at every start.
function apply(): void {
  const { accounts, hasListedAccounts } = session.get();
  if (!hasListedAccounts) return;
  const hasTradingAccount = accounts.length > 0;
  if (hasTradingAccount === workspace.get().hasTradingAccount) return;
  if (!hasTradingAccount && workspace.get().isBacktestMode) exitBacktestMode();
  workspace.set({ hasTradingAccount, ...(hasTradingAccount ? { isAnalysisMode: false } : {}) });
}

export function startTradingAccess(): void {
  apply();
  session.subscribe(apply);
}
