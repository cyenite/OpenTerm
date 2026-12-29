import type { MeridianChart, MeridianDrawingTools } from '@meridian/charts';
import { changeDrawingTools } from '../drawing-tools';
import { ToolIcon } from './ToolIcon';

type Magnet = MeridianDrawingTools['magnet'];

const magnets: readonly { key: Magnet; name: string; label: string; icon: string }[] = [
  { key: 'off', name: 'Magnet', label: 'Magnet off', icon: 'magnet-weak' },
  { key: 'weak', name: 'Weak', label: 'Weak magnet', icon: 'magnet-weak' },
  { key: 'strong', name: 'Strong', label: 'Strong magnet', icon: 'magnet-strong' },
];

// The engine's group names are written for a desktop flyout; these fit a chip.
export const groupLabels: Readonly<Record<string, string>> = {
  lines: 'Lines',
  fibonacci: 'Fib and Gann',
  patterns: 'Patterns',
  forecasting: 'Forecast',
  shapes: 'Shapes',
  annotation: 'Text',
};

export function nextMagnet(magnet: Magnet) {
  const at = Math.max(0, magnets.findIndex((each) => each.key === magnet));
  return { current: magnets[at], next: magnets[(at + 1) % magnets.length] };
}

interface MagnetButtonProps {
  readonly chart: MeridianChart;
  readonly magnet: Magnet;
  readonly hasLabel?: boolean;
}

// One tap steps the magnet off, weak, strong and off again, as TradingView's does.
export function MagnetButton({ chart, magnet, hasLabel = false }: MagnetButtonProps) {
  const { current, next } = nextMagnet(magnet);
  return (
    <DrawToggle
      icon={current.icon}
      label={hasLabel ? current.name : undefined}
      title={`${current.label}. Tap for ${next.label.toLowerCase()}`}
      isOn={magnet !== 'off'}
      onPress={() => changeDrawingTools(chart, { magnet: next.key })}
    />
  );
}

interface DrawToggleProps {
  readonly icon: string;
  readonly title: string;
  readonly isOn?: boolean;
  readonly label?: string;
  readonly isDanger?: boolean;
  readonly isDisabled?: boolean;
  readonly onPress: () => void;
}

export function DrawToggle({ icon, title, isOn, label, isDanger = false, isDisabled = false, onPress }: DrawToggleProps) {
  const className = ['draw-toggle', 'tap', isOn ? 'is-on' : '', isDanger ? 'is-danger' : ''].filter(Boolean).join(' ');
  return (
    <button className={className} aria-label={title} aria-pressed={isOn} disabled={isDisabled} onClick={onPress}>
      <span className="draw-toggle-glyph"><ToolIcon name={icon} /></span>
      {label && <span className="draw-toggle-label">{label}</span>}
    </button>
  );
}
