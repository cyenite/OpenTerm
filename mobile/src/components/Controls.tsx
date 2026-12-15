import type { ReactNode } from 'react';

interface SwitchRowProps {
  readonly label: string;
  readonly detail?: string;
  readonly isOn: boolean;
  readonly onChange: (isOn: boolean) => void;
}

export function SwitchRow({ label, detail, isOn, onChange }: SwitchRowProps) {
  return (
    <button className="switch-row tap" role="switch" aria-checked={isOn} onClick={() => onChange(!isOn)}>
      <span className="grow">
        <span className="switch-label">{label}</span>
        {detail && <small>{detail}</small>}
      </span>
      <span className="sw"><i /></span>
    </button>
  );
}

interface SegmentedProps<T extends string> {
  readonly label: string;
  readonly value: T;
  readonly options: readonly { key: T; label: ReactNode }[];
  readonly onChange: (value: T) => void;
}

// One choice among a few, with a thumb that slides to it.
export function Segmented<T extends string>({ label, value, options, onChange }: SegmentedProps<T>) {
  const at = Math.max(0, options.findIndex((option) => option.key === value));
  return (
    <div className="segs phone-segs" role="radiogroup" aria-label={label}>
      <span className="thumb" style={{ left: `calc(${(at / options.length) * 100}% + 2px)`, width: `calc(${100 / options.length}% - 4px)` }} />
      {options.map((option) => (
        <button key={option.key} className={option.key === value ? 'seg is-on tap' : 'seg tap'} role="radio" aria-checked={option.key === value} onClick={() => onChange(option.key)}>{option.label}</button>
      ))}
    </div>
  );
}
