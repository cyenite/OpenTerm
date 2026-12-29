import { useStore } from '../../../src/lib/store';
import { chartToggles, scaleModes, type ChartLook } from '../chart-options';
import { prefs, type Prefs } from '../prefs';
import { Segmented, SwitchRow } from './Controls';

const selectLook = (state: Prefs) => state.chartLook;

export function ChartLookControls() {
  const look = useStore(prefs, selectLook);
  const setLook = (patch: Partial<ChartLook>) => prefs.set({ chartLook: { ...look, ...patch } });
  return (
    <>
      <Segmented label="Price scale" value={look.scaleMode} options={scaleModes} onChange={(scaleMode) => setLook({ scaleMode })} />
      <div className="group-card">
        {chartToggles.map((toggle) => <SwitchRow key={toggle.key} label={toggle.label} isOn={look[toggle.key]} onChange={(isOn) => setLook({ [toggle.key]: isOn })} />)}
      </div>
    </>
  );
}
