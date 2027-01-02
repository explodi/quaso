// SPDX-License-Identifier: MIT
/** Reads that need only D1. The container owns migrations, writes and background work. */
import { API_BASE } from "@quaso/core";
import { createAsyncService, DATABASE_VERSION, type Logger } from "@quaso/service";
import { MemoryCache } from "../../service/src/cache.ts";
import { loadConfig } from "../../server/src/config.ts";
import { createHttpHandler } from "../../server/src/handler.ts";
import { Router } from "../../server/src/http/router.ts";
import { RateLimiter } from "../../server/src/rate_limit.ts";
import type { ApiRoute } from "../../server/src/routes/api.ts";
import { ACCOUNT_ROUTES } from "../../server/src/routes/accounts.ts";
import { JOB_ROUTES } from "../../server/src/routes/jobs.ts";
import { LATER_ROUTES } from "../../server/src/routes/later.ts";
import { PROJECT_ROUTES } from "../../server/src/routes/project.ts";
import { publicOrigin } from "./address.ts";
import { containerEnv, workerSql } from "./container.ts";

const limiter = new RateLimiter();
const reads = new Router<ApiRoute>();
const operations = new Set([
  "getSession",
  "listSuggestions",
  "listGlossary",
  "listLanguageRequests",
  "listStringComments",
  "listJobs",
  "getJob",
]);
for (const route of PROJECT_ROUTES) {
  if (route.method === "GET") reads.add("GET", API_BASE + route.path, route);
}
for (const route of [...ACCOUNT_ROUTES, ...JOB_ROUTES, ...LATER_ROUTES]) {
  if (route.method === "GET" && operations.has(route.operationId))
    reads.add("GET", API_BASE + route.path, route);
}

// A restore can reuse revision numbers, but it always has a new deployment ID.
const progress = new WeakMap<D1Database, { deployment: string; cache: MemoryCache }>();

function progressCache(env: Env): MemoryCache {
  const deployment = env.CF_VERSION_METADATA?.id;
  const previous = progress.get(env.DB);
  if (deployment && previous?.deployment === deployment) return previous.cache;

  const cache = new MemoryCache({
    budgetBytes: 16 * 1024 * 1024,
    defaultTtlMs: 5 * 60_000,
    sharePending: false,
  });
  if (deployment) progress.set(env.DB, { deployment, cache });
  return cache;
}

/** A fresh instance, an upgrade or a restore must pass through server startup. */
async function readyInstance(db: D1Database, cookie: boolean) {
  return db
    .prepare(
      `SELECT CASE WHEN ? THEN value ELSE '' END AS secretKey FROM secrets
    WHERE name = 'instance_key' AND length(value) >= 32
    AND (SELECT value FROM meta WHERE key = 'schema_version') = ?
    AND (SELECT value FROM meta WHERE key = 'schema_generation') = 'beta-2'
    AND NOT EXISTS (SELECT 1 FROM meta WHERE key = 'restore')`,
    )
    .bind(cookie ? 1 : 0, String(DATABASE_VERSION))
    .first<{ secretKey: string }>();
}

function unexpectedSchedule(): never {
  throw new Error("A community read cannot schedule background work.");
}

/** null sends the request to the container, including on an empty database. */
export async function communityRead(
  request: Request,
  env: Env,
  log: Logger,
): Promise<Response | null> {
  if (!["GET", "HEAD", "OPTIONS"].includes(request.method)) return null;
  const { pathname } = new URL(request.url);
  const match = reads.match(request.method === "OPTIONS" ? "GET" : request.method, pathname);
  if (!match?.found) return null;
  const settings = containerEnv(env, publicOrigin(env, request.url));
  const result = loadConfig(settings, { cwd: "/", webDir: "/" });
  if (!result.ok) return null;
  let instance;
  try {
    instance = await readyInstance(env.DB, request.headers.has("Cookie"));
  } catch (error) {
    // Even the meta and secrets tables are missing until the first server start.
    if (!String(error).includes("no such table"))
      log.warn("Couldn't check the database", { error });
    return null;
  }
  if (!instance) return null;

  const service = createAsyncService({
    sql: workerSql(env),
    cache: progressCache(env),
    logger: log,
    setup: "cloudflare",
    scheduler: { schedule: unexpectedSchedule, cancel: unexpectedSchedule },
  });
  const handler = createHttpHandler(
    {
      config: result.config,
      service,
      log,
      limiter,
      storage: "cloudflare",
      secretKey: instance.secretKey,
    },
    [match.handler],
  );
  return handler(request);
}
