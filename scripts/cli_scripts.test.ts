// SPDX-License-Identifier: MIT
/** The CLI's build, development and end-to-end scripts. */
import { assert, expect, test } from "vitest";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkBundle, FORBIDDEN, HEADER, packageJson } from "./build_cli.ts";
import { DEV_URL, devArgs, devEnv } from "./cli_dev.ts";
import { parseOptions } from "./cli_e2e.ts";
import { demoDir } from "../packages/server/src/dev_seed.ts";

test("checkBundle refuses code that could start a process, and imports that aren't node:", () => {
  expect(
    checkBundle(
      'import process from "node:process";\nimport { readFile } from "node:fs/promises";\n' +
        'const text = "to import" + " : ";\nexport { run };\n',
    ),
  ).toStrictEqual([]);
  for (const word of FORBIDDEN) {
    assert(checkBundle(`const x = "${word}";`).includes(`contains "${word}"`), word);
  }
  expect(checkBundle('import { x } from "npm:left-pad";')).toStrictEqual([
    'imports "npm:left-pad"',
  ]);
  expect(checkBundle('import "./side-effect.js";')).toStrictEqual(['imports "./side-effect.js"']);
  expect(checkBundle('const m = await import("fs");')).toStrictEqual(['imports "fs"']);
  expect(checkBundle('const m = require("os");')).toStrictEqual(['imports "os"']);
});

test("checkBundle doesn't take a method named require for an import", () => {
  expect(checkBundle('permissions.require("upload");')).toStrictEqual([]);
});

test("packageJson: one bin, no dependencies, the oldest Node.js with node:sqlite", () => {
  const pkg = packageJson("@acme/quaso-cli", "1.2.3");
  expect(pkg.name).toBe("@acme/quaso-cli");
  expect(pkg.version).toBe("1.2.3");
  expect(pkg.bin).toStrictEqual({ quaso: "quaso.mjs" });
  expect(pkg.type).toBe("module");
  expect(pkg.engines).toStrictEqual({ node: ">=22.13" });
  expect(pkg.license).toBe("MIT");
  expect(pkg).not.toHaveProperty("dependencies");
  assert(HEADER.startsWith("#!/usr/bin/env node\n// SPDX-License-Identifier: MIT\n"));
});

test("packageJson: links to the repository and the homepage that build it", () => {
  const pkg = packageJson("@acme/quaso-cli", "1.2.3", {
    repository: "acme/quaso",
    homepage: "https://quaso.acme.test",
  });
  expect(pkg.repository).toStrictEqual({
    type: "git",
    url: "git+https://github.com/acme/quaso.git",
    directory: "packages/cli",
  });
  expect(pkg.bugs).toStrictEqual({ url: "https://github.com/acme/quaso/issues" });
  expect(pkg.homepage).toBe("https://quaso.acme.test");
});

test("packageJson: no links when the build doesn't know them", () => {
  const pkg = packageJson("@acme/quaso-cli", "1.2.3");
  expect(pkg).not.toHaveProperty("repository");
  expect(pkg).not.toHaveProperty("bugs");
  expect(pkg).not.toHaveProperty("homepage");
});

test("npm run cli: the development server and key, unless set", async () => {
  expect(await devEnv({}, () => Promise.resolve("qso_dev"))).toStrictEqual({
    QUASO_HOSTNAME: DEV_URL,
    QUASO_API_KEY: "qso_dev",
  });
  expect(
    await devEnv({ QUASO_HOSTNAME: "x.test", QUASO_API_KEY: "mine" }, () => Promise.resolve("dev")),
  ).toStrictEqual({ QUASO_HOSTNAME: "x.test", QUASO_API_KEY: "mine" });
  expect(await devEnv({}, () => Promise.resolve(null))).toStrictEqual({ QUASO_HOSTNAME: DEV_URL });
});

test("npm run cli uses the demo when no project is found or chosen", async () => {
  const demo = demoDir();
  const outside = await fs.mkdtemp(join(tmpdir(), "quaso-cli-dev-"));
  try {
    expect(await devArgs(["status"], outside)).toStrictEqual(["--cwd", demo, "status"]);
    expect(await devArgs(["status", "--cwd", "x"], outside)).toStrictEqual([
      "status",
      "--cwd",
      "x",
    ]);
    expect(await devArgs(["--config=q.json", "status"], outside)).toStrictEqual([
      "--config=q.json",
      "status",
    ]);
    expect(await devArgs(["init", "--languages", "de"], outside)).toStrictEqual([
      "init",
      "--languages",
      "de",
    ]);
    expect(await devArgs(["status"], join(demo, "src"))).toStrictEqual(["status"]);
  } finally {
    await fs.rm(outside, { recursive: true });
  }
});

test("cli_e2e.ts takes --bundle", () => {
  assert(parseOptions([]).bundle.endsWith(join("packages", "cli", "dist", "quaso.mjs")));
  expect(parseOptions(["--bundle", "/tmp/q.mjs"]).bundle).toBe("/tmp/q.mjs");
  expect(parseOptions(["--bundle=/tmp/q.mjs"]).bundle).toBe("/tmp/q.mjs");
  expect(() => parseOptions(["--bundle"])).toThrow();
  expect(() => parseOptions(["--runtime", "node"])).toThrow();
  expect(parseOptions([]).node).toBe(process.execPath);
  expect(parseOptions(["--node", "/opt/node22/bin/node"]).node).toBe("/opt/node22/bin/node");
});
