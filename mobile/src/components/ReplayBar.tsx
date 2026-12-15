import type { MeridianChart } from '@meridian/charts';
import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';

interface ReplayBarProps {
  readonly chart: MeridianChart;
  readonly onDone: () => void;
}

const speeds = [1, 2, 5, 10] as const;
const BASE_STEP_MS = 1000;

const timeFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' });

// Bar replay, driven from here rather than by the chart's own desktop controls: pick a start bar,
// then play or step one bar at a time. Leaving puts the chart back on live data.
export function ReplayBar({ chart, onDone }: ReplayBarProps) {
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
  const hint = isPicking ? 'Tap the bar to replay from' : time === null ? '' : `Replaying, ${timeFormat.format(time)}`;

  return (
    <div className="draw-bar replay-bar">
      <p className="draw-hint is-shown num" aria-live="polite">{hint}</p>
      <div className="draw-row replay-row">
        <button className={isPicking ? 'draw-tool tap is-active' : 'draw-tool tap'} onClick={pickAgain}>
          <span className="dock-glyph"><Icon name="pick" size={20} /></span>
          <span className="dock-label">Start bar</span>
        </button>
        <button className="draw-tool tap" disabled={isPicking} onClick={cycleSpeed}>
          <span className="dock-glyph num replay-speed">{speed}x</span>
          <span className="dock-label">Speed</span>
        </button>
        <button className="replay-play tap" aria-label={isPlaying ? 'Pause' : 'Play'} disabled={isPicking} onClick={() => setIsPlaying(!isPlaying)}>
          <Icon name={isPlaying ? 'pause' : 'play'} size={22} isFilled={!isPlaying} />
        </button>
        <button className="draw-tool tap" disabled={isPicking || isPlaying} onClick={step}>
          <span className="dock-glyph"><Icon name="step" size={20} /></span>
          <span className="dock-label">Step</span>
        </button>
        <button className="draw-done tap" onClick={onDone}>Done</button>
      </div>
    </div>
  );
}
