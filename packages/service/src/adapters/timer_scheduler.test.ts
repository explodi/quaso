// SPDX-License-Identifier: MIT
import { expect, test } from "vitest";
import { TimerScheduler } from "./timer_scheduler.ts";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test("TimerScheduler calls onAlarm at the scheduled time", async () => {
  const calls: number[] = [];
  const scheduler = new TimerScheduler(() => {
    calls.push(Date.now());
    return Promise.resolve();
  });
  try {
    const at = Date.now() + 20;
    scheduler.schedule(at);
    expect(scheduler.pending).toBe(true);
    await wait(60);
    expect(calls.length).toBe(1);
    expect(calls[0] >= at - 2).toBe(true);
    expect(scheduler.pending).toBe(false);
  } finally {
    scheduler.stop();
  }
});

test("TimerScheduler fires at once for a time in the past", async () => {
  let calls = 0;
  const scheduler = new TimerScheduler(() => {
    calls++;
    return Promise.resolve();
  });
  try {
    scheduler.schedule(0);
    await wait(10);
    expect(calls).toBe(1);
  } finally {
    scheduler.stop();
  }
});

test("a new schedule replaces the pending one; cancel and stop clear it", async () => {
  let calls = 0;
  const scheduler = new TimerScheduler(() => {
    calls++;
    return Promise.resolve();
  });
  try {
    scheduler.schedule(Date.now() + 10);
    scheduler.schedule(Date.now() + 30);
    await wait(20);
    expect(calls, "the first wake-up was replaced").toBe(0);
    await wait(40);
    expect(calls).toBe(1);
    scheduler.schedule(Date.now() + 10);
    scheduler.cancel();
    await wait(30);
    expect(calls).toBe(1);
    scheduler.stop();
    scheduler.schedule(Date.now());
    expect(scheduler.pending, "stopped for good").toBe(false);
    await wait(10);
    expect(calls).toBe(1);
  } finally {
    scheduler.stop();
  }
});

test("a timer that fires before its time waits for the clock", async () => {
  let now = 0;
  let calls = 0;
  const scheduler = new TimerScheduler(
    () => {
      calls++;
      return Promise.resolve();
    },
    { now: () => now },
  );
  try {
    scheduler.schedule(5);
    await wait(30);
    expect(calls, "the timer fired, but the clock hasn't reached the time").toBe(0);
    expect(scheduler.pending).toBe(true);
    now = 5;
    await wait(30);
    expect(calls).toBe(1);
  } finally {
    scheduler.stop();
  }
});

test("long delays are split into timers the runtime accepts", async () => {
  let now = 0;
  let calls = 0;
  const scheduler = new TimerScheduler(
    () => {
      calls++;
      return Promise.resolve();
    },
    { now: () => now, maxDelay: 10 },
  );
  try {
    scheduler.schedule(1000);
    await wait(30);
    expect(calls, "the clock hasn't reached the time").toBe(0);
    expect(scheduler.pending).toBe(true);
    now = 1000;
    await wait(30);
    expect(calls).toBe(1);
  } finally {
    scheduler.stop();
  }
});

test("onAlarm errors go to onError", async () => {
  const errors: unknown[] = [];
  const failing = new TimerScheduler(() => Promise.reject(new Error("async")), {
    onError: (error) => errors.push(error),
  });
  const throwing = new TimerScheduler(
    () => {
      throw new Error("sync");
    },
    { onError: (error) => errors.push(error) },
  );
  try {
    failing.schedule(0);
    throwing.schedule(0);
    await wait(20);
    expect(errors.map((error) => (error as Error).message).sort()).toStrictEqual(["async", "sync"]);
  } finally {
    failing.stop();
    throwing.stop();
  }
});

test("a failed alarm is tried again after each retry delay, then after the last one", async () => {
  const errors: string[] = [];
  let calls = 0;
  const scheduler = new TimerScheduler(
    () => {
      calls++;
      return calls < 3 ? Promise.reject(new Error(`gemini 503 #${calls}`)) : Promise.resolve();
    },
    { onError: (error) => errors.push((error as Error).message), retryDelays: [5, 5, 5] },
  );
  let outageCalls = 0;
  const longOutage = new TimerScheduler(
    () => {
      outageCalls++;
      return outageCalls < 5 ? Promise.reject(new Error("down")) : Promise.resolve();
    },
    { onError: () => {}, retryDelays: [5, 5] },
  );
  try {
    scheduler.schedule(0);
    longOutage.schedule(0);
    await wait(100);
    expect(calls, "two failures, then success").toBe(3);
    expect(errors).toStrictEqual(["gemini 503 #1", "gemini 503 #2"]);
    expect(scheduler.pending).toBe(false);
    expect(outageCalls, "four failures outlast the two delays, then success").toBe(5);
    expect(longOutage.pending).toBe(false);
  } finally {
    scheduler.stop();
    longOutage.stop();
  }
});

test("a wake-up scheduled far ahead during a failing alarm doesn't put off its retry", async () => {
  let calls = 0;
  const scheduler: TimerScheduler = new TimerScheduler(
    () => {
      calls++;
      scheduler.schedule(Date.now() + 1000);
      return calls === 1 ? Promise.reject(new Error("failed")) : Promise.resolve();
    },
    { onError: () => {}, retryDelays: [5] },
  );
  try {
    scheduler.schedule(0);
    await wait(40);
    expect(calls, "the first run and its retry").toBe(2);
    expect(scheduler.pending, "the far wake-up is still armed").toBe(true);
  } finally {
    scheduler.stop();
  }
});

test("stop cancels a pending retry", async () => {
  let calls = 0;
  const scheduler = new TimerScheduler(
    () => {
      calls++;
      return Promise.reject(new Error("failed"));
    },
    { onError: () => {}, retryDelays: [20] },
  );
  scheduler.schedule(0);
  await wait(10);
  scheduler.stop();
  await wait(40);
  expect(calls, "no retry after stop").toBe(1);
});
