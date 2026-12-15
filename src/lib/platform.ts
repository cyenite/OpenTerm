// The browser build has no main process: no broker accounts, agent, sync or updates.
export const isWeb = typeof window !== 'undefined' && window.terminal?.platform === 'web';
