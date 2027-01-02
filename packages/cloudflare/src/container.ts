// SPDX-License-Identifier: MIT
/**
 * The container: the same Docker image as everywhere (`deploy/Dockerfile`),
 * controlled by a Durable Object from `@cloudflare/containers`. The server inside keeps
 * nothing: its disk is wiped when the instance stops, so it uses private D1/R2 bindings.
 * It goes to sleep after `CONTAINER_SLEEP_AFTER`
 * without requests (default 10 minutes), and the next request the Worker can't answer wakes
 * it, which can take a minute: the website, served by the Worker, shows how far along it is
 * (`startupStatus`).
 *
 * The Worker passes the server the settings it needs as environment variables.
 */
import { createD1Sql, type Sql } from "@quaso/service";
import { Container } from "@cloudflare/containers";
import { publicOrigin } from "./address.ts";
import { handleD1 } from "./d1_handler.ts";
import { handleR2 } from "./r2_handler.ts";
import { createLogger } from "./log.ts";

export function locationHint(value: string | undefined): DurableObjectLocationHint | undefined {
  const hint = value?.trim().toLowerCase();
  const known = ["wnam", "enam", "sam", "weur", "eeur", "apac", "oc", "afr", "me"] as const;
  return known.find((location) => location === hint);
}

/** The container's one instance. */
export const CONTAINER_NAME = "main";

/** The port the server listens on inside the container. */
export const CONTAINER_PORT = 8000;

/** The default sleep timeout. */
export const DEFAULT_SLEEP_AFTER = "10m";

/**
 * How long a start may take: Cloudflare can take most of a minute to place a sleeping
 * container, then the server migrates its database before it listens. The library's
 * defaults (8 and 20 seconds) fail requests that would have succeeded.
 */
export const START_LIMITS = { instanceGetTimeoutMS: 90_000, portReadyTimeoutMS: 120_000 };

/** The progress bar's expected start time, until a start has been measured. */
export const TYPICAL_START_MS = 60_000;

/** What `/wake` answers. */
export type StartupStatus =
  | { state: "ready" }
  | { state: "starting"; elapsedMs: number; expectedMs: number }
  /** `stopped`: the server has exited, so nothing but the operator changes the database. */
  | { state: "paused"; stopped: boolean };

/**
 * Optional settings passed through to the server as they are, when set on the Worker (as
 * secrets or variables): sign-in, the setup key, logs and CORS.
 */
export const PASSED_THROUGH = [
  "SETUP_KEY",
  "GITHUB_CLIENT_ID",
  "GITHUB_CLIENT_SECRET",
  "DISCORD_CLIENT_ID",
  "DISCORD_CLIENT_SECRET",
  "TURNSTILE_SITE_KEY",
  "TURNSTILE_SECRET_KEY",
  "LOG_LEVEL",
  "CORS_ORIGINS",
] as const;

/**
 * Internal host selection is fixed; the operator cannot redirect storage through a public URL.
 */
export function containerEnv(env: Env, publicUrl: string): Record<string, string> {
  // Optional settings aren't in the generated `Env`, so they are read by name.
  const all = env as unknown as Record<string, unknown>;
  const vars: Record<string, string> = {
    PORT: String(CONTAINER_PORT),
    PUBLIC_URL: publicUrl,
    QUASO_CLOUDFLARE: "true",
    // Requests come through the Worker, which sets X-Forwarded-For and X-Request-Id.
    TRUST_PROXY: "true",
  };
  for (const name of PASSED_THROUGH) {
    const value = all[name];
    if (typeof value === "string" && value.trim() !== "") vars[name] = value;
  }
  return vars;
}

/** The sleep timeout: `CONTAINER_SLEEP_AFTER`, such as "10m", "30s" or "1h". */
export function sleepAfter(env: Pick<Env, "CONTAINER_SLEEP_AFTER">): string {
  const value = env.CONTAINER_SLEEP_AFTER?.trim();
  return value && /^[1-9]\d*[smh]$/.test(value) ? value : DEFAULT_SLEEP_AFTER;
}

export function containerStub(env: Env) {
  const namespace = env.QUASO_CONTAINER;
  const hint = locationHint(env.LOCATION_HINT);
  return namespace.get(
    namespace.idFromName(CONTAINER_NAME),
    hint ? { locationHint: hint } : undefined,
  );
}

/**
 * Reads go straight to D1. A cookie renewal or API key's last-use update is rare and
 * needs the controller's pause check, even if a deploy overtakes this request.
 */
export function workerSql(env: Env): Sql {
  const local = createD1Sql({ fetch: (input, init) => handleD1(new Request(input, init), env.DB) });
  const guarded = createD1Sql({
    fetch: (input, init) => {
      // The timeout signal belongs to the Worker request and cannot cross RPC.
      const request = new Request(input, { ...init, signal: undefined });
      return containerStub(env).refreshCredentials(request, env.CF_VERSION_METADATA?.id ?? "");
    },
  });
  return {
    read: local.read,
    commit: guarded.commit,
    async migrate() {
      throw new Error("Only the server can migrate D1.");
    },
  };
}

export class QuasoContainer extends Container<Env> {
  private requests = new Set<Promise<Response>>();
  /** The start in progress, shared by every request that waits for it. */
  private startup: { done: Promise<void>; startedAt: number } | null = null;
  /** The stop of a server an earlier deploy started, which requests wait for. */
  private retirement: Promise<void> | null = null;
  constructor(ctx: ConstructorParameters<typeof Container>[0], env: Env) {
    super(ctx, env, {
      defaultPort: CONTAINER_PORT,
      sleepAfter: sleepAfter(env),
    });
  }
  /**
   * An operator is restoring the database. It is a setting of the deployment, and there is one
   * controller: once it says "paused", no Worker of any age can start the server.
   */
  private paused() {
    return this.env.QUASO_PAUSED === "true";
  }
  /** Even an older Worker must stop refreshing credentials once a restore starts. */
  async refreshCredentials(request: Request, deployment: string): Promise<Response> {
    if (this.paused() || this.deployId() !== deployment) return new Response(null, { status: 503 });
    return this.ctx.blockConcurrencyWhile(() => handleD1(request, this.env.DB));
  }
  private async serverReady() {
    const state = await this.getState();
    return this.ctx.container?.running === true && state.status === "healthy";
  }
  /** The Worker version deployed now; every deploy, even of secrets only, makes a new one. */
  private deployId() {
    return this.env.CF_VERSION_METADATA?.id ?? "";
  }
  /**
   * Starts the server once, however many requests wait, and remembers how long it took and
   * which deploy started it.
   */
  private startServer(): Promise<void> {
    if (this.startup) return this.startup.done;
    const startedAt = Date.now();
    const deploy = this.deployId();
    const start = async () => {
      const publicUrl = (await this.ctx.storage.get<string>("publicUrl")) ?? "";
      this.envVars = containerEnv(this.env, publicUrl);
      await this.startAndWaitForPorts({
        ports: CONTAINER_PORT,
        cancellationOptions: START_LIMITS,
      });
    };
    const done = start()
      .then(() =>
        this.ctx.storage.put({ lastStartMs: Date.now() - startedAt, serverDeploy: deploy }),
      )
      .finally(() => {
        this.startup = null;
      });
    this.startup = { done, startedAt };
    return done;
  }
  /** The server's own address, kept for the starts that no request causes. */
  private async rememberAddress(url: string) {
    const address = publicOrigin(this.env, url);
    // Every request passes here: write only a change.
    if ((await this.ctx.storage.get<string>("publicUrl")) === address) return;
    await this.ctx.storage.put("publicUrl", address);
  }
  /** A passive check reports only an ongoing start. An idle container can stay asleep. */
  async startupStatus(url: string, start = true): Promise<StartupStatus> {
    if (this.paused()) {
      await this.stop();
      return { state: "paused", stopped: this.ctx.container?.running !== true };
    }
    if (start) {
      await this.rememberAddress(url);
      if (await this.serverReady()) return { state: "ready" };
      this.startServer().catch((error) =>
        createLogger("controller").error("The container didn't start", { error }),
      );
    } else if (!this.startup) {
      return { state: "ready" };
    }
    const startedAt = this.startup?.startedAt ?? Date.now();
    const expectedMs = (await this.ctx.storage.get<number>("lastStartMs")) ?? TYPICAL_START_MS;
    return { state: "starting", elapsedMs: Date.now() - startedAt, expectedMs };
  }
  /**
   * Stops a server that an earlier deploy started, so that the next start runs this deploy's
   * image and settings. Cloudflare gives a new image only to the next start, and a server in
   * use never sleeps: the website, updated at once, would call a server without its endpoints.
   */
  private async retireIfOutdated() {
    const outdated = (await this.ctx.storage.get<string>("serverDeploy")) !== this.deployId();
    // Requests already at the old server would fail: a later, quieter request retires it.
    const othersInFlight = this.requests.size > 1;
    if (!outdated || othersInFlight || this.retirement) return;
    this.retirement = this.stopIdleServer().finally(() => {
      this.retirement = null;
    });
    await this.retirement;
  }
  /** Stops the server and waits until it exits, unless it is running an LLM job or an export. */
  private async stopIdleServer() {
    try {
      const response = await super.containerFetch("http://container/healthz");
      const health = (await response.json()) as { busy?: unknown };
      if (health.busy !== false) return;
      await this.stop();
      await this.ctx.container?.monitor();
    } catch (error) {
      const log = createLogger("controller");
      log.error("Couldn't retire the server of an earlier deploy", { error });
    }
  }
  override async fetch(request: Request): Promise<Response> {
    await this.rememberAddress(request.url);
    return await super.fetch(request);
  }
  override async containerFetch(
    ...args: Parameters<Container<Env>["containerFetch"]>
  ): Promise<Response> {
    const work = (async () => {
      if (this.paused()) return new Response("The instance is paused.", { status: 503 });
      if (this.retirement) await this.retirement;
      if (await this.serverReady()) await this.retireIfOutdated();
      if (!(await this.serverReady())) {
        try {
          await this.startServer();
        } catch (error) {
          return new Response(`Failed to start container: ${(error as Error).message}`, {
            status: 500,
          });
        }
      }
      return await super.containerFetch(...args);
    })();
    this.requests.add(work);
    try {
      return await work;
    } finally {
      this.requests.delete(work);
    }
  }
  private async health() {
    const response = await this.containerFetch("http://container/healthz");
    const health = (await response.json()) as {
      ok?: unknown;
      busy?: unknown;
      nextWakeUp?: unknown;
    };
    const validWake =
      health.nextWakeUp === null ||
      (typeof health.nextWakeUp === "number" &&
        Number.isSafeInteger(health.nextWakeUp) &&
        health.nextWakeUp >= 0);
    if (!response.ok || health.ok !== true || typeof health.busy !== "boolean" || !validWake)
      throw new Error("The server didn't report a valid health state.");
    return { busy: health.busy, nextWakeUp: health.nextWakeUp as number | null };
  }
  private async armWake(at: number | null) {
    this.deleteSchedules("wake");
    if (at !== null) await this.schedule(new Date(Math.max(at, Date.now() + 1000)), "wake");
  }
  override async onActivityExpired() {
    if (this.paused()) return await this.stop();
    try {
      const health = await this.health();
      const dueWork = health.nextWakeUp !== null && health.nextWakeUp <= Date.now() + 1000;
      await this.armWake(dueWork ? Date.now() + 60_000 : health.nextWakeUp);
      if (health.busy || dueWork) {
        this.renewActivityTimeout();
        return;
      }
      await this.stop();
    } catch (error) {
      // Unknown busy state must not interrupt a provider request or export.
      createLogger("controller").error("Couldn't check the server before sleep", { error });
      this.renewActivityTimeout();
      await this.armWake(Date.now() + 60_000);
    }
  }
  async wake() {
    if (this.paused()) return;
    try {
      const health = await this.health();
      const dueWork = health.nextWakeUp !== null && health.nextWakeUp <= Date.now() + 1000;
      await this.armWake(dueWork ? Date.now() + 60_000 : health.nextWakeUp);
    } catch (error) {
      createLogger("controller").error("Scheduled container start failed", { error });
      await this.armWake(Date.now() + 60_000);
    }
  }
}

QuasoContainer.outboundByHost = {
  "d1.quaso.internal": (request, bindings) => handleD1(request, (bindings as Env).DB),
  "r2.quaso.internal": (request, bindings) => handleR2(request, (bindings as Env).BACKUPS),
};
