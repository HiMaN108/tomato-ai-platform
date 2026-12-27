export type BreakerState = 'closed' | 'open' | 'half_open' | 'cooling_down';

const WINDOW_MS = 30_000;
const MIN_CALLS = 5;
const FAILURE_RATE = 0.5;
const OPEN_MS = 15_000;

/**
 * Stops calling a model that keeps failing, so requests do not wait for it.
 *
 *   closed ──(half of 5+ recent calls failed)──► open ──(15 s)──► half_open
 *   half_open lets one call through: success closes the breaker, failure opens it again.
 */
export class CircuitBreaker {
  private recent: { at: number; ok: boolean }[] = [];
  private openUntil: number | null = null;
  private coolUntil = 0;
  private probing = false;

  get state(): BreakerState {
    const now = Date.now();
    if (this.openUntil !== null) return now < this.openUntil ? 'open' : 'half_open';
    return now < this.coolUntil ? 'cooling_down' : 'closed';
  }

  /** How long until this model may be tried again. */
  get waitMs(): number {
    return Math.max(0, this.coolUntil - Date.now(), (this.openUntil ?? 0) - Date.now());
  }

  /** Asks to make a call. After true, always follow with success(), failure(), coolDown() or release(). */
  tryAcquire(): boolean {
    const { state } = this;
    if (state === 'closed') return true;
    if (state !== 'half_open' || this.probing) return false;
    this.probing = true;
    return true;
  }

  success(): void {
    // A slow call that started before the breaker opened must not close it early.
    if (this.state === 'open') return;
    if (this.openUntil !== null) this.recent = [];
    this.openUntil = null;
    this.probing = false;
    this.record(true);
  }

  failure(): void {
    if (this.state === 'open') return;
    if (this.openUntil !== null) {
      this.open();
      return;
    }
    this.record(false);
    const failures = this.recent.filter(({ ok }) => !ok).length;
    if (this.recent.length >= MIN_CALLS && failures / this.recent.length >= FAILURE_RATE) this.open();
  }

  /** For 429: the provider works but wants fewer calls. That is not a failure. */
  coolDown(ms: number): void {
    this.coolUntil = Date.now() + ms;
    this.release();
  }

  /** The call said nothing about the provider's health, for example because the client left. */
  release(): void {
    this.probing = false;
  }

  private open(): void {
    this.openUntil = Date.now() + OPEN_MS;
    this.probing = false;
  }

  private record(ok: boolean): void {
    const now = Date.now();
    this.recent = [...this.recent.filter(({ at }) => now - at < WINDOW_MS), { at: now, ok }];
  }
}
