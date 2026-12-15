import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { MeridianChart } from '@meridian/charts';
import { isNativeApp } from './native';

export interface ShareCaption {
  readonly price: string;
  readonly symbol: string;
  readonly change: string;
  readonly timeframe: string;
}

const APP_NAME = 'OpenTerm Charts';

// The chart under a header with the market, its price and the app's name, at the chart's own
// pixel density, in the theme's colours.
function framed(chart: MeridianChart, caption: ShareCaption): HTMLCanvasElement | null {
  const shot = chart.screenshot();
  if (!shot) return null;
  const styles = getComputedStyle(document.documentElement);
  const color = (name: string, fallback: string) => styles.getPropertyValue(name).trim() || fallback;
  const scale = window.devicePixelRatio || 1;
  const pad = 20 * scale;
  const header = 76 * scale;
  const canvas = document.createElement('canvas');
  canvas.width = shot.width;
  canvas.height = shot.height + header;
  const context = canvas.getContext('2d');
  if (!context) return null;
  const font = (size: number, weight: number) => `${weight} ${size * scale}px 'Inter Variable', system-ui, sans-serif`;
  context.fillStyle = color('--bg', '#000');
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(shot, 0, header);
  context.textBaseline = 'alphabetic';
  context.fillStyle = color('--label', '#fff');
  context.font = font(22, 600);
  context.fillText(caption.symbol, pad, 36 * scale);
  const symbolWidth = context.measureText(caption.symbol).width;
  context.fillStyle = color('--label2', '#999');
  context.font = font(15, 500);
  context.fillText(caption.timeframe, pad + symbolWidth + 10 * scale, 36 * scale);
  context.fillText(APP_NAME, pad, 60 * scale);
  context.textAlign = 'right';
  context.fillStyle = color('--label', '#fff');
  context.font = font(22, 500);
  context.fillText(caption.price, canvas.width - pad, 36 * scale);
  context.fillStyle = caption.change.startsWith('+') ? color('--up-t', '#30d158') : color('--down-t', '#ff453a');
  context.font = font(15, 500);
  context.fillText(caption.change, canvas.width - pad, 60 * scale);
  return canvas;
}

const toBlob = (canvas: HTMLCanvasElement) => new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('The chart image could not be made.')), 'image/png'));

// Opens the phone's share sheet with the chart image; in a browser without file sharing it
// downloads the image instead. A share the person cancels is not an error.
export async function shareChart(chart: MeridianChart, caption: ShareCaption): Promise<void> {
  const canvas = framed(chart, caption);
  if (!canvas) throw new Error('The chart image could not be made.');
  const name = `${caption.symbol}-${caption.timeframe}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.png`;
  const title = `${caption.symbol} ${caption.timeframe}`;
  if (isNativeApp) {
    const data = canvas.toDataURL('image/png').split(',')[1];
    const file = await Filesystem.writeFile({ path: name, data, directory: Directory.Cache });
    await Share.share({ title, files: [file.uri], dialogTitle: 'Share chart' }).catch(isCancel);
    return;
  }
  const blob = await toBlob(canvas);
  const image = new File([blob], name, { type: 'image/png' });
  if (navigator.canShare?.({ files: [image] })) {
    await navigator.share({ title, files: [image] }).catch(isCancel);
    return;
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

function isCancel(error: unknown): void {
  const message = (error as Error).message ?? '';
  if ((error as Error).name === 'AbortError' || /cancel/i.test(message)) return;
  throw error;
}
