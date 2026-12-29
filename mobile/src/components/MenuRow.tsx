import { Icon, type IconName } from './Icon';

interface MenuRowProps {
  readonly icon?: IconName;
  readonly title: string;
  readonly detail?: string;
  readonly end?: IconName;
  // Set on a row that turns something on and off in place of opening it.
  readonly isOn?: boolean;
  readonly isDisabled?: boolean;
  readonly onPress: () => void;
}

export function MenuRow({ icon, title, detail, end = 'chevr', isOn, isDisabled = false, onPress }: MenuRowProps) {
  return (
    <button className="menu-row tap" role={isOn === undefined ? undefined : 'switch'} aria-checked={isOn} disabled={isDisabled} onClick={onPress}>
      {icon && <span className="menu-tile"><Icon name={icon} size={17} /></span>}
      <span className="grow">
        <b>{title}</b>
        {detail && <small>{detail}</small>}
      </span>
      {isOn === undefined ? <Icon name={end} size={16} /> : <span className="sw"><i /></span>}
    </button>
  );
}
