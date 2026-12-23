// SPDX-License-Identifier: MIT
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { VERSION } from "../packages/core/src/version.ts";
import { exampleConfig, packageJson } from "./build_cloudflare.ts";

const EXAMPLE = readFileSync(
  new URL("../deploy/cloudflare/wrangler.jsonc", import.meta.url),
  "utf8",
);

test("the npm package brings Wrangler as its only dependency", () => {
  const source = { name: "@someone/cloudflare", devDependencies: { wrangler: "4.0.0", vite: "8" } };
  const manifest = packageJson(source, ">=22.19.0", "someone/fork");
  expect(manifest).toMatchObject({
    name: "@someone/cloudflare",
    engines: { node: ">=22.19.0" },
    peerDependencies: { wrangler: "4.0.0" },
    repository: { url: "git+https://github.com/someone/fork.git" },
  });
  expect(manifest).not.toHaveProperty("dependencies");
});

test("a fork's example uses the fork's image and package", () => {
  const example = exampleConfig(EXAMPLE, "@someone/cloudflare", "someone/quaso");
  expect(example).toContain(`"image": "docker.io/someone/quaso:${VERSION}"`);
  expect(example).toContain('"main": "node_modules/@someone/cloudflare/worker.js"');
  expect(example).toContain('"directory": "node_modules/@someone/cloudflare/assets"');
});

test("the build needs an image without a tag", () => {
  expect(() => exampleConfig(EXAMPLE, "@a/b", "")).toThrow("Set QUASO_IMAGE");
  expect(() => exampleConfig(EXAMPLE, "@a/b", "a/quaso:latest")).toThrow("Set QUASO_IMAGE");
});
