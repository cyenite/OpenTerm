import { Capacitor, registerPlugin, SystemBars, SystemBarsStyle } from '@capacitor/core';
import type { MeridianMode } from '@meridian/charts';

interface WindowBackgroundPlugin {
  set(options: { color: string }): Promise<void>;
}

const windowBackground = registerPlugin<WindowBackgroundPlugin>('WindowBackground');

// True inside the Android or iOS app, false in a browser.
export const isNativeApp = Capacitor.isNativePlatform();

// Status bar icons light over a dark theme and dark over a light one, on the theme's background.
export function styleSystemBars(mode: MeridianMode, background: string): void {
  if (!isNativeApp) return;
  void SystemBars.setStyle({ style: mode === 'dark' ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => undefined);
  if (Capacitor.getPlatform() === 'android') void windowBackground.set({ color: background }).catch(() => undefined);
}
