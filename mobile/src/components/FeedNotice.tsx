import { useStore } from '../../../src/lib/store';
import { feed, type FeedStatus } from '../feed';

const selectState = (state: { status: FeedStatus; error: string }) => state;

// Says why there are no prices: a build without a feed address, or a feed that cannot be reached.
export function FeedNotice() {
  const { status, error } = useStore(feed.state, selectState);
  if (status === 'unset') return <p className="notice">This build has no data feed set up, so there are no prices to show.</p>;
  if (status === 'loading') return <p className="notice is-quiet">Loading markets...</p>;
  if (status !== 'failed') return null;
  return (
    <p className="notice">
      The data feed cannot be reached ({error}).
      <button className="link tap" onClick={() => void feed.load()}>Try again</button>
    </p>
  );
}
