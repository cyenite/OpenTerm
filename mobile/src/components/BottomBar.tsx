import type { PriceStyle } from '@meridian/charts';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Timeframe } from '../../../shared/protocol';
import { feedTimeframes, priceStyles } from '../chart-options';
import { Icon, type IconName } from './Icon';

export const dockTools = [
  { key: 'indicators', label: 'Indicators', icon: 'fx' },
  { key: 'draw', label: 'Draw', icon: 'pencil' },
  { key: 'alerts', label: 'Alerts', icon: 'bell' },
  { key: 'calendar', label: 'Calendar', icon: 'calendar' },
  { key: 'more', label: 'More', icon: 'more' },
] as const satisfies readonly { key: string; label: string; icon: IconName }[];

export type DockTool = (typeof dockTools)[number]['key'];

interface BottomBarProps {
  readonly timeframe: Timeframe;
  readonly priceStyle: PriceStyle;
  readonly pinnedFrames: readonly Timeframe[];
  readonly badges: Partial<Record<DockTool, number>>;
  readonly activeTool: DockTool | null;
  readonly replacement?: ReactNode;
  readonly hasEventSoon: boolean;
  readonly onTool: (tool: DockTool) => void;
  readonly onFrames: () => void;
  readonly onChartType: () => void;
  readonly onTimeframe: (timeframe: Timeframe) => void;
}

interface Slot {
  readonly left: number;
  readonly width: number;
}

// Under the chart: the pinned timeframes (and the chosen one, pinned or not) with the chart type,
// then the tools, each named, since an icon alone does not say what Draw or Calendar opens. A
// mode such as drawing puts its own row in the tools' place.
export function BottomBar({ timeframe, priceStyle, pinnedFrames, badges, activeTool, replacement, hasEventSoon, onTool, onFrames, onChartType, onTimeframe }: BottomBarProps) {
  const [slot, setSlot] = useState<Slot | null>(null);
  const frames = useRef<HTMLDivElement>(null);
  const style = priceStyles.find((candidate) => candidate.key === priceStyle) ?? priceStyles[0];
  const shown = feedTimeframes.filter((period) => pinnedFrames.includes(period.key) || period.key === timeframe);

  useLayoutEffect(() => {
    const place = () => {
      const chosen = frames.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
      setSlot(chosen ? { left: chosen.offsetLeft, width: chosen.offsetWidth } : null);
      chosen?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    };
    place();
    const watcher = new ResizeObserver(place);
    for (const button of frames.current?.querySelectorAll('button') ?? []) watcher.observe(button);
    return () => watcher.disconnect();
  }, [timeframe, pinnedFrames]);

  return (
    <nav className="bottom-bar" aria-label="Chart controls">
      <div className="frame-row">
        <div className="tool-frames" ref={frames}>
          {slot && <span className="tool-slot" style={{ transform: `translateX(${slot.left}px)`, width: slot.width }} />}
          {shown.map((period) => (
            <button key={period.key} className="tool-frame tap" aria-pressed={period.key === timeframe} onClick={() => onTimeframe(period.key)}>{period.label}</button>
          ))}
        </div>
        <button className="frame-more tap" aria-label="All timeframes" onClick={onFrames}><Icon name="chevd" size={16} /></button>
        <span className="tool-rule" />
        <button className="tool-button tap" aria-label={`Chart type: ${style.label}`} onClick={onChartType}><Icon name={style.icon} size={19} /></button>
      </div>
      {replacement ?? <div className="dock">
        {dockTools.map((tool) => (
          <DockButton
            key={tool.key}
            icon={tool.icon}
            label={tool.label}
            badge={badges[tool.key] ?? 0}
            isActive={activeTool === tool.key}
            hasDot={tool.key === 'calendar' && hasEventSoon}
            onPress={() => onTool(tool.key)}
          />
        ))}
      </div>}
    </nav>
  );
}

interface DockButtonProps {
  readonly icon: IconName;
  readonly badge: number;
  readonly label: string;
  readonly hasDot: boolean;
  readonly isActive: boolean;
  readonly onPress: () => void;
}

function DockButton({ icon, badge, label, hasDot, isActive, onPress }: DockButtonProps) {
  const spoken = [label, badge ? `${badge} on` : '', hasDot ? 'event soon' : ''].filter(Boolean).join(', ');
  return (
    <button className={isActive ? 'dock-button tap is-active' : 'dock-button tap'} aria-label={spoken} aria-pressed={isActive} onClick={onPress}>
      <span className="dock-glyph">
        <Icon name={icon} size={21} />
        {!!badge && <span className="dock-badge num">{badge > 99 ? '99+' : badge}</span>}
        {hasDot && <span className="dock-dot" />}
      </span>
      <span className="dock-label">{label}</span>
    </button>
  );
}
