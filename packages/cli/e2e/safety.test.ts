// SPDX-License-Identifier: MIT
import { assert, expect, test } from "vitest";
import * as fs from "node:fs/promises";
/**
 * Every command, with and without `--json`, against a real
 * server in a temporary copy of the demo, and the English files' SHA-256 are the same
 * afterwards. With `--json`, stdout is exactly one JSON document every time.
 */
import { join } from "node:path";
import { copyDemo, hashFiles, inProcess, jsonOf, startServer, tempDir } from "./harness.ts";

test("every command leaves the English files as they were ", async () => {
  const server = await startServer();
  const temp = await tempDir("quaso-cli-safety-");
  try {
    const project = await copyDemo(temp.dir);
    const english = join(project, "src", "locales", "en");
    const before = await hashFiles(english);
    const cli = inProcess();
    const env = { QUASO_HOSTNAME: server.url, QUASO_API_KEY: server.uploadKey };

    const fresh = join(temp.dir, "fresh");
    await fs.cp(english, join(fresh, "locales", "en"), { recursive: true });
    const freshJson = join(temp.dir, "fresh-json");
    await fs.cp(english, join(freshJson, "locales", "en"), { recursive: true });

    const commands: { args: string[]; cwd?: string; code?: number }[] = [
      { args: ["init", "--languages", "de,fr"], cwd: fresh },
      { args: ["init", "--languages", "de,fr"], cwd: project, code: 2 },
      { args: ["upload", "--dry-run"] },
      { args: ["upload"] },
      { args: ["import", "--as", "green", "--dry-run"] },
      { args: ["import", "--as", "blue", "--language", "de"] },
      { args: ["import", "--as", "green", "--language", "fr,pl"] },
      { args: ["status"] },
      { args: ["status", "--fail-on", "untranslated"], code: 7 },
      { args: ["download", "--dry-run"] },
      { args: ["download", "--overwrite-local"] },
      { args: ["download", "--prune", "--dry-run"] },
      { args: ["download", "--prune"] },
      { args: ["upload", "--file", "common.json"] },
      // The demo's $t() nesting is refused, so this exits 6, and only reports.
      { args: ["convert-to-icu", "--dry-run"], code: 6 },
      { args: ["download", "--language", "en"], code: 2 },
      { args: ["version"] },
      { args: ["help"] },
    ];
    for (const json of [false, true]) {
      for (const command of commands) {
        const args = json ? [...command.args, "--json"] : command.args;
        const cwd = command.cwd === fresh && json ? freshJson : (command.cwd ?? project);
        const result = await cli(args, { cwd, env });
        expect(
          result.code,
          `quaso ${args.join(" ")}:\n${result.stdout}\n${result.stderr}`,
        ).toStrictEqual(command.code ?? 0);
        if (json) {
          const document = jsonOf(result);
          expect(document.schemaVersion).toBe(1);
          expect(document.exitCode).toStrictEqual(result.code);
        } else {
          assert(
            !result.stdout.trimStart().startsWith("{"),
            `quaso ${args.join(" ")} printed text`,
          );
        }
      }
    }
    expect(await hashFiles(english)).toStrictEqual(before);
    assert((await fs.stat(join(fresh, "quaso.config.json"))).isFile());
  } finally {
    await server.close();
    await temp.remove();
  }
});
