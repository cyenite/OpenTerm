import { useStore } from '../../../src/lib/store';
import { chartLayouts, chartToggles, scaleModes, type ChartLayout } from '../chart-options';
import { countdown } from '../calendar';
import { prefs, type Prefs } from '../prefs';
import { sessionStatuses, STRIP_AFTER_MS, STRIP_BEFORE_MS, type SessionStatus } from '../../../src/lib/session-status';
import { useNow } from '../use-now';
import { Segmented, SwitchRow } from './Controls';
import { Icon, type IconName } from './Icon';
import { AccountRow } from './AccountSection';
import { Sheet } from './Sheet';

interface MoreSheetProps {
  readonly error: string;
  readonly isSharing: boolean;
  readonly onInfo: () => void;
  readonly onShare: () => void;
  readonly onClose: () => void;
  readonly onReplay: () => void;
  readonly onAccount: () => void;
}

const layoutIcons: Record<ChartLayout, IconName> = { single: 'single', split: 'split', quad: 'quad' };
const hourFormat = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

const selectPrefs = (state: Prefs) => state;

export function MoreSheet({ error, isSharing, onInfo, onShare, onClose, onReplay, onAccount }: MoreSheetProps) {
  const { layout, chartLook } = useStore(prefs, selectPrefs);
  const setLook = (patch: Partial<typeof chartLook>) => prefs.set({ chartLook: { ...chartLook, ...patch } });

  return (
    <Sheet title="More" isTall onClose={onClose}>
      <AccountRow onOpen={onAccount} />
      <div className="action-grid">
        <ActionTile icon="replay" label="Bar replay" detail="Trade the past, bar by bar" onClick={onReplay} />
        <ActionTile icon="share" label={isSharing ? 'Preparing...' : 'Share'} detail="The chart as a picture" isDisabled={isSharing} onClick={onShare} />
        <ActionTile icon="info" label="Symbol info" detail="Spread, ranges, events" onClick={onInfo} />
      </div>
      {error && <p className="field-error more-error">{error}</p>}
      <section className="sheet-section">
        <h3>Layout</h3>
        <div className="layout-picker" role="radiogroup" aria-label="Charts on screen">
          {chartLayouts.map((option) => (
            <button key={option.key} role="radio" aria-checked={layout === option.key} className={layout === option.key ? 'layout-option tap is-sel' : 'layout-option tap'} onClick={() => prefs.set({ layout: option.key })}>
              <Icon name={layoutIcons[option.key]} size={26} />
              <span>{option.label}</span>
            </button>
          ))}
        </div>
      </section>
      <section className="sheet-section">
        <h3>Market sessions</h3>
        <SessionsCard />
      </section>
      <section className="sheet-section">
        <h3>Chart</h3>
        <Segmented label="Price scale" value={chartLook.scaleMode} options={scaleModes} onChange={(scaleMode) => setLook({ scaleMode })} />
        <div className="group-card">
          {chartToggles.map((toggle) => <SwitchRow key={toggle.key} label={toggle.label} isOn={chartLook[toggle.key]} onChange={(isOn) => setLook({ [toggle.key]: isOn })} />)}
        </div>
      </section>
    </Sheet>
  );
}

interface ActionTileProps {
  readonly icon: IconName;
  readonly label: string;
  readonly detail: string;
  readonly isDisabled?: boolean;
  readonly onClick: () => void;
}

function ActionTile({ icon, label, detail, isDisabled = false, onClick }: ActionTileProps) {
  return (
    <button className="action-tile tap" disabled={isDisabled} onClick={onClick}>
      <span className="action-icon"><Icon name={icon} size={20} /></span>
      <span className="action-label">{label}</span>
      <span className="action-detail">{detail}</span>
    </button>
  );
}

// The four forex sessions on a strip from eight hours ago to sixteen ahead, with now marked,
// then each one's state and when it next changes.
function SessionsCard() {
  const now = useNow(30_000);
  const statuses = sessionStatuses(now);
  const span = STRIP_BEFORE_MS + STRIP_AFTER_MS;
  const at = (time: number) => `${(time - now + STRIP_BEFORE_MS) / span * 100}%`;
  const ticks = [-6, 0, 6, 12].map((hours) => now + hours * 3_600_000);
  return (
    <div className="sessions-card">
      <div className="session-strip" aria-hidden="true">
        {statuses.map((status) => (
          <div key={status.key} className="session-lane" data-session={status.key}>
            {status.bands.map((band) => <i key={band.start} style={{ left: at(band.start), width: `${(band.end - band.start) / span * 100}%` }} />)}
          </div>
        ))}
        <span className="session-now" style={{ left: at(now) }} />
        <div className="session-ticks num">
          {ticks.map((tick) => <span key={tick} style={{ left: at(tick) }}>{tick === now ? 'Now' : hourFormat.format(tick)}</span>)}
        </div>
      </div>
      {statuses.map((status) => <SessionRow key={status.key} now={now} status={status} />)}
    </div>
  );
}

interface SessionRowProps {
  readonly now: number;
  readonly status: SessionStatus;
}

function SessionRow({ now, status }: SessionRowProps) {
  return (
    <div className="session-row" data-session={status.key}>
      <span className="session-swatch" />
      <span className="session-name">{status.label}</span>
      <span className={status.isOpen ? 'session-state is-open' : 'session-state'}>{status.isOpen ? 'Open' : 'Closed'}</span>
      <span className="session-change num">{status.isOpen ? 'closes' : 'opens'} in {countdown(status.changeAt - now)}</span>
    </div>
  );
}
