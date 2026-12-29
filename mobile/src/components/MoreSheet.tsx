import { feedSymbol } from '../../../shared/feeds';
import { useStore } from '../../../src/lib/store';
import { zoneLabel } from '../chart-clock';
import { chartLayouts } from '../chart-options';
import { prefs, type Prefs } from '../prefs';
import { useOpenWorkspace, useWorkspaces } from '../workspaces';
import { ChartLookControls } from './ChartLookControls';
import { LayoutGlyph } from './LayoutGlyph';
import { MenuRow } from './MenuRow';
import { Sheet } from './Sheet';

interface MoreSheetProps {
  readonly error: string;
  readonly symbol: string;
  readonly isSharing: boolean;
  readonly isReplaying: boolean;
  readonly onZone: () => void;
  readonly onGoTo: () => void;
  readonly onShare: () => void;
  readonly onClose: () => void;
  readonly onReplay: () => void;
  readonly onCompare: () => void;
  readonly onExpand: () => void;
  readonly onCalendar: () => void;
  readonly onWorkspaces: () => void;
}

const selectPrefs = (state: Prefs) => state;

export function MoreSheet({ error, symbol, isSharing, isReplaying, onZone, onGoTo, onShare, onClose, onReplay, onCompare, onExpand, onCalendar, onWorkspaces }: MoreSheetProps) {
  const { layout, compared, chartZone } = useStore(prefs, selectPrefs);
  const others = compared.filter((market) => market.symbol !== symbol).map((market) => feedSymbol(market.symbol));
  const open = useOpenWorkspace();
  const count = useWorkspaces().length;

  return (
    <Sheet title="More" isTall onClose={onClose}>
      <div className="group-card">
        {count > 0 && <MenuRow icon="boards" title="Workspaces" detail={open ? `${open.name} is open` : `${count} from your computer`} onPress={onWorkspaces} />}
        <MenuRow icon="compare" title="Compare" detail={others.length ? `With ${others.join(', ')}` : 'Other markets as lines on this chart'} onPress={onCompare} />
        <MenuRow icon="goto" title="Go to a date" detail={isReplaying ? 'After the replay' : 'Any day the feed has prices for'} isDisabled={isReplaying} onPress={onGoTo} />
        <MenuRow icon="replay" title="Bar replay" detail="Step through the past, bar by bar" onPress={onReplay} />
        <MenuRow icon="calendar" title="Economic calendar" detail="The week's events and reminders" onPress={onCalendar} />
        <MenuRow icon="share" title={isSharing ? 'Preparing the picture...' : 'Share chart'} detail="The chart as a picture" isDisabled={isSharing} onPress={onShare} />
        <MenuRow icon="expand" title="Full screen" detail="The chart and its controls only" onPress={onExpand} />
      </div>
      {error && <p className="field-error more-error">{error}</p>}
      <section className="sheet-section">
        <h3>Charts on screen</h3>
        <div className="layout-picker" role="radiogroup" aria-label="Charts on screen">
          {chartLayouts.map((option) => (
            <button key={option.key} role="radio" aria-checked={layout === option.key} aria-label={option.label} className={layout === option.key ? 'layout-option tap is-sel' : 'layout-option tap'} onClick={() => prefs.set({ layout: option.key })}>
              <LayoutGlyph rows={option.rows} columns={option.columns} />
            </button>
          ))}
        </div>
      </section>
      <section className="sheet-section">
        <h3>Chart</h3>
        <ChartLookControls />
        <div className="group-card"><MenuRow icon="clock" title="Time zone" detail={zoneLabel(chartZone)} onPress={onZone} /></div>
      </section>
    </Sheet>
  );
}
