// The browser build's node:http. Only the desktop's Google sign-in opens a local server; the web
// signs in with Google by redirecting the page instead.
export function createServer(): never {
  throw new Error('A local server is only in the OpenTerm desktop app.');
}

export type Server = never;
