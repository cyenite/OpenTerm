import { getTheme } from '@meridian/charts';
import { candlePalettes, skins } from '../../../src/lib/look';
import { useState } from 'react';
import { useStore } from '../../../src/lib/store';
import { feed, type FeedStatus, type MarketState } from '../feed';
import { prefs, type Prefs } from '../prefs';
import { isNativeApp } from '../native';
import { openFullSite } from '../../../src/lib/phone-layout';
import { AccountSection } from './AccountSection';
import { DragSheet, type Detent } from './DragSheet';
import { Icon } from './Icon';

const selectPrefs = (state: Prefs) => state;
const selectFeed = (state: MarketState) => state;

const feedStatusLabels: Record<FeedStatus, string> = {
  unset: 'Not set up in this build',
  loading: 'Connecting',
  ready: 'Connected',
  failed: 'Cannot be reached',
};

interface SettingsSheetProps {
  readonly onClose: () => void;
}

export function SettingsSheet({ onClose }: SettingsSheetProps) {
  const [detent, setDetent] = useState<Detent>('full');
  const { skin, up } = useStore(prefs, selectPrefs);
  const { status, markets } = useStore(feed.state, selectFeed);
  const head = (close: () => void) => (
    <div className="sheet-title">
      <h2>Settings</h2>
      <button className="text-button tap" onClick={close}>Done</button>
    </div>
  );

  return (
    <DragSheet label="Settings" head={head} detent={detent} onDetent={setDetent} onClose={onClose}>
      {() => (
        <>
          <AccountSection />

          <section className="settings-group">
            <h2>Theme</h2>
            <button className={skin === 'system' ? 'list-row card tap is-sel' : 'list-row card tap'} aria-pressed={skin === 'system'} onClick={() => prefs.set({ skin: 'system' })}>
              <Icon name="phone" />
              <span className="grow">Match the phone<small>Dark or Light, following the system setting</small></span>
              {skin === 'system' && <Icon name="check" />}
            </button>
            <div className="theme-grid">
              {skins.map((item) => (
                <button key={item.key} className={skin === item.key ? 'theme-tile tap is-sel' : 'theme-tile tap'} aria-pressed={skin === item.key} onClick={() => prefs.set({ skin: item.key })}>
                  <span className="theme-swatch a5" data-theme={item.key} data-up={up}>
                    <i className="is-up" /><i className="is-down" /><i className="is-up" /><i className="is-accent" />
                  </span>
                  <span>{getTheme(item.themeId)?.label.replace(/^Meridian /, '') ?? item.key}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="settings-group">
            <h2>Candle colours</h2>
            <ul className="list card">
              {candlePalettes.map((palette) => (
                <li key={palette.key}>
                  <button className={palette.key === up ? 'list-row tap is-sel' : 'list-row tap'} aria-pressed={palette.key === up} onClick={() => prefs.set({ up: palette.key })}>
                    <span className="palette-dots a5" data-up={palette.key}><i className="is-up" /><i className="is-down" /></span>
                    <span className="grow">{palette.label}<small>{palette.description}</small></span>
                    {palette.key === up && <Icon name="check" />}
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className="settings-group">
            <h2>Data</h2>
            <div className="list card">
              <div className="list-row">
                <Icon name="globe" />
                <span className="grow">OpenTerm Feed<small>{feedStatusLabels[status]}{status === 'ready' ? `, ${markets.filter((market) => !market.synthetic).length} markets` : ''}</small></span>
                <span className={status === 'ready' ? 'status-dot is-on' : 'status-dot'} />
              </div>
            </div>
          </section>

          <section className="settings-group">
            <h2>About</h2>
            <div className="list card">
              <div className="list-row">
                <Icon name="eye" />
                <span className="grow">Analysis only<small>OpenTerm Charts shows prices and charts. It cannot place trades.</small></span>
              </div>
              <button className="list-row tap" onClick={() => prefs.set({ hasSeenWelcome: false })}>
                <Icon name="reset" />
                <span className="grow">Show the welcome screen</span>
                <Icon name="chevr" />
              </button>
              {!isNativeApp && (
                <button className="list-row tap" onClick={openFullSite}>
                  <Icon name="globe" />
                  <span className="grow">Full site<small>The desktop layout, with every panel and tool</small></span>
                  <Icon name="chevr" />
                </button>
              )}
            </div>
          </section>
        </>
      )}
    </DragSheet>
  );
}
