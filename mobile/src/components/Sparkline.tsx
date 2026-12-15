interface SparklineProps {
  readonly values: readonly number[];
  readonly isUp: boolean;
}

const WIDTH = 64;
const HEIGHT = 24;

export function Sparkline({ values, isUp }: SparklineProps) {
  if (values.length < 2) return <svg className="sparkline" width={WIDTH} height={HEIGHT} aria-hidden="true" />;
  const low = Math.min(...values);
  const span = Math.max(...values) - low || 1;
  const points = values.map((value, index) => `${(index / (values.length - 1) * WIDTH).toFixed(1)},${(HEIGHT - 2 - (value - low) / span * (HEIGHT - 4)).toFixed(1)}`).join(' ');
  return (
    <svg className={isUp ? 'sparkline is-up' : 'sparkline is-down'} width={WIDTH} height={HEIGHT} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true">
      <polyline points={points} />
    </svg>
  );
}
