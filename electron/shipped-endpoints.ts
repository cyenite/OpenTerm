import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface FeedEndpoint {
  readonly url: string;
  readonly filesUrl?: string;
}

export interface AccountEndpoint {
  readonly url: string;
  readonly projectId: string;
  // The page a password reset email links to; without one the app offers no reset.
  readonly resetUrl?: string;
}

export interface ShippedEndpoints {
  readonly feed?: FeedEndpoint;
  readonly account?: AccountEndpoint;
}

export const EMBEDDED_ENDPOINTS_FILE = 'embedded-endpoints.bin';

// OpenTerm signs in with Tradescribe accounts, so one account covers both products.
const DEFAULT_ACCOUNT_PROJECT = '6abde11700358583c7a8';
// Tradescribe's page finishes a reset sent from either product.
const DEFAULT_RESET_URL = 'https://tradescribe.io/reset-password';

// Masks the addresses so they are not readable strings in the package. The key ships beside them,
// so this only keeps them out of a casual search; it is not secret from anyone who looks.
const mask = Buffer.from('a4f1c3de9b27650e8d13fa42b6c90e57', 'hex');

const xor = (bytes: Buffer) => Buffer.from(bytes.map((byte, index) => byte ^ mask[index % mask.length]));

function checkedUrl(value: string, name: string): string {
  const url = new URL(value);
  const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(isLocal && url.protocol === 'http:')) throw new Error(`${name} must be an https address`);
  return url.href.replace(/\/$/, '');
}

export function feedEndpointOf(url: string, filesUrl?: string): FeedEndpoint {
  return { url: checkedUrl(url, 'The feed address'), ...(filesUrl ? { filesUrl: checkedUrl(filesUrl, 'The feed files address') } : {}) };
}

export function accountEndpointOf(url: string, projectId = DEFAULT_ACCOUNT_PROJECT, resetUrl = projectId === DEFAULT_ACCOUNT_PROJECT ? DEFAULT_RESET_URL : undefined): AccountEndpoint {
  if (!/^[a-z0-9][a-z0-9_-]{0,35}$/i.test(projectId)) throw new Error('The account project id is not valid');
  return { url: checkedUrl(url, 'The account server address'), projectId, ...(resetUrl ? { resetUrl: checkedUrl(resetUrl, 'The password reset page') } : {}) };
}

export function endpointsFromEnv(env: NodeJS.ProcessEnv): ShippedEndpoints {
  return {
    ...(env.OPENTERM_FEED_URL ? { feed: feedEndpointOf(env.OPENTERM_FEED_URL, env.OPENTERM_FEED_FILES_URL || undefined) } : {}),
    ...(env.OPENTERM_ACCOUNT_URL ? { account: accountEndpointOf(env.OPENTERM_ACCOUNT_URL, env.OPENTERM_ACCOUNT_PROJECT || undefined, env.OPENTERM_ACCOUNT_RESET_URL || undefined) } : {}),
  };
}

export const encodeEndpoints = (endpoints: ShippedEndpoints): string => xor(Buffer.from(JSON.stringify(endpoints))).toString('base64');

export function decodeEndpoints(text: string): ShippedEndpoints {
  let value: { feed?: Partial<FeedEndpoint>; account?: Partial<AccountEndpoint> };
  try { value = JSON.parse(xor(Buffer.from(text.trim(), 'base64')).toString('utf8')) as typeof value; }
  catch { throw new Error('The embedded server addresses are damaged'); }
  const { feed, account } = value;
  return {
    ...(typeof feed?.url === 'string' ? { feed: feedEndpointOf(feed.url, typeof feed.filesUrl === 'string' ? feed.filesUrl : undefined) } : {}),
    ...(typeof account?.url === 'string' ? { account: accountEndpointOf(account.url, typeof account.projectId === 'string' ? account.projectId : undefined, typeof account.resetUrl === 'string' ? account.resetUrl : undefined) } : {}),
  };
}

// The servers this copy talks to: each one from the environment when set (development), otherwise
// what the release build embedded. A build made without an address has no feed or no accounts.
export function shippedEndpoints(env: NodeJS.ProcessEnv = process.env, directory = __dirname): ShippedEndpoints {
  let embedded: ShippedEndpoints = {};
  try {
    embedded = decodeEndpoints(readFileSync(join(directory, EMBEDDED_ENDPOINTS_FILE), 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  return { ...embedded, ...endpointsFromEnv(env) };
}
