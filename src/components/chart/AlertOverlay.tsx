import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { MeridianChart } from '@meridian/charts';
import { moveAlert, removeAlert } from '../../lib/alert-commands';
import { spreadLabels } from '../../lib/overlay-labels';
import type { PriceAlert } from '../../lib/price-alerts-model';
import { LineHandle, priceAtPointer, useLineGeometry, type OverlayLine } from './OverlayLines';

interface AlertOverlayProps {
  readonly digits: number;
  readonly alerts: readonly PriceAlert[];
  readonly controller: MeridianChart | null;
}

interface Drag {
  readonly id: string;
  readonly price: number;
  readonly pointerId: number;
}

const LABEL_GAP = 18;

// The handles of the armed alerts' lines: drag one to another price, or remove it with its cross.
// The chart draws the lines themselves, so while one is dragged its old place stays in view. An
// alert on a drawing has only its label, at the edge price reaches first, and moves with the drawing.
export function AlertOverlay({ alerts, digits, controller }: AlertOverlayProps) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const linesRef = useRef<readonly OverlayLine[]>([]);
  const geometry = useLineGeometry(controller, linesRef);
  const round = (price: number) => Number(price.toFixed(digits));
  const lines = alerts.map((alert): OverlayLine => ({
    id: alert.id,
    role: 'alert',
    label: !alert.zone ? 'Alert' : alert.zone.label ? `Alert: ${alert.zone.label}` : alert.zone.low === alert.zone.high ? 'Line alert' : 'Zone alert',
    price: drag?.id === alert.id ? drag.price : alert.price,
    title: !alert.zone ? 'Drag to move this alert' : alert.zone.isInside ? 'Fires when price leaves the drawing and comes back. Move the drawing to move this alert.' : 'Fires when price reaches the drawing. Move the drawing to move this alert.',
    closeLabel: 'Remove alert',
    isDraggable: !alert.zone,
    onClose: () => removeAlert(alert.id),
  }));
  linesRef.current = lines;
  const isOnScreen = (y: number | null | undefined): y is number => y !== null && y !== undefined && y >= 0 && y <= geometry.height;
  const visible = lines.filter((line) => isOnScreen(geometry.ys[line.id]));
  const offsets = spreadLabels(visible.map((line) => ({ id: line.id, y: geometry.ys[line.id]!, lane: 'alerts' })), LABEL_GAP, geometry.height);

  const priceAt = (event: ReactPointerEvent) => priceAtPointer(controller, event.clientY, event.currentTarget as HTMLElement, round);

  const begin = (line: OverlayLine, event: ReactPointerEvent) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    setDrag({ id: line.id, price: line.price, pointerId: event.pointerId });
  };

  const move = (event: ReactPointerEvent) => {
    if (drag?.pointerId !== event.pointerId) return;
    const price = priceAt(event);
    if (price !== null && price > 0) setDrag({ ...drag, price });
  };

  const drop = (event: ReactPointerEvent) => {
    if (drag?.pointerId !== event.pointerId) return;
    setDrag(null);
    if (alerts.some((alert) => alert.id === drag.id && alert.price !== drag.price)) moveAlert(drag.id, drag.price);
  };

  // The window lost focus or the alert fired mid-drag: the alert stays where it was.
  const cancel = (event: ReactPointerEvent) => {
    if (drag?.pointerId === event.pointerId) setDrag(null);
  };

  return (
    <div className="trade-overlay alert-overlay" style={{ left: geometry.left, width: geometry.width }} onPointerMove={move} onPointerUp={drop} onPointerCancel={cancel} onLostPointerCapture={cancel}>
      {visible.map((line) => (
        <LineHandle
          key={line.id}
          line={line}
          y={geometry.ys[line.id]!}
          left={0}
          width={geometry.width}
          labelOffset={offsets.get(line.id) ?? 0}
          edit={drag?.id === line.id ? { id: line.id, price: line.price, isAuto: true, apply: async () => undefined } : undefined}
          digits={digits}
          currency=""
          onStartDrag={begin}
          onApply={() => undefined}
          onDiscard={() => undefined}
        />
      ))}
    </div>
  );
}
