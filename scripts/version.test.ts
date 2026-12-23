// SPDX-License-Identifier: MIT
import { expect, test } from "vitest";
import * as fs from "node:fs/promises";
import { numberedVersion } from "./stamp_version.ts";
import { VERSION } from "../packages/core/src/version.ts";
import { VERSION as CLI_VERSION } from "../packages/cli/src/version.ts";
import { VERSION as SERVER_VERSION } from "../packages/server/src/version.ts";

async function readJson(path: string) {
  return JSON.parse(await fs.readFile(new URL(`../${path}`, import.meta.url), "utf8"));
}

test("a build's number is the commit count after package.json's major and minor", () => {
  expect(numberedVersion("1.0.0", 117)).toBe("1.0.117");
  expect(numberedVersion("2.10.0", 1503)).toBe("2.10.1503");
});

test("package.json may hold only MAJOR.MINOR.0", () => {
  expect(() => numberedVersion("1.0.5", 117)).toThrow("MAJOR.MINOR.0");
  expect(() => numberedVersion("1.0.0-rc.2", 117)).toThrow("MAJOR.MINOR.0");
  expect(() => numberedVersion("1.0", 117)).toThrow("MAJOR.MINOR.0");
});

test("the root package.json holds the only version, and every artifact reports it", async () => {
  const { version } = await readJson("package.json");
  expect(VERSION).toBe(version);
  expect(CLI_VERSION).toBe(version);
  expect(SERVER_VERSION).toBe(version);
  for (const path of [
    "packages/core/package.json",
    "packages/service/package.json",
    "packages/server/package.json",
    "packages/cli/package.json",
    "packages/web/package.json",
    "packages/cloudflare/package.json",
    "site/package.json",
  ]) {
    expect((await readJson(path)).version, path).toBe(undefined);
  }
});

test("the example game's lockfile installs the CLI version its package.json pins", async () => {
  // Quaso's own package, in a fork that renames its CLI too.
  const name = "@quaso-i18n/cli";
  const example = await readJson("examples/demo-game/package.json");
  const lock = await readJson("examples/demo-game/package-lock.json");
  const pinned = example.devDependencies[name];
  expect(lock.packages[""].devDependencies[name]).toBe(pinned);
  expect(lock.packages[`node_modules/${name}`].version).toBe(pinned);
  expect(lock.packages[`node_modules/${name}`].integrity).toMatch(/^sha512-/);
});
