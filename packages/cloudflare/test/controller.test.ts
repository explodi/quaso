// SPDX-License-Identifier: MIT
import { afterEach, describe, expect, it, vi } from "vitest";
import { runInDurableObject } from "cloudflare:test";
import { Container } from "@cloudflare/containers";
import { QuasoContainer, START_LIMITS, TYPICAL_START_MS } from "../src/container.ts";
import { env, freshObject } from "./env.ts";
const ADDRESS = "https://quaso.mygame.workers.dev/wake";
const NOW = Date.UTC(2026, 9, 3, 12);
function controller(health: unknown, status = 200) {
  const calls = {
    renewed: 0,
    stopped: 0,
    fetched: 0,
    deleted: [] as string[],
    scheduled: [] as { at: number; name: string }[],
  };
  const instance = Object.assign(Object.create(QuasoContainer.prototype), {
    ctx: { storage: { get: async () => undefined } },
    env: {},
    async containerFetch() {
      calls.fetched++;
      return Response.json(health, { status });
    },
    deleteSchedules(name: string) {
      calls.deleted.push(name);
    },
    async schedule(at: Date, name: string) {
      calls.scheduled.push({ at: at.getTime(), name });
    },
    renewActivityTimeout() {
      calls.renewed++;
    },
    async stop() {
      calls.stopped++;
    },
  }) as QuasoContainer;
  return { instance, calls };
}
describe("controller sleep and wake-up hooks", () => {
  afterEach(() => vi.restoreAllMocks());
  it("registers only the private D1 and R2 storage handlers", async () => {
    const handlers = QuasoContainer.outboundByHost!;
    expect(Object.keys(handlers).sort()).toEqual(["d1.quaso.internal", "r2.quaso.internal"]);
    const context = { containerId: "test", className: "QuasoContainer" };
    const rows = await handlers["d1.quaso.internal"](
      new Request("http://d1.quaso.internal/batch", {
        method: "POST",
        body: JSON.stringify({ statements: [{ sql: "SELECT 42 AS n", params: [] }] }),
      }),
      env as unknown as Env,
      context,
    );
    expect(await rows.json()).toEqual([[{ n: 42 }]]);
    const key = `controller-test/${crypto.randomUUID()}`;
    try {
      const written = await handlers["r2.quaso.internal"](
        new Request(`http://r2.quaso.internal/object?key=${key}`, {
          method: "PUT",
          body: "private storage",
        }),
        env as unknown as Env,
        context,
      );
      expect(written.status).toBe(200);
      const read = await handlers["r2.quaso.internal"](
        new Request(`http://r2.quaso.internal/object?key=${key}`),
        env as unknown as Env,
        context,
      );
      expect(await read.text()).toBe("private storage");
    } finally {
      await env.BACKUPS.delete(key);
    }
  });
  it("a paused deployment stops the server, says when it has exited and starts nothing", async () => {
    const { instance, calls } = controller({ ok: true, busy: true, nextWakeUp: NOW });
    const runtime = { running: true };
    Object.assign(instance, { ctx: { container: runtime }, env: { QUASO_PAUSED: "true" } });
    expect(await instance.startupStatus(ADDRESS)).toEqual({ state: "paused", stopped: false });
    runtime.running = false;
    expect(await instance.startupStatus(ADDRESS)).toEqual({ state: "paused", stopped: true });
    await instance.wake();
    await instance.onActivityExpired();
    expect(calls.stopped).toBe(3);
    expect(calls.fetched).toBe(0);
    expect(calls.scheduled).toEqual([]);
  });
  it("refuses a credential refresh from an older deployment or during a pause", async () => {
    const { instance } = controller({});
    const request = new Request("http://d1.quaso.internal/batch", { method: "POST" });
    expect((await instance.refreshCredentials(request, "outdated")).status).toBe(503);
    Object.assign(instance, { env: { QUASO_PAUSED: "true" } });
    expect((await instance.refreshCredentials(request, "")).status).toBe(503);
  });
  it("keeps busy work awake and replaces its scheduled wake-up", async () => {
    vi.spyOn(Date, "now").mockReturnValue(NOW);
    const { instance, calls } = controller({ ok: true, busy: true, nextWakeUp: NOW + 5000 });
    await instance.onActivityExpired();
    expect(calls.renewed).toBe(1);
    expect(calls.stopped).toBe(0);
    expect(calls.deleted).toEqual(["wake"]);
    expect(calls.scheduled).toEqual([{ at: NOW + 5000, name: "wake" }]);
  });
  it("saves a near future deadline before stopping an idle container", async () => {
    vi.spyOn(Date, "now").mockReturnValue(NOW);
    const { instance, calls } = controller({ ok: true, busy: false, nextWakeUp: NOW + 2000 });
    await instance.onActivityExpired();
    expect(calls.stopped).toBe(1);
    expect(calls.scheduled).toEqual([{ at: NOW + 2000, name: "wake" }]);
  });
  it("clears an obsolete wake-up when no background work remains", async () => {
    const { instance, calls } = controller({ ok: true, busy: false, nextWakeUp: null });
    await instance.onActivityExpired();
    expect(calls.stopped).toBe(1);
    expect(calls.deleted).toEqual(["wake"]);
    expect(calls.scheduled).toEqual([]);
  });
  it("lets immediately due work run without repeatedly stopping and starting", async () => {
    vi.spyOn(Date, "now").mockReturnValue(NOW);
    const { instance, calls } = controller({ ok: true, busy: false, nextWakeUp: NOW });
    await instance.onActivityExpired();
    expect(calls.stopped).toBe(0);
    expect(calls.renewed).toBe(1);
    expect(calls.scheduled).toEqual([{ at: NOW + 60_000, name: "wake" }]);
  });
  it("preserves unknown busy work when health fails", async () => {
    vi.spyOn(Date, "now").mockReturnValue(NOW);
    const { instance, calls } = controller({ ok: false }, 503);
    await instance.onActivityExpired();
    expect(calls.stopped).toBe(0);
    expect(calls.renewed).toBe(1);
    expect(calls.scheduled).toEqual([{ at: NOW + 60_000, name: "wake" }]);
  });
  it("starts on a scheduled wake and tracks the server's next deadline", async () => {
    vi.spyOn(Date, "now").mockReturnValue(NOW);
    const { instance, calls } = controller({ ok: true, busy: false, nextWakeUp: NOW + 86_400_000 });
    await instance.wake();
    expect(calls.fetched).toBe(1);
    expect(calls.scheduled).toEqual([{ at: NOW + 86_400_000, name: "wake" }]);
  });
  it("retries a failed start without relying on incoming requests", async () => {
    vi.spyOn(Date, "now").mockReturnValue(NOW);
    const { instance, calls } = controller({ ok: true, busy: "unknown", nextWakeUp: null });
    await instance.wake();
    expect(calls.scheduled).toEqual([{ at: NOW + 60_000, name: "wake" }]);
  });
});

/** A controller of deploy "deploy-2" whose starts wait until the test finishes them. */
function stoppedController(storage: DurableObjectStorage, running = false) {
  const starts: { options: unknown; finish: () => void }[] = [];
  const runtime = { running, monitor: async () => {} };
  let stops = 0;
  const instance = Object.assign(Object.create(QuasoContainer.prototype), {
    ctx: { storage, container: runtime },
    env: { CF_VERSION_METADATA: { id: "deploy-2" } },
    requests: new Set(),
    startup: null,
    retirement: null,
    async stop() {
      stops++;
      runtime.running = false;
    },
    async getState() {
      return { status: runtime.running ? "healthy" : "stopped", lastChange: 0 };
    },
    startAndWaitForPorts(options: unknown) {
      return new Promise<void>((resolve) => {
        starts.push({
          options,
          finish: () => {
            runtime.running = true;
            resolve();
          },
        });
      });
    },
  }) as QuasoContainer;
  return { instance, starts, stops: () => stops };
}

describe("controller start-up", () => {
  afterEach(() => vi.restoreAllMocks());
  it("lets a slow request check progress without waking a sleeping server", async () => {
    await runInDurableObject(freshObject(), async (_object, ctx) => {
      const { instance, starts } = stoppedController(ctx.storage);
      expect(await instance.startupStatus(ADDRESS, false)).toEqual({ state: "ready" });
      expect(await ctx.storage.get("publicUrl")).toBeUndefined();
      expect(starts).toHaveLength(0);

      await instance.startupStatus(ADDRESS);
      expect(await instance.startupStatus(ADDRESS, false)).toMatchObject({ state: "starting" });
      await vi.waitFor(() => expect(starts).toHaveLength(1));
      starts[0].finish();
    });
  });
  it("starts a sleeping server once for every caller, with room for a slow start", async () => {
    await runInDurableObject(freshObject(), async (_object, ctx) => {
      const { instance, starts } = stoppedController(ctx.storage);
      vi.spyOn(Date, "now").mockReturnValue(NOW);
      expect(await instance.startupStatus(ADDRESS)).toEqual({
        state: "starting",
        elapsedMs: 0,
        expectedMs: TYPICAL_START_MS,
      });
      vi.spyOn(Date, "now").mockReturnValue(NOW + 20_000);
      expect(await instance.startupStatus(ADDRESS)).toEqual({
        state: "starting",
        elapsedMs: 20_000,
        expectedMs: TYPICAL_START_MS,
      });
      await vi.waitFor(() => expect(starts.length).toBe(1));
      expect(starts[0].options).toEqual({ ports: 8000, cancellationOptions: START_LIMITS });
    });
  });
  it("remembers how long a start took, for the next progress bar", async () => {
    await runInDurableObject(freshObject(), async (_object, ctx) => {
      const { instance, starts } = stoppedController(ctx.storage);
      vi.spyOn(Date, "now").mockReturnValue(NOW);
      await instance.startupStatus(ADDRESS);
      await vi.waitFor(() => expect(starts.length).toBe(1));
      vi.spyOn(Date, "now").mockReturnValue(NOW + 42_000);
      starts[0].finish();
      await vi.waitFor(async () => expect(await ctx.storage.get("lastStartMs")).toBe(42_000));
      expect(await instance.startupStatus(ADDRESS)).toEqual({ state: "ready" });
    });
  });
  it("makes a request wait for the start in progress, not a start of its own", async () => {
    await runInDurableObject(freshObject(), async (_object, ctx) => {
      const { instance, starts } = stoppedController(ctx.storage);
      await instance.startupStatus(ADDRESS);
      const proxied = vi
        .spyOn(Container.prototype, "containerFetch")
        .mockResolvedValue(new Response("from the server"));
      const response = instance.containerFetch(new Request("http://container/api/v1/project"));
      await vi.waitFor(() => expect(starts.length).toBe(1));
      expect(proxied).not.toHaveBeenCalled();
      starts[0].finish();
      expect(await (await response).text()).toBe("from the server");
      expect(starts.length).toBe(1);
    });
  });
  it("gives the server the address of the request, and keeps it for scheduled starts", async () => {
    await runInDurableObject(freshObject(), async (_object, ctx) => {
      const first = stoppedController(ctx.storage);
      await first.instance.startupStatus(ADDRESS);
      await vi.waitFor(() => expect(first.starts.length).toBe(1));
      expect(first.instance.envVars?.PUBLIC_URL).toBe("https://quaso.mygame.workers.dev");
      const scheduled = stoppedController(ctx.storage);
      void scheduled.instance.wake();
      await vi.waitFor(() => expect(scheduled.starts.length).toBe(1));
      expect(scheduled.instance.envVars?.PUBLIC_URL).toBe("https://quaso.mygame.workers.dev");
    });
  });
});

describe("controller after a deploy", () => {
  afterEach(() => vi.restoreAllMocks());
  it("restarts an idle server an earlier deploy started, and records this deploy", async () => {
    await runInDurableObject(freshObject(), async (_object, ctx) => {
      await ctx.storage.put("serverDeploy", "deploy-1");
      const { instance, starts, stops } = stoppedController(ctx.storage, true);
      vi.spyOn(Container.prototype, "containerFetch")
        .mockResolvedValueOnce(Response.json({ ok: true, busy: false, nextWakeUp: null }))
        .mockResolvedValueOnce(new Response("from the new server"));
      const response = instance.containerFetch(new Request("http://container/api/v1/project"));
      await vi.waitFor(() => expect(starts.length).toBe(1));
      starts[0].finish();
      expect(await (await response).text()).toBe("from the new server");
      expect(stops()).toBe(1);
      expect(await ctx.storage.get("serverDeploy")).toBe("deploy-2");
    });
  });
  it("keeps a busy server of an earlier deploy until a later request", async () => {
    await runInDurableObject(freshObject(), async (_object, ctx) => {
      await ctx.storage.put("serverDeploy", "deploy-1");
      const { instance, starts, stops } = stoppedController(ctx.storage, true);
      vi.spyOn(Container.prototype, "containerFetch")
        .mockResolvedValueOnce(Response.json({ ok: true, busy: true, nextWakeUp: null }))
        .mockResolvedValueOnce(new Response("from the old server"));
      const response = await instance.containerFetch(
        new Request("http://container/api/v1/project"),
      );
      expect(await response.text()).toBe("from the old server");
      expect(stops()).toBe(0);
      expect(starts.length).toBe(0);
    });
  });
  it("leaves the server this deploy started alone", async () => {
    await runInDurableObject(freshObject(), async (_object, ctx) => {
      await ctx.storage.put("serverDeploy", "deploy-2");
      const { instance, stops } = stoppedController(ctx.storage, true);
      const proxied = vi
        .spyOn(Container.prototype, "containerFetch")
        .mockResolvedValue(new Response("from the server"));
      const response = await instance.containerFetch(
        new Request("http://container/api/v1/project"),
      );
      expect(await response.text()).toBe("from the server");
      expect(proxied).toHaveBeenCalledTimes(1);
      expect(stops()).toBe(0);
    });
  });
});
