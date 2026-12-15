import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import type { DevicePlatform } from '../../shared/feed-alerts';
import { hasPush } from './config';
import { isNativeApp } from './native';

export const devicePlatform = (): DevicePlatform => {
  const platform = Capacitor.getPlatform();
  return platform === 'android' || platform === 'ios' ? platform : 'web';
};

// The phone's push token, asking for permission first when `canAsk`; otherwise only when it was
// already given. Undefined in a browser, when permission is refused, or when the app was built
// without push credentials: alerts then show only in the app.
export async function pushToken(canAsk: boolean): Promise<string | undefined> {
  if (!isNativeApp || !hasPush) return undefined;
  try {
    const permission = canAsk ? await PushNotifications.requestPermissions() : await PushNotifications.checkPermissions();
    if (permission.receive !== 'granted') return undefined;
    return await new Promise<string | undefined>((resolve) => {
      const timeout = window.setTimeout(() => resolve(undefined), 10_000);
      void PushNotifications.addListener('registration', (token) => {
        window.clearTimeout(timeout);
        resolve(token.value);
      });
      void PushNotifications.addListener('registrationError', () => {
        window.clearTimeout(timeout);
        resolve(undefined);
      });
      void PushNotifications.register();
    });
  } catch (error) {
    console.warn(`Push registration failed: ${(error as Error).message}`);
    return undefined;
  }
}

// A tap on a notification, with the data the feed server sent: `kind` is price (with `symbol`)
// or calendar.
export function onPushOpened(listener: (data: Record<string, string>) => void): () => void {
  if (!isNativeApp || !hasPush) return () => undefined;
  const handle = PushNotifications.addListener('pushNotificationActionPerformed', (action) => listener(action.notification.data as Record<string, string>));
  return () => void handle.then((added) => added.remove());
}
