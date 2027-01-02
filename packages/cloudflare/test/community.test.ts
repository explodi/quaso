// SPDX-License-Identifier: MIT
/** Browser requests against the deployed router, with a real D1 database and a sleeping server. */
import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { beforeEach, expect, it } from "vitest";
import { createD1Sql } from "@quaso/service";
import { SessionCookies } from "../../server/src/sessions.ts";
import { ensureInstanceSecrets } from "../../service/src/instance_secrets.ts";
import { createSessionAsync } from "../../service/src/sessions.ts";
import { resetUploadSql } from "../../service/src/testing/upload_cases.ts";
import { seedStringReads } from "../../service/src/testing/strings_cases.ts";
import { handleD1 } from "../src/d1_handler.ts";
import worker from "../src/worker.ts";
import { env } from "./env.ts";

const sql = createD1Sql({ fetch: (input, init) => handleD1(new Request(input, init), env.DB) });
const container = env.QUASO_CONTAINER.get(env.QUASO_CONTAINER.idFromName("main"));
const bindings = {
  ...env,
  CORS_ORIGINS: "https://game.example",
  GITHUB_CLIENT_ID: "test",
  GITHUB_CLIENT_SECRET: "test-secret",
} as unknown as Env;

async function call(path: string, init: RequestInit = {}, deployment = bindings) {
  const ctx = createExecutionContext();
  const response = await worker.fetch(
    new Request(`https://quaso.test/api/v1${path}`, init) as Request<
      unknown,
      IncomingRequestCfProperties
    >,
    deployment,
    ctx,
  );
  const text = await response.text();
  await waitOnExecutionContext(ctx);
  return {
    status: response.status,
    headers: response.headers,
    body: text ? JSON.parse(text) : null,
  };
}

beforeEach(async () => {
  await resetUploadSql(sql);
  await seedStringReads(sql);
  await ensureInstanceSecrets(sql);
  await sql.migrate([
    { sql: "UPDATE users SET role = 'administrator' WHERE id = 1" },
    {
      sql: "INSERT INTO secrets (name, value, updated_at) VALUES ('gemini_api_key', 'test-key', 1)",
    },
  ]);
});

it("serves the home page's data on cache misses and hits without starting the container", async () => {
  const before = await container.served();
  const session = await call("/auth/session");
  expect(session.body).toMatchObject({
    user: null,
    setupRequired: false,
    providers: { github: true, discord: false, email: false },
  });
  const project = await call("/project");
  expect(project.body).toMatchObject({
    details: { strings: 4 },
    llmAvailable: true,
    topProofreaders: [],
  });
  expect(project.headers.get("X-Quaso-Cache")).toBe("miss");
  expect((await call("/project")).headers.get("X-Quaso-Cache")).toBe("hit");
  expect((await call("/language-requests")).body.requests).toEqual([]);
  expect(await container.served()).toBe(before);
});

it("uses the same session and revocation checks as the server and never caches private data", async () => {
  const before = await container.served();
  const { key } = await ensureInstanceSecrets(sql);
  const lastLogin = Date.now() - 7_200_000;
  const session = await createSessionAsync(sql, 1, lastLogin);
  const cookies = new SessionCookies({
    secretKey: key,
    now: () => lastLogin,
    secure: true,
    service: { resolveSession: async () => null },
  });
  const headers = { Cookie: (await cookies.issue(session.sessionId, 1)).split(";")[0] };
  await call("/auth/session");
  const signedIn = await call("/auth/session", { headers });
  expect(signedIn.body.user).toMatchObject({ displayName: "Ada", role: "administrator" });
  expect(signedIn.headers.get("Cache-Control")).toBe("private, no-store");
  expect(signedIn.headers.get("X-Quaso-Cache")).toBe("bypass");
  expect(signedIn.headers.get("Set-Cookie")).toContain("quaso_session=");
  const [rows] = await sql.read([{ sql: "SELECT last_seen_at FROM sessions" }]);
  expect(rows[0].last_seen_at).toBeGreaterThan(lastLogin);
  expect((await call("/jobs?active=true", { headers })).body.jobs).toEqual([]);
  expect((await call("/jobs?active=true")).status).toBe(401);
  await sql.migrate([{ sql: "DELETE FROM sessions" }]);
  const revoked = await call("/auth/session", { headers });
  expect(revoked.body.user).toBeNull();
  expect(revoked.headers.get("Set-Cookie")).toContain("Max-Age=0");
  expect((await call("/jobs?active=true", { headers })).status).toBe(401);
  expect(await container.served()).toBe(before);
});

it("refreshes progress after a write and after restoring an earlier database timeline", async () => {
  const request = { headers: { Cookie: "theme=dark" } };
  const first = {
    ...bindings,
    CF_VERSION_METADATA: { id: "before", tag: "", timestamp: "" },
  };
  const restored = {
    ...bindings,
    CF_VERSION_METADATA: { id: "after", tag: "", timestamp: "" },
  };
  expect((await call("/project", request, first)).body.details.members).toBe(1);
  await sql.commit(2, [{ sql: "UPDATE users SET role = 'manager' WHERE id = 2" }]);
  expect((await call("/project", request, first)).body.details.members).toBe(2);

  // The same revision in the restored database describes a different project.
  await sql.migrate([{ sql: "UPDATE users SET role = 'none' WHERE id = 2" }]);
  expect((await call("/project", request, restored)).body.details.members).toBe(1);
});

it("validates requests and serves the editor with the server's security and CORS headers", async () => {
  const before = await container.served();
  const headers = { Origin: "https://game.example" };
  const page = await call("/strings?language=de", { headers });
  expect(page.body.total).toBe(4);
  expect(page.headers.get("Access-Control-Allow-Origin")).toBe(headers.Origin);
  expect(page.headers.get("Strict-Transport-Security")).toBe("max-age=31536000");
  expect((await call("/strings/queue?language=de")).body.toDo).toBe(3);
  expect((await call("/strings/1?language=de")).body.source).toBe("Hello");
  expect((await call("/strings/1/comments")).status).toBe(200);
  expect((await call("/strings/1/history")).status).toBe(200);
  expect((await call("/strings")).status).toBe(400);
  expect((await call("/strings?language=de", { method: "HEAD" })).body).toBeNull();
  expect((await call("/project", { headers: { Authorization: "invalid" } })).status).toBe(401);
  expect((await call("/project", { method: "OPTIONS", headers })).status).toBe(204);
  expect(await container.served()).toBe(before);
});

it("keeps writes and server startup with the container", async () => {
  const before = await container.served();
  const write = await call("/language-requests", { method: "POST", body: "{}" });
  expect(write.body.seen.body).toBe("{}");
  await sql.migrate([{ sql: "UPDATE meta SET value = '1' WHERE key = 'schema_version'" }]);
  expect((await call("/project?upgrade")).body.seen.path).toBe("/api/v1/project");
  await resetUploadSql(sql, { empty: true });
  expect((await call("/auth/session?setup")).body.seen.path).toBe("/api/v1/auth/session");
  expect(await container.served()).toBe(before + 3);
});
