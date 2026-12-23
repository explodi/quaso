// SPDX-License-Identifier: MIT
/**
 * The public Worker serves the website itself, and caches reads and forwards requests to the
 * server in the container; storage handlers are private outbound bindings.
 */
import { API_BASE } from "@quaso/core";
import { type Logger } from "@quaso/service";
import { serveWithCache } from "./cache.ts";
import { serveWebsite } from "./website.ts";
import { CONTAINER_NAME, locationHint, QuasoContainer } from "./container.ts";
import { createLogger } from "./log.ts";
import { servePublishedFile } from "./files.ts";
import { addVersionProblem } from "./version_check.ts";
export { QuasoContainer };
export { ContainerProxy } from "@cloudflare/containers";

const REQUEST_ID = /^[\w.:-]{1,128}$/;
const CONTAINER_HEADERS = /^cf-container-/i;
/** The paths the server answers; every other read is the website. */
const SERVER_PATHS = /^\/(api|auth|files|healthz|schema)(\/|$)/;

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url);
    if (/^\/(internal|batch|object|objects)(\/|$)/.test(url.pathname))
      return error(404, "not_found", "The internal service API is not available.");
    const local = ["localhost", "127.0.0.1"].includes(url.hostname);
    if (url.protocol === "http:" && !local) {
      url.protocol = "https:";
      return Response.redirect(url.href, 308);
    }
    const paused = env.QUASO_PAUSED === "true";
    const read = request.method === "GET" || request.method === "HEAD";
    if (read && url.pathname === "/wake") return await wakeStatus(env, request.url);
    if (read && !SERVER_PATHS.test(url.pathname)) return await serveWebsite(request, env);
    if (paused)
      return error(503, "unavailable", "The instance is paused. Try again soon.", {
        "Retry-After": "60",
      });
    const log = createLogger("worker");
    const requestId = requestIdOf(request);
    if (/^\/files(\/|$)/.test(url.pathname))
      return servePublishedFile(request, env, log, requestId ?? crypto.randomUUID(), (promise) =>
        ctx.waitUntil(promise),
      );
    return serveWithCache(request, {
      cache: caches.default,
      namespace: env.CF_VERSION_METADATA?.id,
      origin: (forward) => toContainer(forward, env, log, requestId),
      waitUntil: (promise) => ctx.waitUntil(promise),
      requestId,
      log,
    });
  },
} satisfies ExportedHandler<Env>;

/**
 * Whether the server is ready, for the website's and the CLI's waking-up screens. Asking
 * starts a sleeping server, so that it boots while the website is already on screen.
 */
async function wakeStatus(env: Env, url: string): Promise<Response> {
  const headers = { "Cache-Control": "private, no-store" };
  const status = await containerStub(env).startupStatus(url);
  return Response.json(status, { headers });
}

function containerStub(env: Env) {
  const namespace = env.QUASO_CONTAINER;
  const hint = locationHint(env.LOCATION_HINT);
  return namespace.get(
    namespace.idFromName(CONTAINER_NAME),
    hint ? { locationHint: hint } : undefined,
  );
}

/** The request's ID, for the server and the logs: Cloudflare's `CF-Ray`, when it has one. */
function requestIdOf(request: Request): string | null {
  const ray = request.headers.get("CF-Ray");
  return ray && REQUEST_ID.test(ray) ? ray : null;
}

/**
 * Forwards a request to the server in the container, with the client's address and the
 * request's ID, and asks for an uncompressed answer (Cloudflare compresses what it sends
 * to browsers, and the cache keeps one form). Headers meant for `@cloudflare/containers`
 * are dropped: only the Worker chooses the container's port.
 */
async function toContainer(
  request: Request,
  env: Env,
  log: Logger,
  requestId: string | null,
): Promise<Response> {
  const url = new URL(request.url);
  const headers = new Headers(request.headers);
  for (const name of [...headers.keys()]) {
    if (CONTAINER_HEADERS.test(name)) headers.delete(name);
  }
  const ip = headers.get("CF-Connecting-IP");
  if (ip) headers.set("X-Forwarded-For", ip);
  else headers.delete("X-Forwarded-For");
  headers.set("X-Forwarded-Proto", url.protocol.replace(/:$/, ""));
  headers.set("X-Forwarded-Host", url.host);
  if (requestId) headers.set("X-Request-Id", requestId);
  else headers.delete("X-Request-Id");
  headers.delete("Accept-Encoding");

  const container = containerStub(env);
  const unavailable = () =>
    error(503, "unavailable", "Quaso is starting up or unavailable. Try again in a moment.", {
      "Retry-After": "10",
      ...(requestId ? { "X-Request-Id": requestId } : {}),
    });
  let response: Response;
  try {
    response = await container.fetch(new Request(request, { headers }));
  } catch (cause) {
    log.error("The container didn't answer", { path: url.pathname, error: cause });
    return unavailable();
  }
  if (!fromServer(response)) {
    // `@cloudflare/containers` answers in plain text when the container can't start, isn't
    // provisioned yet, or disconnects.
    const detail = await response.text().catch(() => "");
    log.error("The container didn't answer", {
      path: url.pathname,
      status: response.status,
      detail: detail.slice(0, 500),
    });
    return unavailable();
  }
  const isAdminInfo = request.method === "GET" && url.pathname === `${API_BASE}/admin`;
  return isAdminInfo && response.ok ? await addVersionProblem(response) : response;
}

/**
 * Whether an error response came from the Quaso server, which puts `X-Request-Id` on every
 * response, rather than from `@cloudflare/containers` (a 429, 500 or 503 in plain text).
 */
function fromServer(response: Response): boolean {
  if (response.status < 500 && response.status !== 429) return true;
  return response.headers.has("X-Request-Id");
}

/** A response in the API's error shape. */
function error(
  status: number,
  code: string,
  message: string,
  headers: Record<string, string> = {},
): Response {
  return Response.json(
    { error: { code, message } },
    {
      status,
      headers: { ...headers, "Cache-Control": "private, no-store" },
    },
  );
}
