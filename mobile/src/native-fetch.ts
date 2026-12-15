import { CapacitorHttp } from '@capacitor/core';

const TIMEOUT_MS = 30_000;

const nullBodyStatuses = new Set([101, 204, 205, 304]);

function bodyOf(body: RequestInit['body']): unknown {
  if (typeof body !== 'string') return undefined;
  try {
    return JSON.parse(body) as unknown;
  } catch {
    return body;
  }
}

// fetch through the app's own HTTP rather than the web view's. Appwrite refuses a request from the
// iOS web view's capacitor:// origin, and a native request carries no origin at all. JSON bodies
// go as objects, which is how CapacitorHttp sends them as JSON on both systems.
export async function nativeFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const reply = await CapacitorHttp.request({
    url,
    method: init.method ?? 'GET',
    headers: Object.fromEntries(new Headers(init.headers).entries()),
    data: bodyOf(init.body),
    responseType: 'text',
    disableRedirects: init.redirect === 'error' || init.redirect === 'manual',
    connectTimeout: TIMEOUT_MS,
    readTimeout: TIMEOUT_MS,
  });
  const text = typeof reply.data === 'string' ? reply.data : JSON.stringify(reply.data ?? null);
  return new Response(nullBodyStatuses.has(reply.status) ? null : text, { status: reply.status, headers: reply.headers });
}
