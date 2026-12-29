// Whether alerts reach this device as notifications, and what its owner can do about it. `isOn` is
// what the switch shows: with permission but no push, alerts still show while the page is open.
export const pushStatuses = [
  { key: 'on', isOn: true, hint: 'Alerts reach you here, also when this page is closed.' },
  { key: 'starting', isOn: true, hint: 'Connecting to the notification service. The first time can take a minute, so keep this page open.' },
  { key: 'page', isOn: true, hint: 'Alerts show only while this page is open: push is not available here.' },
  { key: 'failed', isOn: true, hint: 'Push could not be set up, so alerts show only while this page is open. Check your connection, then turn this off and on.' },
  { key: 'off', isOn: false, hint: 'Turn on to get alerts when this page is closed.' },
  { key: 'blocked', isOn: false, hint: 'Notifications are blocked for this site. Allow them in your browser\'s site settings, then turn this on.' },
  { key: 'install', isOn: false, hint: 'On an iPhone or iPad, add OpenTerm to your Home Screen from the Share menu, then open it there and turn this on.' },
  { key: 'unsupported', isOn: false, hint: 'This browser has no notifications. Alerts show while this page is open.' },
] as const;

export type PushStatus = (typeof pushStatuses)[number]['key'];

export const pushStatusOf = (status: PushStatus) => pushStatuses.find(({ key }) => key === status)!;

// The token is what the feed server sends to; only `on` has one.
export interface PushAnswer {
  readonly token?: string;
  readonly status: PushStatus;
}
