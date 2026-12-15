import type { PriceStyle } from '@meridian/charts';
import { useLayoutEffect, useRef, useState } from 'react';
import type { Timeframe } from '../../../shared/protocol';
import { priceStyles, stripTimeframes } from '../chart-options';
import { Icon } from './Icon';

interface ToolBarProps {
  readonly timeframe: Timeframe;
  readonly priceStyle: PriceStyle;
  readonly indicatorCount: number;
  readonly canEditIndicators: boolean;
  readonly onTimeframe: (timeframe: Timeframe) => void;
  readonly onChartType: () => void;
  readonly onIndicators: () => void;
}

interface Slot {
  readonly left: number;
  readonly width: number;
}

// The chart's controls, under it: timeframes with a highlight that slides to the chosen one, then
// the chart type and the indicators.
export function ToolBar({ timeframe, priceStyle, indicatorCount, canEditIndicators, onTimeframe, onChartType, onIndicators }: ToolBarProps) {
  const [slot, setSlot] = useState<Slot | null>(null);
  const frames = useRef<HTMLDivElement>(null);
  const style = priceStyles.find((candidate) => candidate.key === priceStyle) ?? priceStyles[0];

  useLayoutEffect(() => {
    const place = () => {
      const chosen = frames.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
      setSlot(chosen ? { left: chosen.offsetLeft, width: chosen.offsetWidth } : null);
    };
    place();
    const watcher = new ResizeObserver(place);
    for (const button of frames.current?.querySelectorAll('button') ?? []) watcher.observe(button);
    return () => watcher.disconnect();
  }, [timeframe]);

  return (
    <nav className="tool-bar" aria-label="Chart controls">
      <div className="tool-frames" ref={frames}>
        {slot && <span className="tool-slot" style={{ transform: `translateX(${slot.left}px)`, width: slot.width }} />}
        {stripTimeframes.map((period) => (
          <button key={period.key} className="tool-frame tap" aria-pressed={period.key === timeframe} onClick={() => onTimeframe(period.key)}>{period.label}</button>
        ))}
      </div>
      <span className="tool-rule" />
      <button className="tool-button tap" aria-label={`Chart type: ${style.label}`} onClick={onChartType}><Icon name={style.icon} size={19} /></button>
      <button className="tool-button tap" aria-label={`Indicators, ${indicatorCount} on the chart`} disabled={!canEditIndicators} onClick={onIndicators}>
        <Icon name="fx" size={19} />
        {!!indicatorCount && <span className="tool-count">{indicatorCount}</span>}
      </button>
    </nav>
  );
}
