import { useRef, useState } from 'react';
import { chartInstance } from '../../lib/chart-instances';
import { confirmAction } from '../../lib/confirm';
import { useStore } from '../../lib/store';
import { activeChart, chartTypes, loadTemplate, openDialog, workspace } from '../../lib/workspace';
import { zoneName } from '../../lib/chart-time-zone';
import { ZonePicker } from '../chart/ZonePicker';
import { Glyph } from '../ui/Glyph';

const typeLabel = (type: string | undefined) => chartTypes.find((item) => item.key === type)?.label ?? 'Chart';

// The chart's own Chart Settings opens over the chart, so the page steps back to Trading first.
function openChartSettings(chartId: string): void {
  workspace.set({ page: 'trading' });
  requestAnimationFrame(() => chartInstance(chartId)?.openChartSettings());
}

async function removeTemplate(name: string): Promise<void> {
  const isConfirmed = await confirmAction({ title: `Remove the template ${name}?`, body: 'Charts that used it keep their settings. Only the saved template goes.', keepLabel: 'Keep template', goLabel: 'Remove template', isDanger: true });
  if (isConfirmed) workspace.set((state) => ({ templates: state.templates.filter((template) => template.name !== name) }));
}

function TimeZoneCard() {
  const zone = useStore(workspace, (state) => state.chartTimeZone);
  const button = useRef<HTMLButtonElement>(null);
  const [isPicking, setIsPicking] = useState(false);
  return (
    <section className="card st-pad" aria-label="Time zone">
      <div className="st-ttl">Time zone</div>
      <p className="st-sub">Every chart prints its times in one zone. Broker time shows them as the broker sends them; data feeds send UTC. Trade lists, reports and backtests stay in broker time.</p>
      <div className="st-row"><button ref={button} type="button" className="pill st-btn tap" aria-haspopup="dialog" aria-expanded={isPicking} onClick={() => setIsPicking((isOpen) => !isOpen)}>{zoneName(zone)}</button></div>
      {isPicking && <ZonePicker anchor={button} placement="below-start" onClose={() => setIsPicking(false)} />}
    </section>
  );
}

// What new charts start with, and the saved chart templates. Everything else about a chart belongs
// to that chart, in its own Chart Settings.
export function ChartSection() {
  const chart = useStore(workspace, activeChart);
  const templates = useStore(workspace, (state) => state.templates);
  const hasDefaults = useStore(workspace, (state) => !!state.defaultChartSettings);
  const defaultTheme = useStore(workspace, (state) => state.defaultChartTheme);
  const chartName = chart ? `${chart.symbol} ${chart.timeframe} · ${typeLabel(chart.type)}` : null;
  return (
    <>
      <h2 className="settings-title">Chart</h2>
      <p className="settings-lead">Colours, scales and the status line belong to each chart: change them in its Chart Settings. Here are the settings new charts start with, the time zone of every chart, and your chart templates.</p>
      <div className="settings-columns">
        <div className="settings-column">
          <section className="card st-pad" aria-label="New charts">
            <div className="st-ttl">New charts</div>
            <p className="st-sub">{hasDefaults ? 'New charts start with the Chart Settings you saved for them.' : 'New charts start with the standard Chart Settings.'}{defaultTheme ? ` Their theme is the one you last picked from a chart's menu.` : ''}</p>
            <div className="st-row">
              <button type="button" className="pill st-btn tap" aria-disabled={!chart} title={chart ? undefined : 'Open a chart first'} onClick={() => { if (chart) workspace.set({ defaultChartSettings: chart.settings ? structuredClone(chart.settings) : undefined }); }}>Start new charts like {chart ? chart.symbol : 'the active chart'}</button>
              {hasDefaults && <button type="button" className="pill st-btn tap" onClick={() => workspace.set({ defaultChartSettings: undefined })}>Use the standard settings</button>}
            </div>
          </section>
          <section className="card st-pad" aria-label="Chart Settings">
            <div className="st-ttl">Chart Settings</div>
            <p className="st-sub">{chartName ? `The active chart is ${chartName}.` : 'No chart is open.'} Its Chart Settings hold its colours, grid, scales, status line and margins.</p>
            <div className="st-row"><button type="button" className="st-go tap" aria-disabled={!chart} onClick={() => { if (chart) openChartSettings(chart.id); }}>Open Chart Settings</button></div>
          </section>
          <TimeZoneCard />
        </div>
        <section className="card st-tpl" aria-label="Templates">
          <div className="cap">Templates</div>
          {templates.map((template) => (
            <div key={template.name} className="st-tpl-row row">
              <span>{template.name}</span>
              <span>{typeLabel(template.settings.type)}</span>
              <button type="button" className="pill tv-mini tap" aria-disabled={!chart} title={chart ? `Apply to ${chart.symbol}` : 'Open a chart first'} onClick={() => { if (chart) loadTemplate(chart.id, template.name); }}>Apply</button>
              <button type="button" className="tbtn tap st-tpl-remove" aria-label={`Remove the template ${template.name}`} title="Remove" onClick={() => void removeTemplate(template.name)}><Glyph name="trash" size={13} /></button>
            </div>
          ))}
          {!templates.length && <p className="st-hint" style={{ padding: '0 8px' }}>No templates yet.</p>}
          <button type="button" className="st-tpl-add row tap" aria-disabled={!chart} onClick={() => { if (chart) openDialog({ kind: 'template', chartId: chart.id }); }}>
            <Glyph name="plus" size={13} />Save the active chart as a template
          </button>
        </section>
      </div>
    </>
  );
}
