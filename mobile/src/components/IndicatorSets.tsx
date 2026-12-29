import type { MeridianChart } from '@meridian/charts';
import { useState } from 'react';
import { useStore } from '../../../src/lib/store';
import { applyIndicatorSet, indicatorsOn, removeIndicatorSet, saveIndicatorSet } from '../indicator-sets';
import { prefs, type IndicatorSet, type Prefs } from '../prefs';
import { Icon } from './Icon';
import { NameField } from './NameField';

interface IndicatorSetsProps {
  readonly chart: MeridianChart;
  readonly hasIndicators: boolean;
}

const selectSets = (state: Prefs) => state.indicatorSets;

const countText = (count: number) => `${count} indicator${count === 1 ? '' : 's'}`;

// Indicators saved together under a name, with their settings. Applying one replaces what is on
// the chart.
export function IndicatorSets({ chart, hasIndicators }: IndicatorSetsProps) {
  const [notice, setNotice] = useState('');
  const [isNaming, setIsNaming] = useState(false);
  const sets = useStore(prefs, selectSets);

  const apply = (set: IndicatorSet) => {
    const missing = applyIndicatorSet(chart, set);
    setNotice(missing ? `${countText(missing)} of ${set.name} could not be added: a script no longer on this phone.` : `${set.name} is on the chart.`);
  };

  const save = (name: string) => {
    saveIndicatorSet(name, indicatorsOn(chart));
    setIsNaming(false);
    setNotice('');
  };

  if (!sets.length && !hasIndicators) return null;
  return (
    <section className="sheet-section">
      <h3>Sets</h3>
      {sets.length > 0 && (
        <ul className="list">
          {sets.map((set) => (
            <li key={set.id} className="list-row indicator-row">
              <button className="indicator-pick tap" onClick={() => apply(set)}><span className="grow">{set.name}<small>{countText(set.indicators.length)}</small></span></button>
              <button className="icon-button tap" aria-label={`Delete the set ${set.name}`} onClick={() => removeIndicatorSet(set.id)}><Icon name="trash" /></button>
            </li>
          ))}
        </ul>
      )}
      {isNaming
        ? <NameField label="Set name" placeholder="Set name, such as Trend" button="Save" onSave={save} onCancel={() => setIsNaming(false)} />
        : hasIndicators && <button className="secondary-button set-save tap" onClick={() => setIsNaming(true)}><Icon name="plus" size={16} />Save what is on the chart</button>}
      {notice && <p className="sheet-hint" role="status">{notice}</p>}
    </section>
  );
}
