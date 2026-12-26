const parts: OnDemandPart<unknown>[] = [];

// Parts of the window whose code is loaded after the first charts are drawn, or when first asked
// for. One left unloaded would open a moment late, and in a browser a newer deploy may since have
// removed its file, so all of them are loaded once the window has nothing better to do.
export class OnDemandPart<T> {
  private part: T | null = null;
  private loading: Promise<T> | null = null;

  constructor(private readonly read: () => Promise<T>) {
    parts.push(this);
  }

  get loaded(): T | null { return this.part; }

  // A failed load is not kept, so the next call tries again.
  load(): Promise<T> {
    return this.loading ??= this.read().then((part) => this.part = part, (error: Error) => {
      this.loading = null;
      throw error;
    });
  }
}

const START_DELAY_MS = 2_000;
const IDLE_LIMIT_MS = 5_000;

const whenIdle = () => new Promise<void>((resolve) => {
  if ('requestIdleCallback' in globalThis) requestIdleCallback(() => resolve(), { timeout: IDLE_LIMIT_MS });
  else setTimeout(resolve);
});

// One part at a time, so a click or a tick never waits for more than one of them. A part that fails
// says so when it is opened, which tries it again.
export async function loadPartsWhenIdle(delay = START_DELAY_MS): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, delay));
  for (const part of parts) {
    await whenIdle();
    await part.load().catch(() => undefined);
  }
}
