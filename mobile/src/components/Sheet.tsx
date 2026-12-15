import { useEffect, type ReactNode } from 'react';
import { onBack } from '../back';
import { Icon } from './Icon';

interface SheetProps {
  readonly title: string;
  readonly isTall?: boolean;
  readonly action?: ReactNode;
  readonly children: ReactNode;
  readonly onClose: () => void;
}

// A panel that rises from the bottom over a dimmed screen; a tap outside, Escape or Android's
// back key closes it.
export function Sheet({ title, isTall = false, action, children, onClose }: SheetProps) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const stopBack = onBack(onClose);
    return () => {
      window.removeEventListener('keydown', onKey);
      stopBack();
    };
  }, [onClose]);

  return (
    <div className="sheet-layer" onClick={onClose}>
      <section className={isTall ? 'sheet is-tall' : 'sheet'} role="dialog" aria-label={title} onClick={(event) => event.stopPropagation()}>
        <div className="sheet-grab" />
        <header className="sheet-head">
          <h2>{title}</h2>
          {action}
          <button className="icon-button tap" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
        </header>
        <div className="sheet-body">{children}</div>
      </section>
    </div>
  );
}
