import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import type { RendererSyncKind } from '../../shared/sync';
import { indicatorFavorites } from '../../src/lib/indicator-favorites';
import { loadSource } from '../../src/lib/pine/pine-storage';
import { Store } from '../../src/lib/store';
import { createSyncClient } from '../../src/lib/sync-client';
import { checkPreferences, checkSymbolDrawings, isObject, watchlistsFromMap, type Records } from '../../src/lib/sync-model';
import { checkPineScript, pineRecords, setSource, syncedPineScript, type RendererSource } from '../../src/lib/sync-source-kit';
import { googleReturnOf, pageGoogleRoute, WebSync, type GoogleRoute } from '../../src/web/sync';
import { community, communityReady, putSyncedScript, removeCommunityScript } from './community';
import { accountUrl, appVersion, googleAppLink, googleReturnUrl } from './config';
import { drawings, replaceDrawings } from './drawings';
import { isNativeApp } from './native';
import { nativeFetch } from './native-fetch';
import { defaultPrefs, prefs } from './prefs';
import { adoptDrawings, applyDrawings, drawingRecords, phoneLookOf, preferenceRecords, signedOutDrawings, signedOutSymbol, watchlistsRecord, type PhoneLook } from './sync-records';
import { forgetSynthetics, syntheticSource } from './synthetics';
import { forgetThemes, themeSource } from './themes';
import { forgetSyncedWatchlists, savedWatchlists, watchlists } from './watchlists';
import { editedKinds, workspaceKinds } from './workspace-view';
import { forgetWorkspaces, workspaces, workspaceSource } from './workspaces';

// Sync with an OpenTerm account: watchlists, drawings, favourite indicators with the community
// scripts they name, the theme and candle colours, the drawings of the desktop's workspaces, and those
// workspaces, imported themes and synthetic symbols to look at. The desktop's sync service runs in the app as it does in the web build.

export interface SyncedState {
  // Records as they last came from sync, for the parts the phone does not keep itself: other
  // markets' watchlists, every preference record, and drawings on broker charts.
  readonly watchlists: Records;
  readonly preferences: Records;
  readonly drawings: Records;
  // The theme and candle colours as the last workspace record left them.
  readonly seenLook: PhoneLook | null;
}

const KEY = 'openterm-charts.synced';

const FOREX = 'fx';

const records = (value: unknown): Records => isObject(value as Records) ? value as Records : {};

function load(): SyncedState {
  const fresh: SyncedState = { watchlists: {}, preferences: {}, drawings: {}, seenLook: null };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Record<keyof SyncedState, unknown>> | null;
    if (!raw || typeof raw !== 'object') return fresh;
    const look = raw.seenLook as PhoneLook | null;
    return {
      watchlists: records(raw.watchlists),
      preferences: records(raw.preferences),
      drawings: records(raw.drawings),
      seenLook: look && typeof look === 'object' && typeof look.skin === 'string' && typeof look.up === 'string' ? { skin: look.skin, up: look.up } : null,
    };
  } catch {
    return fresh;
  }
}

// Read before anything below writes it: signing out empties the record and keeps it.
const hasOlderRecords = localStorage.getItem(KEY) !== null;

export const synced = new Store<SyncedState>(load());

synced.subscribe(() => localStorage.setItem(KEY, JSON.stringify(synced.get())));

const adopted = adoptDrawings({ bySymbol: drawings.get().bySymbol, others: synced.get().drawings });
if (adopted) {
  replaceDrawings(adopted.bySymbol);
  synced.set({ drawings: adopted.others });
}

// Signing out forgets what came from the account and the phone cannot show, so it never reaches
// another account signed in here later. The open list's markets and the drawings on the feed's stay.
export function forgetSyncedRecords(): void {
  synced.set({ watchlists: {}, preferences: {}, drawings: {}, seenLook: null });
  forgetSyncedWatchlists();
  forgetWorkspaces();
  forgetSynthetics();
  forgetThemes();
  replaceDrawings(signedOutDrawings(drawings.get().bySymbol));
  prefs.set(({ symbol }) => ({ symbol: signedOutSymbol(symbol, defaultPrefs.symbol) }));
}

// Builds again only when an input changed, so the client sees the same object and skips the copy
// and checks.
function memo<A extends readonly unknown[], R>(inputs: () => A, build: (args: A) => R): () => R {
  let last: { inputs: A; result: R } | null = null;
  return () => {
    const next = inputs();
    if (last && next.every((item, index) => item === last!.inputs[index])) return last.result;
    last = { inputs: next, result: build(next) };
    return last.result;
  };
}

const pineSnapshot = memo(() => [community.get().scripts] as const, ([scripts]) => pineRecords(scripts, loadSource));

const sources: Partial<Record<RendererSyncKind, RendererSource>> = {
  ...Object.fromEntries(workspaceKinds.map((kind) => [kind, workspaceSource(kind)])),
  theme: themeSource,
  synthetic: syntheticSource,
  pineScript: {
    isAppliedFirst: true,
    snapshot: async () => {
      await communityReady;
      return pineSnapshot();
    },
    validate: checkPineScript,
    apply: async (change) => {
      for (const id of change.deletes) await removeCommunityScript(id);
      for (const [id, value] of Object.entries(change.upserts)) {
        const { script, source } = syncedPineScript(value, id);
        await putSyncedScript(script, source);
      }
    },
  },
  symbolDrawings: {
    snapshot: memo(() => [drawings.get().bySymbol, synced.get().drawings] as const, ([bySymbol, others]) => drawingRecords({ bySymbol, others })),
    validate: checkSymbolDrawings,
    apply: (change) => {
      const next = applyDrawings({ bySymbol: drawings.get().bySymbol, others: synced.get().drawings }, change);
      synced.set({ drawings: next.others });
      replaceDrawings(next.bySymbol);
    },
  },
  // A market's lists are never removed as a whole, as on the desktop.
  watchlists: {
    snapshot: memo(() => [synced.get().watchlists, savedWatchlists()] as const, ([others, own]) => ({ ...others, ...(own ? { [FOREX]: watchlistsRecord(own) } : {}) })),
    validate: (value, id) => void watchlistsFromMap(id, value, ''),
    apply: (change) => {
      const { [FOREX]: forex, ...others } = change.upserts;
      synced.set((state) => ({ watchlists: { ...state.watchlists, ...others } }));
      if (forex !== undefined) watchlists.set(watchlistsFromMap(FOREX, forex, watchlists.get().activeId));
    },
  },
  indicatorFavorites: setSource(() => indicatorFavorites.get().types, (types) => indicatorFavorites.set({ types }), (type) => type.length > 0),
  // Preferences are never removed as a whole, as on the desktop.
  preferences: {
    snapshot: memo(() => [synced.get().preferences, prefs.get().skin, prefs.get().up, synced.get().seenLook] as const, ([base, skin, up, seen]) => preferenceRecords(base, { skin, up }, seen)),
    validate: checkPreferences,
    apply: (change) => {
      const workspace = change.upserts.workspace;
      if (workspace !== undefined) prefs.set(phoneLookOf(workspace));
      const { skin, up } = prefs.get();
      synced.set((state) => ({ preferences: { ...state.preferences, ...change.upserts }, ...(workspace !== undefined ? { seenLook: { skin, up } } : {}) }));
    },
  },
};

// The app leaves for Google in the phone's browser, since Google refuses sign-in inside an app's
// web view. Appwrite sends the browser back to the web app's hand-on page, which opens the app.
const appGoogleRoute: GoogleRoute = {
  // Android may stop the app while the browser is in front, which would lose session storage.
  states: localStorage,
  backUrl: (state) => `${googleReturnUrl}?${new URLSearchParams({ google: state })}`,
  open: (url) => window.location.assign(url),
  listen: (take) => {
    const read = (url: string | undefined) => {
      const found = url?.startsWith(`${googleAppLink}?`) ? googleReturnOf(new URL(url).searchParams) : null;
      if (found) take(found);
    };
    void App.getLaunchUrl().then((launch) => read(launch?.url)).catch(() => undefined);
    void App.addListener('appUrlOpen', ({ url }) => read(url));
  },
};

const platformNames: Readonly<Record<string, string>> = { android: 'Android', ios: 'iOS' };

const kinds = Object.keys(sources) as RendererSyncKind[];

export const canSync = !!accountUrl;

const api = new WebSync({
  accountUrl: accountUrl || undefined,
  appVersion,
  ...(isNativeApp ? { deviceName: `OpenTerm Charts on ${platformNames[Capacitor.getPlatform()] ?? 'a phone'}`, fetch: nativeFetch } : { space: 'phone' }),
  google: isNativeApp ? appGoogleRoute : pageGoogleRoute(),
  kinds,
  viewedKinds: [...workspaceKinds.filter((kind) => !editedKinds.some((edited) => edited === kind)), 'theme', 'synthetic'],
  fixedKinds: editedKinds,
  isJoinMerged: true,
  hasOlderRecords,
});

const client = createSyncClient(api, sources, [prefs, drawings, synced, workspaces, watchlists, indicatorFavorites, community]);

export const syncState = client.store;

export const requestSync = client.request;

export const startSync = client.start;
