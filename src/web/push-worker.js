// Push in the service workers of both web layouts: the builds put this at the end of each sw.js.
// The feed server sends { title, body, data }; data has the kind, and the symbol of a price alert.
const REPEAT_MS = 60_000;

// Browsers take push away from a site that receives one and shows nothing, so something always is.
function readPush(event) {
  try {
    const { title, body, data } = event.data.json();
    if (typeof title === 'string') return { title, body, data: data ?? {} };
  } catch { /* an empty or unreadable push */ }
  return { title: 'OpenTerm Charts', body: 'An alert was reached.', data: {} };
}

self.addEventListener('push', (event) => {
  const { title, body, data } = readPush(event);
  const tag = data.alertId ?? `${data.kind}:${title}`;
  event.waitUntil(self.registration.getNotifications({ tag }).then((shown) => self.registration.showNotification(title, {
    tag,
    body,
    data,
    icon: 'icons/icon-192.png',
    // An open page may have shown this alert already; replacing that must not sound again. One that
    // fires again later must.
    renotify: !shown.some((notice) => Date.now() - notice.timestamp < REPEAT_MS),
    requireInteraction: data.kind === 'price',
  })));
});

// The worker of the full site also sees the windows of the phone layout, which is under it.
function isOwnWindow(client) {
  const { scope } = self.registration;
  return client.url.startsWith(scope) && !client.url.startsWith(`${scope}m/`);
}

self.addEventListener('notificationclick', (event) => {
  const { data } = event.notification;
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
    const open = clients.find(isOwnWindow);
    if (!open) return self.clients.openWindow(`${self.registration.scope}#push=${encodeURIComponent(JSON.stringify(data ?? {}))}`);
    open.postMessage({ type: 'push-opened', data });
    return open.focus();
  }));
});
