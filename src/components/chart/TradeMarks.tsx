import type { MeridianChart } from '@meridian/charts';
import type { ClosedTrade } from '../../lib/backtest/model';
import { useActiveBacktest } from '../../lib/backtest/runtime';
import { rMultiple } from '../../lib/backtest/stats';
import { useChartGeometry } from './use-chart-geometry';

interface Mark {
  readonly r: number | null;
  readonly side: ClosedTrade['side'];
  readonly entryX: number;
  readonly entryY: number;
  readonly exitX: number;
  readonly exitY: number;
  readonly ticket: number;
}

interface TradeMarksProps {
  controller: MeridianChart | null;
  symbol: string;
}

const MARK = 6;
const noMarks: readonly Mark[] = [];
const signedR = (r: number) => `${r >= 0 ? '+' : ''}${r.toFixed(2)}R`;

// A backtest's closed trades on its chart: where each was entered and left, joined by a dashed path,
// with its R at the exit.
export function TradeMarks({ controller, symbol }: TradeMarksProps) {
  const session = useActiveBacktest();
  const trades = (session?.book.trades ?? []).filter((trade) => trade.symbol === symbol);
  const { left, width, height, placed: marks } = useChartGeometry(controller, noMarks, (chart, plot) => trades.flatMap((trade): Mark[] => {
    const [entryX, exitX] = [chart.timeToX(trade.openTime), chart.timeToX(trade.closeTime)];
    const [entryY, exitY] = [chart.priceToY(trade.priceOpen), chart.priceToY(trade.priceClose)];
    if (entryX === null || exitX === null || entryY === null || exitY === null) return [];
    if (Math.max(entryX, exitX) < -MARK || Math.min(entryX, exitX) > plot.width + MARK) return [];
    return [{ r: rMultiple(trade), side: trade.side, entryX, entryY, exitX, exitY, ticket: trade.ticket }];
  }));
  if (!marks.length) return null;
  return (
    <svg className="trade-marks" style={{ left, width, height }} aria-hidden="true">
      {marks.map((mark) => {
        const tone = mark.r === null ? 'is-even' : mark.r > 0 ? 'is-win' : 'is-loss';
        const pointsUp = mark.side === 'buy';
        const tip = pointsUp ? mark.entryY + MARK : mark.entryY - MARK;
        const base = pointsUp ? tip + MARK * 1.4 : tip - MARK * 1.4;
        return (
          <g key={mark.ticket} className={`trade-mark ${tone}`}>
            <line className="trade-mark-path" x1={mark.entryX} y1={mark.entryY} x2={mark.exitX} y2={mark.exitY} />
            <polygon className={`trade-mark-entry is-${mark.side}`} points={`${mark.entryX},${tip} ${mark.entryX - MARK},${base} ${mark.entryX + MARK},${base}`} />
            <circle className="trade-mark-exit" cx={mark.exitX} cy={mark.exitY} r={MARK / 2 + 1} />
            {mark.r !== null && <text className="trade-mark-label" x={mark.exitX + MARK + 2} y={mark.exitY} dominantBaseline="middle">{signedR(mark.r)}</text>}
          </g>
        );
      })}
    </svg>
  );
}
