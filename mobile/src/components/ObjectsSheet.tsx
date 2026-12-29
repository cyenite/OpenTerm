import { drawingToolInfo, type MeridianChart, type SerializedDrawing } from '@meridian/charts';
import { useState, type ReactNode } from 'react';
import { useStore } from '../../../src/lib/store';
import { community } from '../community';
import { captionOf, labelOf } from '../indicator-names';
import { useChartDrawings, useIndicators } from '../use-chart';
import { Segmented } from './Controls';
import { Icon } from './Icon';
import { Sheet } from './Sheet';
import { ToolIcon } from './ToolIcon';

interface ObjectsSheetProps {
  readonly chart: MeridianChart;
  // Drawings that come from the desktop's workspaces: shown here, changed there.
  readonly viewedIds: ReadonlySet<string>;
  readonly onIndicators: () => void;
  readonly onClose: () => void;
}

type ObjectTab = 'indicators' | 'drawings';

// Everything on this chart in one place, to find, hide, lock or remove.
export function ObjectsSheet({ chart, viewedIds, onIndicators, onClose }: ObjectsSheetProps) {
  const indicators = useIndicators(chart);
  const { drawings } = useChartDrawings(chart);
  const { scripts, notes } = useStore(community, (state) => state);
  const [tab, setTab] = useState<ObjectTab>(drawings.length ? 'drawings' : 'indicators');
  const mine = drawings.filter((drawing) => !viewedIds.has(drawing.id));
  const viewed = drawings.filter((drawing) => viewedIds.has(drawing.id));
  const select = (drawing: SerializedDrawing) => {
    chart.scrollToTime(drawing.anchors[0].time);
    chart.selectDrawing(drawing.id);
    onClose();
  };

  return (
    <Sheet title="On this chart" isTall onClose={onClose}>
      <Segmented
        label="Show"
        value={tab}
        options={[{ key: 'indicators', label: `Indicators ${indicators.length || ''}` }, { key: 'drawings', label: `Drawings ${drawings.length || ''}` }]}
        onChange={setTab}
      />
      {tab === 'indicators' && (
        <>
          <ul className="list object-list">
            {indicators.map((indicator) => {
              const label = labelOf(indicator, scripts);
              return (
                <li key={indicator.id} className={indicator.isVisible ? 'list-row' : 'list-row is-dimmed'}>
                  <button className="object-open tap" onClick={() => { onClose(); chart.openIndicatorSettings(indicator.id); }}>
                    <span className="grow">{label}<small>{captionOf(indicator, scripts, notes)}</small></span>
                  </button>
                  <button className="icon-button tap" aria-label={indicator.isVisible ? `Hide ${label}` : `Show ${label}`} onClick={() => chart.toggleIndicator(indicator.id)}><Icon name={indicator.isVisible ? 'eye' : 'hide'} /></button>
                  <button className="icon-button tap" aria-label={`Remove ${label}`} onClick={() => chart.removeIndicator(indicator.id)}><Icon name="trash" /></button>
                </li>
              );
            })}
          </ul>
          {!indicators.length && <p className="empty">No indicators on this chart.</p>}
          <button className="secondary-button object-add tap" onClick={onIndicators}><Icon name="plus" />Add an indicator</button>
        </>
      )}
      {tab === 'drawings' && (
        <>
          <ul className="list object-list">
            {mine.map((drawing) => (
              <DrawingRow key={drawing.id} drawing={drawing} onOpen={() => select(drawing)}>
                <button className="icon-button tap" aria-label={drawing.locked ? 'Unlock' : 'Lock'} aria-pressed={drawing.locked} onClick={() => chart.toggleDrawing(drawing.id, 'locked')}><Icon name={drawing.locked ? 'lock' : 'unlock'} /></button>
                <button className="icon-button tap" aria-label={drawing.visible ? 'Hide' : 'Show'} onClick={() => chart.toggleDrawing(drawing.id, 'visible')}><Icon name={drawing.visible ? 'eye' : 'hide'} /></button>
                <button className="icon-button tap" aria-label="Remove" onClick={() => chart.removeDrawing(drawing.id)}><Icon name="trash" /></button>
              </DrawingRow>
            ))}
          </ul>
          {!drawings.length && <p className="empty">Nothing is drawn on this market yet.</p>}
          {!!viewed.length && (
            <section className="sheet-section">
              <h3>From your workspaces</h3>
              <ul className="list object-list">{viewed.map((drawing) => <DrawingRow key={drawing.id} drawing={drawing} onOpen={() => select(drawing)} />)}</ul>
              <p className="sheet-hint">These come from OpenTerm on your computer and are changed there.</p>
            </section>
          )}
        </>
      )}
    </Sheet>
  );
}

interface DrawingRowProps {
  readonly drawing: SerializedDrawing;
  readonly children?: ReactNode;
  readonly onOpen: () => void;
}

const dayFormat = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

function DrawingRow({ drawing, children, onOpen }: DrawingRowProps) {
  const label = drawingToolInfo.get(drawing.type)?.label ?? drawing.type;
  const text = drawing.text?.trim();
  return (
    <li className={drawing.visible ? 'list-row' : 'list-row is-dimmed'}>
      <button className="object-open tap" onClick={onOpen}>
        <span className="object-mark" style={{ color: drawing.style.lineColor }}><ToolIcon name={drawing.type} size={24} /></span>
        <span className="grow">{text || label}<small>{text ? `${label}, ` : ''}{dayFormat.format(drawing.anchors[0].time)}</small></span>
      </button>
      {children}
    </li>
  );
}
