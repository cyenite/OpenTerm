import { App } from '@capacitor/app';
import { isNativeApp } from './native';

const handlers: (() => void)[] = [];

// Registers what Android's back key does while something is open; the latest one wins.
export function onBack(handler: () => void): () => void {
  handlers.push(handler);
  return () => {
    const at = handlers.lastIndexOf(handler);
    if (at >= 0) handlers.splice(at, 1);
  };
}

// The back key closes the top sheet. With none open it puts the app in the background, as
// Android apps do on their first screen, rather than closing it.
export function startBackKey(): void {
  if (!isNativeApp) return;
  void App.addListener('backButton', () => {
    const top = handlers.at(-1);
    if (top) top();
    else void App.minimizeApp();
  });
}
