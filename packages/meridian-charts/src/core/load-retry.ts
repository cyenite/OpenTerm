const FIRST_MS = 2_000;
const LONGEST_MS = 60_000;

// One pending retry of a chart's history, each wait twice the last until a load succeeds.
export class LoadRetry {
  private wait = FIRST_MS;
  private timer?: ReturnType<typeof setTimeout>;

  schedule(run: () => void): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(run, this.wait);
    this.wait = Math.min(LONGEST_MS, this.wait * 2);
  }

  cancel(): void {
    clearTimeout(this.timer);
  }

  reset(): void {
    this.cancel();
    this.wait = FIRST_MS;
  }
}
