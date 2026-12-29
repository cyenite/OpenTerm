import type { MeridianChart } from '@meridian/charts';
import { useEffect, useRef } from 'react';
import { LOUPE_SIZE, LOUPE_ZOOM, loupeSpot } from '../loupe';

interface DrawLoupeProps {
  readonly chart: MeridianChart;
}

// While a finger draws a stroke or drags a drawing's handle, the chart around that point shows magnified
// clear of the hand. It copies the chart's own canvases after each frame, so it shows exactly
// what was drawn, magnet included.
export function DrawLoupe({ chart }: DrawLoupeProps) {
  const loupe = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = loupe.current!;
    const host = canvas.parentElement!;
    const context = canvas.getContext('2d')!;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = canvas.height = Math.round(LOUPE_SIZE * ratio);
    let frame = 0;

    const hide = () => canvas.classList.remove('is-on');
    const paint = () => {
      frame = 0;
      const anchor = chart.activeAnchor();
      const sources = [...host.querySelectorAll<HTMLCanvasElement>('canvas.mc-canvas')];
      const x = anchor ? chart.timeToX(anchor.time) : null;
      const y = anchor ? chart.priceToY(anchor.price) : null;
      if (x === null || y === null || !sources.length) return hide();
      const box = host.getBoundingClientRect();
      const plot = sources[0].getBoundingClientRect();
      const half = LOUPE_SIZE / LOUPE_ZOOM / 2;
      const styles = getComputedStyle(host);
      context.fillStyle = styles.getPropertyValue('--bg') || '#000';
      context.fillRect(0, 0, canvas.width, canvas.height);
      for (const source of sources) {
        const scale = source.width / Math.max(1, source.getBoundingClientRect().width);
        context.drawImage(source, (x - half) * scale, (y - half) * scale, half * 2 * scale, half * 2 * scale, 0, 0, canvas.width, canvas.height);
      }
      const middle = canvas.width / 2;
      context.strokeStyle = styles.getPropertyValue('--accent') || '#2f80ed';
      context.lineWidth = ratio;
      context.beginPath();
      context.moveTo(middle, middle - 14 * ratio);
      context.lineTo(middle, middle + 14 * ratio);
      context.moveTo(middle - 14 * ratio, middle);
      context.lineTo(middle + 14 * ratio, middle);
      context.stroke();
      const spot = loupeSpot(x + plot.left - box.left, y + plot.top - box.top, box.width, box.height);
      canvas.style.transform = `translate3d(${spot.left}px, ${spot.top}px, 0)`;
      canvas.classList.add('is-on');
    };
    // After the engine has handled the event and asked for its frame, so this frame copies it.
    const schedule = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') return;
      if (event.type === 'pointerup' || event.type === 'pointercancel') {
        cancelAnimationFrame(frame);
        frame = 0;
        return hide();
      }
      if (!frame) frame = requestAnimationFrame(paint);
    };

    const kinds = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const;
    kinds.forEach((kind) => host.addEventListener(kind, schedule));
    return () => {
      cancelAnimationFrame(frame);
      kinds.forEach((kind) => host.removeEventListener(kind, schedule));
    };
  }, [chart]);

  return <canvas ref={loupe} className="draw-loupe" style={{ width: LOUPE_SIZE, height: LOUPE_SIZE }} aria-hidden />;
}
