import type { PriceStyle } from '@meridian/charts';
import { priceStyles, styleFamilies } from '../chart-options';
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
      {styleFamilies.map((family) => (
        <section key={family.key} className="sheet-section">
          <h3>{family.label}</h3>
          <div className="style-grid">
            {priceStyles.filter((style) => style.family === family.key).map((style) => (
              <button key={style.key} className={style.key === value ? 'style-tile tap is-sel' : 'style-tile tap'} aria-pressed={style.key === value} onClick={() => { onPick(style.key); onClose(); }}>
                <Icon name={style.icon} size={24} />
                <span>{style.label}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </Sheet>
  );
}
