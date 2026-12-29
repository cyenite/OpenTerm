// Undefined when the browser refuses the worker: the app then needs a connection, and has no push.
export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | undefined> {
  if (document.readyState !== 'complete') await new Promise((resolve) => window.addEventListener('load', resolve, { once: true }));
  try {
    return await navigator.serviceWorker.register('sw.js');
  } catch (error) {
    console.warn(`Offline support is off: ${(error as Error).message}`);
    return undefined;
  }
}

export const canUseServiceWorker = !import.meta.env.DEV && 'serviceWorker' in navigator;
