// SPDX-License-Identifier: MIT
/**
 * The `Scheduler` port on timers (local storage). The service stores the next
 * wake-up in the database itself (`wakeups.ts`), so after a restart `service.start()`
 * re-arms it. A failed wake-up is tried again, as Durable Objects retry their alarms.
 */
import type { Scheduler } from "../ports.ts";

/** The longest delay `setTimeout` accepts, in milliseconds (about 24.8 days). */
const MAX_TIMEOUT = 2 ** 31 - 1;

/**
 * The waits before each retry of a failed alarm: from 2 seconds, doubling, then every five
 * minutes. The last one repeats: the work is due until an alarm succeeds.
 */
export const RETRY_DELAYS = [2_000, 4_000, 8_000, 16_000, 32_000, 64_000, 300_000];

/**
 * Calls `onAlarm` at the scheduled time, never before it. Only one wake-up is pending at a
 * time; a new `schedule()` replaces it. Delays longer than `setTimeout` allows are split.
 * `onAlarm` errors are passed to `onError`, and the alarm is tried again after each of
 * `retryDelays`, then after the last of them, until an alarm succeeds. The retry has a timer
 * of its own: a wake-up scheduled meanwhile, however far away, doesn't put it off.
 * `stop()` cancels both for good (graceful shutdown).
 */
export class TimerScheduler implements Scheduler {
  #timer: ReturnType<typeof setTimeout> | undefined;
  #retry: ReturnType<typeof setTimeout> | undefined;
  /** The alarms that failed in a row. */
  #failures = 0;
  #stopped = false;

  readonly onAlarm: () => Promise<void>;
  readonly options: {
    now?: () => number;
    onError?: (error: unknown) => void;
    /** The longest single timer, in milliseconds; tests lower it. */
    maxDelay?: number;
    /** The waits before each retry of a failed alarm. Default: `RETRY_DELAYS`. */
    retryDelays?: readonly number[];
  };
  constructor(
    onAlarm: () => Promise<void>,
    options: {
      now?: () => number;
      onError?: (error: unknown) => void;
      /** The longest single timer, in milliseconds; tests lower it. */
      maxDelay?: number;
      /** The waits before each retry of a failed alarm. Default: `RETRY_DELAYS`. */
      retryDelays?: readonly number[];
    } = {},
  ) {
    this.onAlarm = onAlarm;
    this.options = options;
  }

  schedule(at: number): void {
    this.cancel();
    if (this.#stopped) return;
    this.#arm(at);
  }

  cancel(): void {
    if (this.#timer !== undefined) clearTimeout(this.#timer);
    this.#timer = undefined;
  }

  stop(): void {
    this.#stopped = true;
    this.cancel();
    this.#forgetRetry();
  }

  #forgetRetry(): void {
    if (this.#retry !== undefined) clearTimeout(this.#retry);
    this.#retry = undefined;
  }

  /** Whether a wake-up is pending. */
  get pending(): boolean {
    return this.#timer !== undefined;
  }

  /** Sets a timer for `at`, or for the longest delay allowed on the way there. */
  #arm(at: number): void {
    const now = this.options.now ?? Date.now;
    const limit = Math.min(this.options.maxDelay ?? MAX_TIMEOUT, MAX_TIMEOUT);
    const delay = Math.max(0, at - now());
    this.#timer = setTimeout(
      () => {
        this.#timer = undefined;
        if (this.#stopped) return;
        // A long delay comes in parts, and a timer can fire a little early: an alarm before
        // its time finds nothing due, and nothing would call it again.
        if (now() < at) return this.#arm(at);
        this.#fire();
      },
      Math.min(delay, limit),
    );
  }

  /** Runs `onAlarm`, and arms a retry if it fails. */
  #fire(): void {
    const onError = this.options.onError ?? ((error) => console.error("Alarm failed:", error));
    let run: Promise<void>;
    try {
      run = this.onAlarm();
    } catch (error) {
      run = Promise.reject(error);
    }
    run.then(
      () => {
        // An alarm runs all the work that is due, the failed run's too.
        this.#failures = 0;
        this.#forgetRetry();
      },
      (error) => {
        onError(error);
        const delays = this.options.retryDelays ?? RETRY_DELAYS;
        const wait = delays[Math.min(this.#failures, delays.length - 1)];
        const retryArmed = this.#retry !== undefined;
        if (wait === undefined || this.#stopped || retryArmed) return;
        this.#failures++;
        this.#retry = setTimeout(() => {
          this.#retry = undefined;
          if (!this.#stopped) this.#fire();
        }, wait);
      },
    );
  }
}
