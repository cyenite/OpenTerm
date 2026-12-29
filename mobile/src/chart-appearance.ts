import { getTheme } from '@meridian/charts';
import { useMemo } from 'react';
import { useStore } from '../../src/lib/store';
import { prefs, type Prefs } from './prefs';
import { synced, type SyncedState } from './sync';
import { desktopThemeId } from './sync-records';
import { appearanceWith, themeStore, type Appearance } from './theme';
import { importedThemes } from './themes';
import { chartStyleOf, type WorkspaceRecords } from './workspace-view';
import { useOpenRows, useOpenWorkspace, workspaces } from './workspaces';

const selectPrefs = (state: Prefs) => state;
const selectSynced = (state: SyncedState) => state;
const selectRecords = (state: { records: WorkspaceRecords }) => state.records;
const selectAppearance = (state: { appearance: Appearance }) => state.appearance;

// How the chart on screen is painted: as the desktop paints the open workspace's chart, else in the
// phone's own look. A market the workspace has no chart for takes its first chart's, since that is
// the chart it would be opened in there.
export function useChartAppearance(): Appearance {
  const own = useStore(themeStore, selectAppearance);
  const records = useStore(workspaces, selectRecords);
  const workspace = useOpenWorkspace();
  const { shown } = useOpenRows();
  const { up, skin, workspaceRowId } = useStore(prefs, selectPrefs);
  const { preferences, seenLook } = useStore(synced, selectSynced);
  const { themes } = useStore(importedThemes, (state) => state);
  const charts = workspace?.charts;
  const chartId = shown?.chartId ?? charts?.find((chart) => chart.id === workspaceRowId)?.id ?? charts?.[0]?.id;
  const style = useMemo(() => chartId === undefined ? null : chartStyleOf(records, chartId), [records, chartId]);
  return useMemo(() => {
    if (!style) return own;
    const themeId = style.themeId ?? desktopThemeId(preferences, { skin, up }, seenLook);
    const theme = (themeId === null ? undefined : getTheme(themeId)) ?? own.ground;
    return appearanceWith(theme, up, style.settings);
  }, [own, style, themes, preferences, skin, up, seenLook]);
}
