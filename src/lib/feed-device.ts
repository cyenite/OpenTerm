import { authorization, feedRoutes, readDeviceAlerts, testRoute, type DeviceAlerts, type DeviceGrant, type DeviceRegistration } from '../../shared/feed-alerts';

// `stale`: the push service has ended the subscription in the registration. `unsupported`: the server
// keeps no devices.
export type RegisterResult = 'kept' | 'stale' | 'unsupported';

function readGrant(key: string): DeviceGrant | null {
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<DeviceGrant> | null;
    return raw && typeof raw.deviceId === 'string' && typeof raw.secret === 'string' ? { deviceId: raw.deviceId, secret: raw.secret } : null;
  } catch {
    return null;
  }
}

// This phone or browser as the feed server knows it: a grant made on first use, the alerts the
// server checks for it and where it sends them.
export class FeedDevice {
  private grant: DeviceGrant | null;

  constructor(private readonly feedUrl: string, private readonly grantKey: string) {
    this.grant = readGrant(grantKey);
  }

  get isKnown(): boolean {
    return this.grant !== null;
  }

  async register(registration: DeviceRegistration): Promise<RegisterResult> {
    const body = JSON.stringify(registration);
    if (this.grant) {
      const response = await this.request(`${feedRoutes.devices}/${encodeURIComponent(this.grant.deviceId)}`, { method: 'PUT', body });
      if (response.ok) return 'kept';
      if (response.status === 409) return 'stale';
      if (response.status !== 401 && response.status !== 404) throw new Error(`Device update failed (${response.status})`);
      this.grant = null;
    }
    const response = await this.request(feedRoutes.devices, { method: 'POST', body });
    if (response.status === 404) return 'unsupported';
    if (!response.ok) throw new Error(`Device registration failed (${response.status})`);
    this.grant = await response.json() as DeviceGrant;
    localStorage.setItem(this.grantKey, JSON.stringify(this.grant));
    return 'kept';
  }

  async load(): Promise<DeviceAlerts> {
    const response = await this.request(feedRoutes.alerts);
    if (!response.ok) throw new Error(`Alerts could not load (${response.status})`);
    return readDeviceAlerts(await response.json());
  }

  // Answers what the server kept: without markets it does not know, and with what has fired.
  async save(alerts: DeviceAlerts): Promise<DeviceAlerts> {
    const response = await this.request(feedRoutes.alerts, { method: 'PUT', body: JSON.stringify(alerts) });
    if (!response.ok) throw new Error(`Alerts could not be saved (${response.status})`);
    return readDeviceAlerts(await response.json());
  }

  // Null from a server older than browser push.
  pushKey = async (): Promise<string | null> => {
    const response = await this.request(feedRoutes.pushKey);
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`The push key could not load (${response.status})`);
    const { publicKey } = await response.json() as { publicKey?: unknown };
    return typeof publicKey === 'string' ? publicKey : null;
  };

  // False when the subscription has ended, or none was registered.
  async sendTest(): Promise<boolean> {
    if (!this.grant) throw new Error('This device is not registered yet');
    const response = await this.request(testRoute(this.grant.deviceId), { method: 'POST' });
    if (response.status === 409) return false;
    if (response.status === 429) throw new Error('Wait a minute before the next test');
    if (!response.ok) throw new Error(`The server could not send it (${response.status})`);
    return true;
  }

  private request(path: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    if (this.grant) headers.set('Authorization', authorization(this.grant));
    if (init.body) headers.set('Content-Type', 'application/json');
    return fetch(new URL(path, this.feedUrl.endsWith('/') ? this.feedUrl : `${this.feedUrl}/`), { ...init, headers });
  }
}
