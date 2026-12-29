import { log } from './session';
import { Store } from './store';

// How this computer reports an alert that fired, besides the notice in the app and the journal.
export interface AlertOptions {
  readonly isSoundOn: boolean;
  readonly isEmailOn: boolean;
  readonly isNotificationOn: boolean;
}

const key = 'openterm.alert-options.v1';

export function restoreAlertOptions(value: unknown): AlertOptions {
  const raw = (value && typeof value === 'object' ? value : {}) as Partial<AlertOptions>;
  return { isSoundOn: raw.isSoundOn !== false, isEmailOn: raw.isEmailOn === true, isNotificationOn: raw.isNotificationOn !== false };
}

function load(): AlertOptions {
  try { return restoreAlertOptions(JSON.parse(localStorage.getItem(key) ?? 'null')); }
  catch { return restoreAlertOptions(null); }
}

export const alertOptions = new Store<AlertOptions>(load());

alertOptions.subscribe(() => {
  try { localStorage.setItem(key, JSON.stringify(alertOptions.get())); }
  catch { log('Alert settings could not be saved.', 'Alerts'); }
});
