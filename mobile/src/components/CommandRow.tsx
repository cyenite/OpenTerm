import type { PriceStyle } from '@meridian/charts';
import { useLayoutEffect, useRef, useState } from 'react';
import type { Timeframe } from '../../../shared/protocol';
import { feedTimeframes, priceStyles } from '../chart-options';
import { Icon, type IconName } from './Icon';

export const chartTools = [
  { key: 'draw', label: 'Draw', icon: 'pencil' },
  { key: 'indicators', label: 'Indicators', icon: 'fx' },
  { key: 'objects', label: 'On this chart', icon: 'layers' },
  { key: 'more', label: 'More', icon: 'more' },
] as const satisfies readonly { key: string; label: string; icon: IconName }[];

export type ChartTool = (typeof chartTools)[number]['key'];

interface CommandRowProps {
  readonly timeframe: Timeframe;
  readonly priceStyle: PriceStyle;
  readonly pinnedFrames: readonly Timeframe[];
  readonly badges: Partial<Record<ChartTool, number>>;
  readonly activeTool: ChartTool | null;
  // Drawing and the replay share the strip above, so one waits for the other.
  readonly canDraw: boolean;
  readonly onTool: (tool: ChartTool) => void;
  readonly onFrames: () => void;
  readonly onChartType: () => void;
  readonly onTimeframe: (timeframe: Timeframe) => void;
}

interface Slot {
  readonly left: number;
  readonly width: number;
}

// The chart's controls in one row: the pinned timeframes (and the chosen one, pinned or not), the
// rest behind the arrow, then the chart type and the tools.
export function CommandRow({ timeframe, priceStyle, pinnedFrames, badges, activeTool, canDraw, onTool, onFrames, onChartType, onTimeframe }: CommandRowProps) {
  const [slot, setSlot] = useState<Slot | null>(null);
  const frames = useRef<HTMLDivElement>(null);
  const style = priceStyles.find((candidate) => candidate.key === priceStyle) ?? priceStyles[0];
  const shown = feedTimeframes.filter((period) => pinnedFrames.includes(period.key) || period.key === timeframe);

  useLayoutEffect(() => {
    const strip = frames.current;
    const place = () => {
      const chosen = strip?.querySelector<HTMLElement>('[aria-pressed="true"]');
      setSlot(chosen ? { left: chosen.offsetLeft, width: chosen.offsetWidth } : null);
      if (chosen && strip) strip.scrollTo({ left: chosen.offsetLeft - (strip.clientWidth - chosen.offsetWidth) / 2 });
    };
    place();
    const watcher = new ResizeObserver(place);
    if (strip) watcher.observe(strip);
    for (const button of strip?.querySelectorAll('button') ?? []) watcher.observe(button);
    return () => watcher.disconnect();
  }, [timeframe, pinnedFrames]);

  return (
    <div className="command-row">
      <div className="tool-frames" ref={frames}>
        {slot && <span className="tool-slot" style={{ transform: `translateX(${slot.left}px)`, width: slot.width }} />}
        {shown.map((period) => (
          <button key={period.key} className="tool-frame tap" aria-pressed={period.key === timeframe} onClick={() => onTimeframe(period.key)}>{period.label}</button>
        ))}
      </div>
      <button className="frame-more tap" aria-label="All timeframes" onClick={onFrames}><Icon name="chevd" size={15} /></button>
      <span className="tool-rule" />
      <button data-tour="type" className="tool-button tap" aria-label={`Chart type: ${style.label}`} onClick={onChartType}><Icon name={style.icon} size={19} /></button>
      {chartTools.map((tool) => {
        const badge = badges[tool.key] ?? 0;
        return (
          <button key={tool.key} data-tour={tool.key} className={activeTool === tool.key ? 'tool-button tap is-active' : 'tool-button tap'} aria-label={badge ? `${tool.label}, ${badge}` : tool.label} aria-pressed={activeTool === tool.key} disabled={tool.key === 'draw' && !canDraw} onClick={() => onTool(tool.key)}>
            <Icon name={tool.icon} size={19} />
            {!!badge && <span className="tool-count num">{badge > 99 ? '99+' : badge}</span>}
          </button>
        );
      })}
    </div>
  );
}
