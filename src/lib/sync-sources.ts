import { customColorList, drawingToolInfo, onCustomColorsChange, saveDrawingFavorites, setCustomColors, type DrawingTemplate } from '@meridian/charts';
import { parseRiskPreferences, webRiskStorageKey } from '../../shared/automation';
import { markets, type Market } from '../../shared/protocol';
import type { Json, RendererSyncKind } from '../../shared/sync';
import { automation } from './automation';
import { importedThemes, removeImportedTheme, saveImportedTheme } from './custom-themes';
import { drawingTemplates, restoreDrawingLooks, restoreDrawingTemplates } from './drawing-templates';
import { drawingTools } from './drawing-tools';
import { indicatorFavorites } from './indicator-favorites';
import { isChartTimeframe, type ChartTimeframe } from './mt5-timeframes';
import { pineScripts, pineScriptSource, pineScriptsReady, putSyncedPineScript, removePineScripts, type PineScript } from './pine/pine-scripts';
import { isWeb } from './platform';
import { priceAlerts, priceAlertsStorageKey, savePriceAlerts, updateAlerts } from './price-alerts';
import { restoreAlerts } from './price-alerts-model';
import { riskPreferences, riskTicketStorageKeys } from './risk-preferences';
import type { Store } from './store';
import { symbolDrawings } from './symbol-drawings';
import type { StoredCopy } from './sync-client';
import { customSynthetics, removeSynthetics, saveSynthetic } from './synthetics/definitions';
import {
  applyPreferencesChange, applyWorkspaceChange, checkPreferences, checkSymbolDrawings, checkWorkspaceRecord, drawingMap, isObject, orderedMap, restoreDrawingMap,
  SINGLETON, toJson, watchlistsFromMap, workspacePreferences, workspaceRecords, type Records, type WorkspaceKind,
} from './sync-model';
import { checkPineScript, checkSingleton, fail, pineRecords, setSource, singletonValue, syncedPineScript, syncedSynthetic, syncedTheme, syntheticRecords, themeRecords, type RendererSource } from './sync-source-kit';
import { timeframeFavorites } from './timeframe-favorites';
import { assistantPreferences, restoreAssistantPreferences } from './trade-assistant';
import { savedWatchlists, setSavedWatchlists, watchlists } from './watchlists';
import { markSyncedDrawings, saveWorkspace, workspace, workspaceStorageKey } from './workspace';

// The renderer's side of sync: each kind's records read from and written to its store. The main
// process holds the keys and the engine, and asks for these over IPC.

const workspaceSource = (kind: WorkspaceKind): RendererSource => ({
  snapshot: () => workspaceRecords(workspace.get(), kind),
  validate: (value, id) => checkWorkspaceRecord(kind, id, value),
  apply: (change) => workspace.set((state) => applyWorkspaceChange(state, kind, change, markSyncedDrawings)),
});

// Drawing templates are one map item per tool and name.
function templatesFromMap(value: Json): Record<string, DrawingTemplate[]> {
  if (!isObject(value)) fail('Drawing templates must be a map.');
  const byType: Record<string, DrawingTemplate[]> = {};
  for (const [key, item] of Object.entries(value)) {
    const split = key.indexOf('/');
    const [type, name] = [key.slice(0, split), key.slice(split + 1)];
    const restored = split > 0 ? restoreDrawingTemplates({ [type]: [item] })[type]?.[0] : undefined;
    if (!restored || restored.name !== name) fail(`Drawing template ${key} is not readable.`);
    (byType[type] ??= []).push(restored);
  }
  for (const list of Object.values(byType)) list.sort((left, right) => left.name.localeCompare(right.name));
  return byType;
}

function looksFromMap(value: Json): Record<string, DrawingTemplate> {
  if (!isObject(value)) fail('Drawing looks must be a map.');
  const looks = restoreDrawingLooks(value);
  if (Object.keys(looks).length !== Object.keys(value).length) fail('A drawing look is not readable.');
  return looks;
}

// Read again only when the list of scripts changes: every other edit also asks for a snapshot,
// and rebuilding a thousand records each time held the window.
let pineSnapshot: { scripts: readonly PineScript[]; records: Promise<Records> } | null = null;

function readRiskTicket(market: Market): Json | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(riskTicketStorageKeys[market]) ?? 'null') as Json;
    return isObject(value) ? toJson(value) : undefined;
  } catch {
    return undefined;
  }
}

export const syncSources: Readonly<Record<RendererSyncKind, RendererSource>> = {
  theme: {
    snapshot: () => themeRecords(importedThemes.get().themes),
    validate: (value, id) => void syncedTheme(id, value),
    apply: (change) => {
      change.deletes.forEach(removeImportedTheme);
      for (const [id, value] of Object.entries(change.upserts)) saveImportedTheme(syncedTheme(id, value));
    },
  },
  pineScript: {
    isAppliedFirst: true,
    // A pasted script whose source is missing is still listed, so it reads as invalid rather than
    // deleted. TradingView scripts travel without theirs: reading a thousand sources for every
    // snapshot, and holding them in the sync state, froze both processes on each edit.
    snapshot: async () => {
      await pineScriptsReady;
      const { scripts } = pineScripts.get();
      if (pineSnapshot?.scripts !== scripts) {
        const records = pineRecords(scripts, pineScriptSource);
        pineSnapshot = { scripts, records };
        records.catch(() => { if (pineSnapshot?.records === records) pineSnapshot = null; });
      }
      return pineSnapshot.records;
    },
    validate: checkPineScript,
    apply: async (change) => {
      if (change.deletes.length) removePineScripts(change.deletes);
      for (const [id, value] of Object.entries(change.upserts)) {
        const { script, source } = syncedPineScript(value, id);
        await putSyncedPineScript(script, source);
      }
    },
  },
  synthetic: {
    snapshot: () => syntheticRecords(customSynthetics.get().definitions),
    validate: (value, id) => void syncedSynthetic(id, value),
    apply: (change) => {
      removeSynthetics(change.deletes);
      for (const [id, value] of Object.entries(change.upserts)) saveSynthetic(syncedSynthetic(id, value));
    },
  },
  chart: workspaceSource('chart'),
  chartDrawings: workspaceSource('chartDrawings'),
  layout: workspaceSource('layout'),
  layoutCharts: workspaceSource('layoutCharts'),
  layoutDrawings: workspaceSource('layoutDrawings'),
  layoutOrder: workspaceSource('layoutOrder'),
  symbolDrawings: {
    snapshot: () => Object.fromEntries(Object.entries(symbolDrawings.get().bySymbol).map(([key, drawings]) => [key, drawingMap(drawings)])),
    validate: checkSymbolDrawings,
    apply: (change) => symbolDrawings.set((state) => {
      const bySymbol = Object.fromEntries(Object.entries(state.bySymbol).filter(([key]) => !change.deletes.includes(key)));
      for (const [key, value] of Object.entries(change.upserts)) {
        const drawings = restoreDrawingMap(value);
        if (drawings.length) bySymbol[key] = drawings;
        else delete bySymbol[key];
      }
      return { bySymbol };
    }),
  },
  chartProfile: workspaceSource('chartProfile'),
  chartTemplate: workspaceSource('chartTemplate'),
  drawingTemplates: {
    snapshot: () => ({ [SINGLETON]: toJson(Object.fromEntries(Object.entries(drawingTemplates.get().byType).flatMap(([type, list]) => list.map((template) => [`${type}/${template.name}`, template])))) }),
    validate: (value, id) => {
      checkSingleton(id);
      templatesFromMap(value);
    },
    apply: (change) => {
      const value = singletonValue(change);
      if (value !== null) drawingTemplates.set({ byType: Array.isArray(value) ? {} : templatesFromMap(value) });
    },
  },
  drawingLooks: {
    snapshot: () => ({ [SINGLETON]: toJson(drawingTemplates.get().lastByType) }),
    validate: (value, id) => {
      checkSingleton(id);
      looksFromMap(value);
    },
    apply: (change) => {
      const value = singletonValue(change);
      if (value !== null) drawingTemplates.set({ lastByType: Array.isArray(value) ? {} : looksFromMap(value) });
    },
  },
  watchlists: {
    snapshot: () => Object.fromEntries(markets.flatMap(({ key }) => {
      const state = savedWatchlists(key);
      return state ? [[key, orderedMap(state.lists, ({ name, entries }) => ({ name, entries }))]] : [];
    })),
    validate: (value, id) => void watchlistsFromMap(id, value, ''),
    // Which list is open stays with each computer. A market's lists are never removed as a whole.
    apply: (change) => {
      for (const [market, value] of Object.entries(change.upserts)) {
        setSavedWatchlists(market as Market, watchlistsFromMap(market, value, savedWatchlists(market as Market)?.activeId ?? ''));
      }
    },
  },
  indicatorFavorites: setSource(() => indicatorFavorites.get().types, (types) => indicatorFavorites.set({ types }), (type) => type.length > 0),
  timeframeFavorites: setSource(() => timeframeFavorites.get().labels, (labels) => timeframeFavorites.set({ labels: labels as ChartTimeframe[] }), isChartTimeframe),
  drawingFavorites: setSource(() => drawingTools.get().favorites, (favorites) => {
    saveDrawingFavorites(favorites);
    drawingTools.set({ favorites });
  }, (type) => drawingToolInfo.has(type)),
  customColors: {
    snapshot: () => ({ [SINGLETON]: [...customColorList()] }),
    validate: (value, id) => {
      checkSingleton(id);
      if (!Array.isArray(value) || value.length > 10 || value.some((color) => typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color))) fail('Custom colours must be up to ten #rrggbb colours.');
    },
    apply: (change) => {
      const value = singletonValue(change);
      if (value !== null) setCustomColors(value as string[]);
    },
  },
  priceAlert: {
    snapshot: () => Object.fromEntries(priceAlerts.get().alerts.map(({ id, ...alert }) => [id, toJson(alert)])),
    validate: (value, id) => {
      if (!isObject(value) || restoreAlerts([{ ...value, id }]).length !== 1) fail(`Alert ${id} is not readable.`);
    },
    apply: (change) => {
      const alerts = priceAlerts.get().alerts.filter((alert) => !change.deletes.includes(alert.id));
      for (const [id, value] of Object.entries(change.upserts)) {
        const [alert] = restoreAlerts([{ ...(value as object), id }]);
        const index = alerts.findIndex((candidate) => candidate.id === id);
        if (index < 0) alerts.push(alert);
        else alerts[index] = alert;
      }
      updateAlerts(alerts);
    },
  },
  // Preferences are never removed as a whole; a deletion leaves this computer's as they are.
  preferences: {
    snapshot: async () => {
      const records: Record<string, Json> = {
        workspace: workspacePreferences(workspace.get()),
        tradeAssistant: toJson(assistantPreferences.get()),
      };
      // In a browser these are defaults until someone chooses or syncs them, and would replace a desktop's.
      if (!isWeb || localStorage.getItem(webRiskStorageKey) !== null) records.risk = toJson(await automation.request('preferences.risk', {}));
      for (const { key } of markets) {
        const ticket = readRiskTicket(key);
        if (ticket !== undefined) records[`riskTicket:${key}`] = ticket;
      }
      return records;
    },
    validate: checkPreferences,
    apply: async (change) => {
      for (const [id, value] of Object.entries(change.upserts)) {
        if (id === 'workspace') workspace.set((state) => applyPreferencesChange(state, value));
        else if (id === 'tradeAssistant') assistantPreferences.set(restoreAssistantPreferences({ ...assistantPreferences.get(), ...(value as object) }));
        else if (id === 'risk') riskPreferences.set(await automation.request('preferences.setRisk', parseRiskPreferences({ ...riskPreferences.get(), ...(value as object) })));
        else {
          const market = markets.find(({ key }) => id === `riskTicket:${key}`)?.key;
          if (market) localStorage.setItem(riskTicketStorageKeys[market], JSON.stringify({ ...(readRiskTicket(market) as object | undefined), ...(value as object) }));
        }
      }
    },
  },
};

// Every store sync reads, for telling the main process an edit happened. The Risk Ticket saves its
// settings itself, so they are found at the next sync instead.
export const syncedStores: readonly Pick<Store<object>, 'subscribe'>[] = [
  workspace, symbolDrawings, drawingTemplates, importedThemes, customSynthetics, watchlists, indicatorFavorites, timeframeFavorites, drawingTools, priceAlerts, pineScripts, assistantPreferences, riskPreferences,
  { subscribe: onCustomColorsChange },
];

export const storedCopies: readonly StoredCopy[] = [
  { key: workspaceStorageKey, save: saveWorkspace },
  { key: priceAlertsStorageKey, save: () => savePriceAlerts() },
];
