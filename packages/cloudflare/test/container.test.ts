// SPDX-License-Identifier: MIT
/** The container's settings, from the Worker's (the container itself needs Docker). */
import { describe, expect, it } from "vitest";
import { containerEnv, DEFAULT_SLEEP_AFTER, locationHint, sleepAfter } from "../src/container.ts";
import { publicOrigin } from "../src/address.ts";
import { env } from "./env.ts";

describe("the container's settings", () => {
  it("gives the server what it needs for Cloudflare storage", () => {
    const vars = containerEnv(
      {
        ...env,
        DISCORD_CLIENT_ID: "discord-app",
        GITHUB_CLIENT_ID: "  ",
        GEMINI_API_KEY: "not-a-server-setting",
        SETUP_KEY: "first-administrator-key",
      } as unknown as Env,
      "https://translate.yourgame.com",
    );
    expect(vars).toEqual({
      PORT: "8000",
      PUBLIC_URL: "https://translate.yourgame.com",
      QUASO_CLOUDFLARE: "true",
      TRUST_PROXY: "true",
      DISCORD_CLIENT_ID: "discord-app",
      SETUP_KEY: "first-administrator-key",
    });
    expect(vars).not.toHaveProperty("SERVICE_TOKEN");
  });

  it("does not redirect private storage through a public URL", () => {
    const vars = containerEnv(
      {
        ...env,
        SERVICES_URL: "http://host.docker.internal:8787/internal",
      } as unknown as Env,
      "https://quaso.test",
    );
    expect(vars).not.toHaveProperty("SERVICES_URL");
    expect(vars.PUBLIC_URL).toBe("https://quaso.test");
  });

  it("uses PUBLIC_URL, or without one the address of the request", () => {
    const url = "https://quaso.mygame.workers.dev/api/v1/project?page=2";
    const own = { PUBLIC_URL: "https://translate.yourgame.com/" };
    expect(publicOrigin(own, url)).toBe("https://translate.yourgame.com");
    expect(publicOrigin({ PUBLIC_URL: "" }, url)).toBe("https://quaso.mygame.workers.dev");
  });

  it("reads the sleep timeout", () => {
    expect(sleepAfter({ CONTAINER_SLEEP_AFTER: "5m" })).toBe("5m");
    expect(sleepAfter({ CONTAINER_SLEEP_AFTER: "90s" })).toBe("90s");
    for (const bad of ["", "soon", "10", "5 m", "0s"]) {
      expect(sleepAfter({ CONTAINER_SLEEP_AFTER: bad })).toBe(DEFAULT_SLEEP_AFTER);
    }
  });

  it("reads the location hint", () => {
    expect(locationHint("weur")).toBe("weur");
    expect(locationHint(" ENAM ")).toBe("enam");
    expect(locationHint("")).toBeUndefined();
    expect(locationHint("mars")).toBeUndefined();
  });
});

describe("the Worker's main module", () => {
  it("exports only the handler and the Durable Object classes", async () => {
    const main: Record<string, unknown> = await import("../src/worker.ts");
    expect(Object.keys(main).sort()).toEqual(["ContainerProxy", "QuasoContainer", "default"]);
    expect(typeof (main.default as ExportedHandler).fetch).toBe("function");
  });
});
