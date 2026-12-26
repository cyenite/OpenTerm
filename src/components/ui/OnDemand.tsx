import { useEffect, useState, type ComponentType } from 'react';
import { OnDemandPart } from '../../lib/on-demand';
import { isWeb } from '../../lib/platform';
import { Dialog } from '../dialogs/Dialog';

interface LoadFailureProps {
  readonly onRetry: () => void;
}

export function PanelFailure({ onRetry }: LoadFailureProps) {
  return (
    <div className="load-failure" role="alert">
      <p>This part of OpenTerm could not be loaded. If trying again does not help, {isWeb ? 'reload the page' : 'restart OpenTerm'}.</p>
      <button type="button" className="btn tap" onClick={onRetry}>Try again</button>
    </div>
  );
}

export function DialogFailure({ onRetry }: LoadFailureProps) {
  return <Dialog title="Could not open"><PanelFailure onRetry={onRetry} /></Dialog>;
}

// A component whose code loads on first use. Loaded code renders in the same pass as any other
// component, so nothing blinks and a field that takes the focus gets it as before; until then the
// place stays empty, which on a computer's own disk lasts a few milliseconds.
export function onDemand<P extends object>(read: () => Promise<ComponentType<P>>, Failure: ComponentType<LoadFailureProps> = PanelFailure): ComponentType<P> {
  const part = new OnDemandPart(read);
  return function OnDemand(props: P) {
    const [Loaded, setLoaded] = useState(() => part.loaded);
    const [hasFailed, setHasFailed] = useState(false);
    useEffect(() => {
      if (Loaded || hasFailed) return;
      let isMounted = true;
      part.load().then(
        (component) => { if (isMounted) setLoaded(() => component); },
        () => { if (isMounted) setHasFailed(true); },
      );
      return () => { isMounted = false; };
    }, [Loaded, hasFailed]);
    if (Loaded) return <Loaded {...props} />;
    return hasFailed ? <Failure onRetry={() => setHasFailed(false)} /> : null;
  };
}
