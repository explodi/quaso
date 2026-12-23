// SPDX-License-Identifier: MIT
/**
 * The documented way to use the CLI without an instance, on the built bundle: `init`,
 * `translate`, `status`, then changed source text, a refused key, and Ctrl-C and SIGTERM as the
 * system sends them. The LLM is `llm_stub.mjs`.
 */
import * as fs from "node:fs/promises";
import { join } from "node:path";
import { expect } from "vitest";
import { type CliRun, jsonOf, type Runner, tempDir } from "./harness.ts";

const STUB = new URL("./llm_stub.mjs", import.meta.url).href;

export async function runLocalScenario(cli: Runner, log: (step: string) => void = () => {}) {
  const temp = await tempDir("quaso-cli-local-");
  const english = join(temp.dir, "src", "locales", "en");
  const quaso = async (args: string[], expected: number, stub = "ok"): Promise<CliRun> => {
    const result = await cli(args, {
      cwd: temp.dir,
      env: {
        GEMINI_API_KEY: "stub-key",
        LLM_STUB: stub,
        NODE_OPTIONS: `--import=${STUB}`,
      },
    });
    expect(result.code, `quaso ${args.join(" ")}\n${result.stdout}\n${result.stderr}`).toBe(
      expected,
    );
    // Such as Node 22's about SQLite.
    expect(result.stderr).not.toContain("Warning");
    return result;
  };
  const german = async (file: string) =>
    JSON.parse(await fs.readFile(join(temp.dir, "src", "locales", "de", file), "utf8"));
  try {
    await fs.mkdir(english, { recursive: true });
    await fs.writeFile(join(english, "menu.json"), '{ "play": "Play", "quit": "Quit" }\n');

    log("without an instance: init, translate, status");
    const init = await quaso(["init", "--languages", "de"], 0);
    expect(init.stdout).toContain("Next: run npx quaso translate.");
    await quaso(["translate"], 0);
    expect(await german("menu.json")).toStrictEqual({ play: "~Play", quit: "~Quit" });
    await quaso(["status", "--fail-on", "untranslated,outdated"], 0);

    log("a refused key keeps an outdated translation");
    await fs.writeFile(join(english, "menu.json"), '{ "play": "Start", "quit": "Quit" }\n');
    const refused = await quaso(["translate"], 3, "bad-key");
    expect(refused.stderr).toContain("Gemini refused the key in GEMINI_API_KEY");
    expect(await german("menu.json")).toStrictEqual({ play: "~Play", quit: "~Quit" });
    const status = jsonOf(await quaso(["status", "--fail-on", "outdated", "--json"], 7));
    expect(status.result.languages[0].outdated).toBe(1);
    await quaso(["translate"], 0);
    expect(await german("menu.json")).toStrictEqual({ play: "~Start", quit: "~Quit" });

    // Windows ends a process at once, without a signal it could catch.
    if (process.platform === "win32") return;
    const configPath = join(temp.dir, "quaso.config.json");
    const config = JSON.parse(await fs.readFile(configPath, "utf8"));
    const settings = { llm: { batchSize: 1, concurrency: 1 } };
    await fs.writeFile(configPath, JSON.stringify({ ...config, settings }));
    const strings = '{ "one": "One", "two": "Two", "three": "Three", "four": "Four" }\n';
    await fs.writeFile(join(english, "numbers.json"), strings);

    log("Ctrl-C and SIGTERM keep the finished translations");
    await quaso(["translate"], 130, "SIGINT");
    expect(await german("numbers.json")).toStrictEqual({
      one: "~One",
      two: "Two",
      three: "Three",
      four: "Four",
    });
    await quaso(["translate"], 143, "SIGTERM");
    expect(await german("numbers.json")).toStrictEqual({
      one: "~One",
      two: "~Two",
      three: "Three",
      four: "Four",
    });
    await quaso(["translate"], 0);
    expect(await german("numbers.json")).toStrictEqual({
      one: "~One",
      two: "~Two",
      three: "~Three",
      four: "~Four",
    });
  } finally {
    await temp.remove();
  }
}
