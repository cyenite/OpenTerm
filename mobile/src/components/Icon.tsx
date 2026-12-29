const paths = {
  list: 'M5.5 4h8M5.5 8h8M5.5 12h8M2.5 4h.01M2.5 8h.01M2.5 12h.01',
  candles: 'M4.5 1.5v13M3 4.5h3v6H3zM11.5 1.5v12M10 3.5h3v5h-3z',
  hollow: 'M4.5 1.5v3M4.5 10.5v4M3 4.5h3v6H3zM11.5 1.5v2M11.5 8.5v5M10 3.5h3v5h-3z',
  bars: 'M5 2.5v11M3 5h2M5 10.5h2M11 2v10M9 4h2M11 8.5h2',
  heikin: 'M3 9.5v5M2 11h2v2.5H2zM6.3 7v5M5.3 8.5h2V11h-2zM9.7 4.5v5M8.7 6h2v2.5h-2zM13 1.5v5M12 3h2v2.5h-2z',
  home: 'M2.5 7.2L8 2.3l5.5 4.9v6.3h-11zM6.3 13.5V9.3h3.4v4.2',
  chart: 'M2.2 2v11.8h11.6M5.3 11V7.6M8.3 11V4.2M11.3 11V6',
  menu: 'M2.5 4h11M2.5 8h11M2.5 12h11',
  layers: 'M8 2l6 3-6 3-6-3zM2.2 8L8 10.9 13.8 8M2.2 10.9L8 13.8l5.8-2.9',
  boards: 'M2.5 2.5h11v4h-11zM2.5 9h4.7v4.5H2.5zM9.6 9h3.9v4.5H9.6z',
  expand: 'M9.5 2.5h4v4M6.5 13.5h-4v-4M13.5 2.5L9.3 6.7M2.5 13.5l4.2-4.2',
  shrink: 'M13.3 6.6h-4v-4M2.7 9.4h4v4M9.3 6.6l4.2-4.2M6.7 9.4l-4.2 4.2',
  chevl: 'M10 3.5L5.5 8l4.5 4.5',
  line: 'M1.5 11.5l3.8-4 3 2.4 5.2-6.4',
  area: 'M1.5 11.5l3.8-4 3 2.4 5.2-6.4M1.5 14h13',
  baseline: 'M1.5 8h13M1.5 10.5l3-4 3 3.5 3-5 3.5 3',
  gear: 'M8 5.6a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8zM8 1.5v1.8M8 12.7v1.8M1.5 8h1.8M12.7 8h1.8M3.4 3.4l1.3 1.3M11.3 11.3l1.3 1.3M3.4 12.6l1.3-1.3M11.3 4.7l1.3-1.3',
  search: 'M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10zM10.6 10.6L14 14',
  plus: 'M8 3v10M3 8h10',
  chevd: 'M4 6l4 4 4-4',
  chevr: 'M6 3.5l4.5 4.5L6 12.5',
  fx: 'M1.5 12l3.5-4.2 3 2.4L14.5 3.5',
  star: 'M8 2l1.8 3.9 4.2.5-3.1 2.9.8 4.2L8 11.4l-3.7 2.1.8-4.2L2 6.4l4.2-.5z',
  check: 'M3.5 8.5l3 3 6-7',
  close: 'M4 4l8 8M12 4l-8 8',
  trash: 'M2.5 4.5h11M6.3 4.5V3h3.4v1.5M4.2 4.5l.7 9h6.2l.7-9',
  sliders: 'M2.5 4.5h6M11.5 4.5h2M2.5 11.5h2M7.5 11.5h6M10 3v3M6 10v3',
  globe: 'M8 14.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM1.5 8h13M8 1.5c1.8 1.8 2.6 4 2.6 6.5S9.8 12.7 8 14.5M8 1.5C6.2 3.3 5.4 5.5 5.4 8s.8 4.7 2.6 6.5',
  phone: 'M5 1.5h6v13H5zM7.3 12.3h1.4',
  eye: 'M1.5 8s2.5-4.5 6.5-4.5S14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8zM8 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  reset: 'M2.5 8a5.5 5.5 0 1 0 1.7-4M2.5 2.5V5.2h2.7',
  pencil: 'M10.6 2.4l3 3L6 13H3v-3zM9.1 3.9l3 3',
  bell: 'M4 11.2V7.3a4 4 0 0 1 8 0v3.9l1.4 1.3H2.6zM6.4 14a1.7 1.7 0 0 0 3.2 0',
  calendar: 'M2.5 3.5h11v10h-11zM2.5 6.7h11M5.3 1.8v3M10.7 1.8v3',
  more: 'M3.2 8.6a.6.6 0 1 0 0-1.2.6.6 0 0 0 0 1.2zM8 8.6a.6.6 0 1 0 0-1.2.6.6 0 0 0 0 1.2zM12.8 8.6a.6.6 0 1 0 0-1.2.6.6 0 0 0 0 1.2z',
  compare: 'M1.5 12l3.6-4 2.8 2.2 5.6-6.7M1.5 5.5l3.4 3 3-2.6 6.1 4.4',
  layout: 'M2 2.5h12v11H2zM8 2.5v11M2 8h6',
  replay: 'M3 3v10M6.3 3.6l7 4.4-7 4.4z',
  share: 'M8 9.8V1.8M5.2 4.4L8 1.6l2.8 2.8M3 7.5v6h10v-6',
  clock: 'M8 14.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM8 4.3V8l2.6 1.6',
  play: 'M4.5 2.8l9 5.2-9 5.2z',
  pause: 'M4.5 3v10M11.5 3v10',
  step: 'M3 3l7 5-7 5zM12.5 3v10',
  pick: 'M8 1.5v3M8 11.5v3M1.5 8h3M11.5 8h3M8 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  single: 'M2 2.5h12v11H2z',
  quad: 'M2 2.5h12v11H2zM8 2.5v11M2 8h12',
  split: 'M2 2.5h12v11H2zM2 8h12',
  trend: 'M2.5 13.5l11-11M2.5 13.5h.1M13.5 2.5h.1',
  hline: 'M1.5 8h13M4 8h.1M12 8h.1',
  vline: 'M8 1.5v13',
  ray: 'M2.5 12.5L14.5 4.5M2.5 12.5h.1',
  fib: 'M1.5 2.5h13M1.5 6h13M1.5 9.5h13M1.5 13.5h13M3 13.5L13 2.5',
  rect: 'M2.5 4h11v8h-11z',
  text: 'M3 3.5h10M8 3.5v10M6 13.5h4',
  arrow: 'M3 13L13 3M7.5 3H13v5.5',
  measure: 'M2.5 13.5h11M2.5 13.5v-11M5 11l3.5-4 2 2 3-4',
  undo: 'M5.2 3.2L2.5 6l2.7 2.8M2.5 6h7.3a3.7 3.7 0 0 1 0 7.4H6.5',
  magnet: 'M3.5 2.5v6a4.5 4.5 0 0 0 9 0v-6M3.5 5.5h3M9.5 5.5h3M6.5 2.5v6a1.5 1.5 0 0 0 3 0v-6',
  lock: 'M3.5 7h9v7h-9zM5.5 7V5a2.5 2.5 0 0 1 5 0v2',
  unlock: 'M3.5 7h9v7h-9zM5.5 7V5a2.5 2.5 0 0 1 4.8-1',
  hide: 'M1.5 8s2.5-4.5 6.5-4.5S14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8zM2.5 2.5l11 11',
  goto: 'M2.5 3.5h11v10h-11zM2.5 6.5h11M5.5 2v3M10.5 2v3M6 10h4M8.3 8.3L10 10l-1.7 1.7',
  grip: 'M3 5.5h10M3 8h10M3 10.5h10',
  sort: 'M5 3v10M2.5 10.5L5 13l2.5-2.5M9 4h5M9 8h3.5M9 12h2',
  pin: 'M6 2h4l-.6 4.2 2.6 2.3H4l2.6-2.3zM8 8.5V14',
} as const;

export type IconName = keyof typeof paths;

interface IconProps {
  readonly size?: number;
  readonly name: IconName;
  readonly isFilled?: boolean;
}

export function Icon({ size = 18, name, isFilled = false }: IconProps) {
  return (
    <svg className={isFilled ? 'icon is-filled' : 'icon'} width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}
