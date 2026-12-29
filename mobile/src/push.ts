import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { readPushTarget, type DevicePlatform, type PushTarget } from '../../shared/feed-alerts';
import type { PushAnswer } from '../../src/lib/push-status';
import { onWebPushOpened, renewWebPush, requestWebPush, stopWebPush, type PushRequest } from '../../src/lib/web-push';
import { hasPush } from './config';
import { isNativeApp } from './native';

export const devicePlatform = (): DevicePlatform => {
  const platform = Capacitor.getPlatform();
  return platform === 'android' || platform === 'ios' ? platform : 'web';
};

async function requestNativePush(canAsk: boolean, { onAllowed }: PushRequest): Promise<PushAnswer> {
  if (!hasPush) return { status: 'page' };
  try {
    const { receive } = canAsk ? await PushNotifications.requestPermissions() : await PushNotifications.checkPermissions();
    if (receive !== 'granted') return { status: receive === 'denied' ? 'blocked' : 'off' };
    onAllowed();
    const token = await new Promise<string | undefined>((resolve) => {
      const timeout = window.setTimeout(() => resolve(undefined), 10_000);
      void PushNotifications.addListener('registration', ({ value }) => {
        window.clearTimeout(timeout);
        resolve(value);
      });
      void PushNotifications.addListener('registrationError', () => {
        window.clearTimeout(timeout);
        resolve(undefined);
      });
      void PushNotifications.register();
    });
    return token ? { status: 'on', token } : { status: 'failed' };
  } catch (error) {
    console.warn(`Push registration failed: ${(error as Error).message}`);
    return { status: 'failed' };
  }
}

// This device's push token, asking for permission first when `canAsk`; otherwise only when it was
// already given. Without a token alerts show only in the app.
export const requestPush = (canAsk: boolean, request: PushRequest): Promise<PushAnswer> =>
  isNativeApp ? requestNativePush(canAsk, request) : requestWebPush(canAsk, request);

// The apps' own services hand out a new token when theirs has ended.
export const renewPush = (request: PushRequest): Promise<PushAnswer> => isNativeApp ? requestNativePush(false, request) : renewWebPush(request);

// The apps keep their token: the feed server is told to forget it.
export const stopPush = async (): Promise<void> => {
  if (!isNativeApp) await stopWebPush();
};

// A tap on a notification.
export function onPushOpened(listener: (target: PushTarget) => void): () => void {
  if (!isNativeApp) return onWebPushOpened(listener);
  if (!hasPush) return () => undefined;
  const handle = PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
    const target = readPushTarget(action.notification.data);
    if (target) listener(target);
  });
  return () => void handle.then((added) => added.remove());
}
