const paths = {
  list: 'M5.5 4h8M5.5 8h8M5.5 12h8M2.5 4h.01M2.5 8h.01M2.5 12h.01',
  candles: 'M4.5 1.5v13M3 4.5h3v6H3zM11.5 1.5v12M10 3.5h3v5h-3z',
  hollow: 'M4.5 1.5v3M4.5 10.5v4M3 4.5h3v6H3zM11.5 1.5v2M11.5 8.5v5M10 3.5h3v5h-3z',
  bars: 'M5 2.5v11M3 5h2M5 10.5h2M11 2v10M9 4h2M11 8.5h2',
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
