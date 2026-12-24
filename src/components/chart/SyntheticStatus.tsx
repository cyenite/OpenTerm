import { feedSymbol } from '../../../shared/feeds';
import { useStore } from '../../lib/store';
import { planOf, syntheticSources } from '../../lib/synthetics/plans';
import { syntheticProblem, syntheticProblems } from '../../lib/synthetics/provider';

interface SyntheticStatusProps {
  symbol: string;
  timeframe: string;
}

// Why a synthetic's chart is empty, over the chart itself.
export function SyntheticStatus({ symbol, timeframe }: SyntheticStatusProps) {
  const plan = useStore(syntheticSources, (state) => planOf(symbol, state.sources));
  const problem = useStore(syntheticProblems, (state) => syntheticProblem(state, symbol, timeframe));
  if (plan?.state === 'pending') return <div className="chart-status">Waiting for the symbols {feedSymbol(symbol)} is made of</div>;
  const message = plan?.state === 'failed' ? plan.message : problem;
  return message ? <div className="chart-status" role="status">{feedSymbol(symbol)} has no chart here. {message}</div> : null;
}
