// SPDX-License-Identifier: MIT
import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { expect, it } from "vitest";
import worker from "../src/worker.ts";
import { env } from "./env.ts";

async function call(path: string, bindings: Env, init: RequestInit = {}) {
  const ctx = createExecutionContext();
  const response = await worker.fetch(
    new Request(`https://quaso.test${path}`, init) as Request<unknown, IncomingRequestCfProperties>,
    bindings,
    ctx,
  );
  const body = (await response.json()) as Record<string, unknown>;
  await waitOnExecutionContext(ctx);
  return { status: response.status, headers: response.headers, body };
}
function fixture() {
  const id = env.QUASO_CONTAINER.newUniqueId();
  const container = env.QUASO_CONTAINER.get(id);
  const bindings = {
    ...env,
    QUASO_PAUSED: "true",
    QUASO_CONTAINER: { idFromName: () => id, get: () => container },
  } as unknown as Env;
  return { container, bindings };
}

it("maintenance bypasses warm API responses and published file reads without waking", async () => {
  const f = fixture();
  const normal = { ...f.bindings, QUASO_PAUSED: "" } as unknown as Env;
  const path = `/api/v1/project?test=${crypto.randomUUID()}`;
  expect((await call(path, normal)).status).toBe(200);
  expect((await call(path, normal)).headers.get("X-Quaso-Cache")).toBe("hit");
  const served = await f.container.served();
  const paused = await call(path, f.bindings);
  expect(paused.status).toBe(503);
  expect(paused.headers.get("Cache-Control")).toBe("private, no-store");
  expect(paused.headers.get("Retry-After")).toBe("60");
  expect((await call("/files/de/main.json", f.bindings)).status).toBe(503);
  expect(await f.container.served()).toBe(served);
});

it("a new Worker version cannot reuse API responses from the previous database timeline", async () => {
  const f = fixture();
  const first = {
    ...f.bindings,
    QUASO_PAUSED: "",
    CF_VERSION_METADATA: { id: "before-restore", tag: "", timestamp: "" },
  } as unknown as Env;
  const next = {
    ...first,
    CF_VERSION_METADATA: { id: "after-restore", tag: "", timestamp: "" },
  } as Env;
  const path = `/api/v1/project?test=${crypto.randomUUID()}`;
  const before = await call(path, first);
  expect((await call(path, first)).headers.get("X-Quaso-Cache")).toBe("hit");
  const after = await call(path, next);
  expect(after.headers.get("X-Quaso-Cache")).toBe("miss");
  expect(after.body.n).not.toBe(before.body.n);
  expect((await call(path, next)).body.n).toBe(after.body.n);
});

it("sends plain HTTP to HTTPS", async () => {
  const ctx = createExecutionContext();
  const request = new Request("http://quaso.test/setup?a=1") as Request<
    unknown,
    IncomingRequestCfProperties
  >;
  const response = await worker.fetch(request, fixture().bindings, ctx);
  expect(response.status).toBe(308);
  expect(response.headers.get("Location")).toBe("https://quaso.test/setup?a=1");
});
