import { useStore } from '../../../src/lib/store';
import { prefs, type Prefs } from '../prefs';
import { declineTour, startTour } from '../tour';
import { Icon } from './Icon';

const selectHasSeen = (state: Prefs) => state.hasSeenTour;

// Offered once over the chart, to people whose app is older than the walkthrough or who signed in
// instead of taking it.
export function TourOffer() {
  const hasSeenTour = useStore(prefs, selectHasSeen);
  if (hasSeenTour) return null;
  return (
    <p className="notice is-quiet tour-offer">
      <span className="grow">Not sure where something is?<button className="link tap" onClick={startTour}>Show me around</button></span>
      <button className="icon-button tap" aria-label="Dismiss" onClick={declineTour}><Icon name="close" size={14} /></button>
    </p>
  );
}
