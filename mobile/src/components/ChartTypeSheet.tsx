import type { PriceStyle } from '@meridian/charts';
import { priceStyles } from '../chart-options';
import { Icon } from './Icon';
import { Sheet } from './Sheet';

interface ChartTypeSheetProps {
  readonly value: PriceStyle;
  readonly onPick: (style: PriceStyle) => void;
  readonly onClose: () => void;
}

export function ChartTypeSheet({ value, onPick, onClose }: ChartTypeSheetProps) {
  return (
    <Sheet title="Chart type" onClose={onClose}>
      <ul className="list">
        {priceStyles.map((style) => (
          <li key={style.key}>
            <button className={style.key === value ? 'list-row tap is-sel' : 'list-row tap'} aria-pressed={style.key === value} onClick={() => { onPick(style.key); onClose(); }}>
              <Icon name={style.icon} />
              <span className="grow">{style.label}</span>
              {style.key === value && <Icon name="check" />}
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
