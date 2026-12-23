// SPDX-License-Identifier: MIT
import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { type AdminInfo, VERSION } from "@quaso/core";
import { expect, it } from "vitest";
import worker from "../src/worker.ts";
import { env } from "./env.ts";

const OLD_ERROR = { at: 1, message: "An earlier error" };

/** The Administration page's data, through the Worker, from a server of the given version. */
async function adminInfo(version: string): Promise<AdminInfo> {
  const server = {
    fetch: async () => {
      const body = JSON.stringify({ version, recentErrors: [OLD_ERROR] });
      const headers = { "X-Request-Id": "1", "Content-Length": String(body.length) };
      return new Response(body, { headers });
    },
  };
  const bindings = {
    ...env,
    QUASO_CONTAINER: { idFromName: () => "main", get: () => server },
  } as unknown as Env;
  const ctx = createExecutionContext();
  const request = new Request("https://quaso.test/api/v1/admin");
  const response = await worker.fetch(
    request as Request<unknown, IncomingRequestCfProperties>,
    bindings,
    ctx,
  );
  const info = await response.json<AdminInfo>();
  await waitOnExecutionContext(ctx);
  return info;
}

it("shows an administrator that the image and the npm package differ", async () => {
  const { version, recentErrors } = await adminInfo("0.9.7");
  expect(version).toBe("0.9.7");
  expect(recentErrors[0].message).toContain(
    `The Worker is Quaso ${VERSION}, but the server is Quaso 0.9.7.`,
  );
  expect(recentErrors[1]).toEqual(OLD_ERROR);
});

it("adds nothing when both have the same version", async () => {
  expect(await adminInfo(VERSION)).toEqual({ version: VERSION, recentErrors: [OLD_ERROR] });
});
