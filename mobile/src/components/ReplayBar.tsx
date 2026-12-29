import type { MeridianChart } from '@meridian/charts';
import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../../src/lib/store';
import { barTimeLabel } from '../chart-clock';
import { prefs, type Prefs } from '../prefs';
import { Icon } from './Icon';

interface ReplayBarProps {
  readonly chart: MeridianChart;
  readonly onDone: () => void;
}

const speeds = [1, 2, 5, 10] as const;
const BASE_STEP_MS = 1000;

const selectPrefs = (state: Prefs) => state;

// Bar replay, driven from here rather than by the chart's own desktop controls: pick a start bar,
// then play or step one bar at a time. Leaving puts the chart back on live data.
export function ReplayBar({ chart, onDone }: ReplayBarProps) {
  const { chartZone, timeframe } = useStore(prefs, selectPrefs);
  const [time, setTime] = useState<number | null>(null);
  const [speed, setSpeed] = useState<(typeof speeds)[number]>(1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPicking, setIsPicking] = useState(true);
  const timeRef = useRef<number | null>(null);

  const show = (next: number) => {
    timeRef.current = next;
    setTime(next);
    chart.setReplay({ time: next, step: null });
  };

  const step = (): boolean => {
    const current = timeRef.current;
    const next = current === null ? null : chart.nextReplayTime(current);
    if (next === null) return false;
    show(next);
    return true;
  };

  useEffect(() => {
    chart.setReplayHosted(true);
    chart.selectReplayStart();
    const stopPick = chart.onReplayPick((picked) => {
      setIsPicking(false);
      show(picked);
    });
    const stopRequest = chart.onReplayRequest((request) => {
      if (request === 'cancel' && timeRef.current !== null) {
        chart.cancelReplaySelection();
        setIsPicking(false);
      } else onDone();
    });
    return () => {
      stopPick();
      stopRequest();
      chart.setReplay(null);
      chart.setReplayHosted(false);
    };
    // Set up once per chart; `show` only reads refs and the chart.
  }, [chart]);

  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      if (!step()) setIsPlaying(false);
    }, BASE_STEP_MS / speed);
    return () => window.clearInterval(timer);
  }, [isPlaying, speed]);

  const pickAgain = () => {
    setIsPlaying(false);
    setIsPicking(true);
    chart.selectReplayStart();
  };

  const cycleSpeed = () => setSpeed(speeds[(speeds.indexOf(speed) + 1) % speeds.length]);
  const hint = isPicking ? 'Tap the bar to replay from' : time === null ? '' : `Replaying, ${barTimeLabel(time, chartZone, timeframe)}`;

  return (
    <div className="replay-bar">
      <p className="replay-hint num" aria-live="polite">{hint}</p>
      <button className={isPicking ? 'replay-key tap is-active' : 'replay-key tap'} aria-label="Pick the bar to start from" aria-pressed={isPicking} onClick={pickAgain}><Icon name="pick" size={19} /></button>
      <button className="replay-key num tap" aria-label={`Speed: ${speed} times`} disabled={isPicking} onClick={cycleSpeed}>{speed}x</button>
      <button className="replay-play tap" aria-label={isPlaying ? 'Pause' : 'Play'} disabled={isPicking} onClick={() => setIsPlaying(!isPlaying)}><Icon name={isPlaying ? 'pause' : 'play'} size={19} isFilled={!isPlaying} /></button>
      <button className="replay-key tap" aria-label="Step one bar" disabled={isPicking || isPlaying} onClick={step}><Icon name="step" size={19} /></button>
      <button className="draw-done tap" onClick={onDone}>Done</button>
    </div>
  );
}
