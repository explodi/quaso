// SPDX-License-Identifier: MIT
import { expect, test, vi } from "vitest";
import * as fs from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import {
  createFakeTranslator,
  ProviderError,
  type ProviderRequest,
  type TranslationProvider,
} from "@quaso/service";
import { CONFIG, runCli, withProject, writeFiles } from "./test_helpers.ts";

const ENV = { GEMINI_API_KEY: "test-key" };

const PROJECT = {
  "quaso.config.json": { ...CONFIG, languages: ["de"] },
  "src/locales/en/common.json": '{ "title": "Quest", "ok": "OK" }\n',
};

/** The fake translator, recording the requests it gets. */
function recordingProvider() {
  const fake = createFakeTranslator();
  const requests: ProviderRequest[] = [];
  const provider: TranslationProvider = {
    ...fake,
    translate(request) {
      requests.push(request);
      return fake.translate(request);
    },
  };
  return { requests, llmProvider: () => provider };
}

/** A provider that answers `answers` requests, then fails every request with `error`. */
function failingProvider(error: ProviderError, answers = 0) {
  const fake = createFakeTranslator();
  let left = answers;
  const provider: TranslationProvider = {
    ...fake,
    translate: (request) => (left-- > 0 ? fake.translate(request) : Promise.reject(error)),
  };
  return { llmProvider: () => provider };
}

/** A provider that leaves the placeholders out, which the quality checks refuse. */
function carelessProvider() {
  const fake = createFakeTranslator();
  const provider: TranslationProvider = {
    ...fake,
    async translate(request) {
      const result = await fake.translate(request);
      return {
        ...result,
        answer: JSON.parse(JSON.stringify(result.answer).replace("{{name}}", "")),
      };
    },
  };
  return { llmProvider: () => provider };
}

/** A provider that answers `answers` requests, then sends this process a signal and hangs. */
function interruptingProvider(signal: "SIGINT" | "SIGTERM", answers: number) {
  const fake = createFakeTranslator();
  let left = answers;
  const provider: TranslationProvider = {
    ...fake,
    translate(request) {
      if (left-- > 0) return fake.translate(request);
      process.emit(signal, signal);
      return new Promise(() => {});
    },
  };
  return { llmProvider: () => provider };
}

const REFUSED_KEY = new ProviderError("auth", "HTTP 400: API key not valid.");
const OFFLINE = new ProviderError("network", "Can't reach the Gemini API: fetch failed");

/** One request per string, one after the other, so that a test decides where a run stops. */
const ONE_BY_ONE = {
  "quaso.config.json": {
    ...CONFIG,
    languages: ["de"],
    settings: { llm: { batchSize: 1, concurrency: 1 } },
  },
  "src/locales/en/a.json": '{ "one": "One", "two": "Two" }\n',
  "src/locales/en/b.json": '{ "three": "Three" }\n',
};

async function readJson(dir: string, path: string): Promise<unknown> {
  return JSON.parse(await fs.readFile(join(dir, ...path.split("/")), "utf8"));
}

test("translate without an instance writes the translation files", async () => {
  await withProject(PROJECT, async (dir) => {
    const { llmProvider } = recordingProvider();
    const run = await runCli(["translate"], { cwd: dir, env: ENV, llmProvider });
    expect(run.code, run.stderr).toBe(0);
    expect(await readJson(dir, "src/locales/de/common.json")).toStrictEqual({
      title: "[Ǫúéśţ]",
      ok: "[ÖĶ]",
    });
    expect(run.stdout).toContain("created  src/locales/de/common.json");
    expect(run.stdout).toContain("Wrote 1 file, 0 unchanged.");
  });
});

test("a second run translates nothing and writes nothing", async () => {
  await withProject(PROJECT, async (dir) => {
    await runCli(["translate"], { cwd: dir, env: ENV, ...recordingProvider() });
    const second = recordingProvider();
    const run = await runCli(["translate"], { cwd: dir, env: ENV, ...second });
    expect(run.code, run.stderr).toBe(0);
    expect(second.requests).toStrictEqual([]);
    expect(run.stdout).toContain("Nothing to translate: every string in scope is translated.");
    expect(run.stdout).toContain("Wrote 0 files, 1 unchanged.");
  });
});

test("only the string whose source text changed is translated again", async () => {
  await withProject(PROJECT, async (dir) => {
    await runCli(["translate"], { cwd: dir, env: ENV, ...recordingProvider() });
    await writeFiles(dir, {
      "src/locales/en/common.json": '{ "title": "Journey", "ok": "OK" }\n',
    });
    const second = recordingProvider();
    const run = await runCli(["translate"], { cwd: dir, env: ENV, ...second });
    expect(run.code, run.stderr).toBe(0);
    expect(second.requests.map((request) => request.batch?.strings.length)).toStrictEqual([1]);
    expect(await readJson(dir, "src/locales/de/common.json")).toStrictEqual({
      title: "[Ĵöúŕñéý]",
      ok: "[ÖĶ]",
    });
  });
});

test("a translation someone wrote in the repository is kept", async () => {
  await withProject(
    { ...PROJECT, "src/locales/de/common.json": '{ "title": "Abenteuer" }\n' },
    async (dir) => {
      const run = await runCli(["translate"], { cwd: dir, env: ENV, ...recordingProvider() });
      expect(run.code, run.stderr).toBe(0);
      expect(await readJson(dir, "src/locales/de/common.json")).toStrictEqual({
        title: "Abenteuer",
        ok: "[ÖĶ]",
      });
    },
  );
});

test("source text written in place of a missing translation is translated", async () => {
  await withProject(
    { ...PROJECT, "src/locales/de/common.json": '{ "title": "Quest", "ok": "OK" }\n' },
    async (dir) => {
      const run = await runCli(["translate"], { cwd: dir, env: ENV, ...recordingProvider() });
      expect(run.code, run.stderr).toBe(0);
      expect(await readJson(dir, "src/locales/de/common.json")).toStrictEqual({
        title: "[Ǫúéśţ]",
        ok: "[ÖĶ]",
      });
    },
  );
});

test("the lock records each translation, and the source text it was made for", async () => {
  await withProject(PROJECT, async (dir) => {
    await runCli(["translate"], { cwd: dir, env: ENV, ...recordingProvider() });
    expect(await readJson(dir, "quaso.lock.json")).toStrictEqual({
      version: 1,
      translations: {
        de: {
          "common.json": {
            '["title"]': "bd08de42dce840bb:fa5a8bb671b3411a",
            '["ok"]': "98c4922bb641c65c:ba9dbec23516052e",
          },
        },
      },
    });
  });
});

test("the prompt carries the config's settings and the context files", async () => {
  const project = {
    ...PROJECT,
    "quaso.config.json": {
      ...CONFIG,
      languages: ["de"],
      settings: {
        name: "Quaso Quest",
        llm: { projectInstructions: "Keep it playful." },
        languages: { de: { instructions: "Use du." } },
      },
    },
    "src/locales/en/common.json.quaso": "Titles of the main menu.\n",
    "src/locales/en/context.quaso": "A game about pastry.\n",
  };
  await withProject(project, async (dir) => {
    const provider = recordingProvider();
    const run = await runCli(["translate"], { cwd: dir, env: ENV, ...provider });
    expect(run.code, run.stderr).toBe(0);
    const [request] = provider.requests;
    expect(request.system).toContain("You translate the texts of Quaso Quest");
    expect(request.system).toContain("Keep it playful.");
    expect(request.system).toContain("Use du.");
    expect(request.prompt).toContain("A game about pastry.\n\nTitles of the main menu.");
  });
});

test("--dry-run estimates and writes nothing", async () => {
  await withProject(PROJECT, async (dir) => {
    const provider = recordingProvider();
    const run = await runCli(["translate", "--dry-run"], { cwd: dir, env: ENV, ...provider });
    expect(run.code, run.stderr).toBe(0);
    expect(run.stdout).toContain("Dry run: nothing was translated.");
    expect(run.stdout).toContain("de  2 strings  2 words");
    expect(provider.requests).toStrictEqual([]);
    await expect(fs.stat(join(dir, "src/locales/de/common.json"))).rejects.toThrow();
    await expect(fs.stat(join(dir, "quaso.lock.json"))).rejects.toThrow();
  });
});

test("--file translates only that file", async () => {
  const project = { ...PROJECT, "src/locales/en/menu.json": '{ "play": "Play" }\n' };
  await withProject(project, async (dir) => {
    const run = await runCli(["translate", "--file", "menu.json"], {
      cwd: dir,
      env: ENV,
      ...recordingProvider(),
    });
    expect(run.code, run.stderr).toBe(0);
    expect(await readJson(dir, "src/locales/de/menu.json")).toStrictEqual({ play: "[Þļáý]" });
    await expect(fs.stat(join(dir, "src/locales/de/common.json"))).rejects.toThrow();
  });
});

test("without an LLM key, translate says which variables to set", async () => {
  await withProject(PROJECT, async (dir) => {
    const run = await runCli(["translate"], { cwd: dir, env: {} });
    expect(run.code).toBe(3);
    expect(run.stderr).toContain("GEMINI_API_KEY and ANTHROPIC_API_KEY aren't set.");
  });
});

test("--local translates here although the config names an instance", async () => {
  const project = {
    ...PROJECT,
    "quaso.config.json": { ...CONFIG, languages: ["de"], hostname: "quaso.test" },
  };
  await withProject(project, async (dir) => {
    const run = await runCli(["translate", "--local"], {
      cwd: dir,
      env: ENV,
      ...recordingProvider(),
    });
    expect(run.code, run.stderr).toBe(0);
    expect(run.stdout).toContain("created  src/locales/de/common.json");
  });
});

test("--no-wait is refused without an instance", async () => {
  await withProject(PROJECT, async (dir) => {
    const run = await runCli(["translate", "--no-wait"], { cwd: dir, env: ENV });
    expect(run.code).toBe(2);
    expect(run.stderr).toContain("--no-wait needs an instance");
  });
});

test("--json reports the job and the files written", async () => {
  await withProject(PROJECT, async (dir) => {
    const run = await runCli(["translate", "--json"], {
      cwd: dir,
      env: ENV,
      ...recordingProvider(),
    });
    expect(run.code, run.stderr).toBe(0);
    const { result } = JSON.parse(run.stdout);
    expect(result.local).toBe(true);
    expect(result.job.progress.translated).toBe(2);
    expect(result.written).toStrictEqual([
      { path: "src/locales/de/common.json", language: "de", change: "created" },
    ]);
  });
});

test("a refused key writes nothing and names the variable and the page to get a key", async () => {
  await withProject(PROJECT, async (dir) => {
    const run = await runCli(["translate"], {
      cwd: dir,
      env: ENV,
      ...failingProvider(REFUSED_KEY),
    });
    expect(run.code).toBe(3);
    expect(run.stderr).toContain(
      "error: Gemini refused the key in GEMINI_API_KEY: HTTP 400: API key not valid.\n" +
        "Create a key at https://aistudio.google.com/apikey.\n",
    );
    expect(run.stdout).toBe("");
    expect((await fs.readdir(dir)).sort()).toStrictEqual(["quaso.config.json", "src"]);
    expect(await fs.readdir(join(dir, "src/locales"))).toStrictEqual(["en"]);
  });
});

test.each([
  ["network", 4, "Gemini doesn't answer: Went wrong."],
  ["rate_limited", 4, "Gemini takes no more requests: Went wrong."],
  ["server", 4, "Gemini doesn't answer: Went wrong."],
  ["invalid_request", 2, "Gemini refused the request: Went wrong."],
] as const)(
  "a provider that fails with %s writes nothing: exit code %i",
  async (kind, code, text) => {
    await withProject(PROJECT, async (dir) => {
      const failing = failingProvider(new ProviderError(kind, "Went wrong."));
      const run = await runCli(["translate"], { cwd: dir, env: ENV, ...failing });
      expect(run.code).toBe(code);
      expect(run.stderr).toContain(text);
      expect(await fs.readdir(join(dir, "src/locales"))).toStrictEqual(["en"]);
    });
  },
);

test("an outdated translation survives a refused key, and the next good run updates it", async () => {
  await withProject(PROJECT, async (dir) => {
    await runCli(["translate"], { cwd: dir, env: ENV, ...recordingProvider() });
    await writeFiles(dir, {
      "src/locales/en/common.json": '{ "title": "Journey", "ok": "OK" }\n',
    });
    const lock = await readJson(dir, "quaso.lock.json");
    const refused = await runCli(["translate"], {
      cwd: dir,
      env: ENV,
      ...failingProvider(REFUSED_KEY),
    });
    expect(refused.code).toBe(3);
    expect(await readJson(dir, "src/locales/de/common.json")).toStrictEqual({
      title: "[Ǫúéśţ]",
      ok: "[ÖĶ]",
    });
    expect(await readJson(dir, "quaso.lock.json")).toStrictEqual(lock);

    const good = await runCli(["translate"], { cwd: dir, env: ENV, ...recordingProvider() });
    expect(good.code, good.stderr).toBe(0);
    expect(await readJson(dir, "src/locales/de/common.json")).toStrictEqual({
      title: "[Ĵöúŕñéý]",
      ok: "[ÖĶ]",
    });
  });
});

test("an outdated translation survives failed quality checks, and the next good run updates it", async () => {
  const project = {
    ...PROJECT,
    "src/locales/en/common.json": '{ "hi": "Hi {{name}}", "ok": "OK" }\n',
    "src/locales/de/common.json": '{ "hi": "Hallo {{name}}", "ok": "Gut" }\n',
  };
  await withProject(project, async (dir) => {
    await runCli(["translate"], { cwd: dir, env: ENV, ...recordingProvider() });
    await writeFiles(dir, {
      "src/locales/en/common.json": '{ "hi": "Welcome {{name}}", "ok": "Fine" }\n',
    });
    const careless = await runCli(["translate"], { cwd: dir, env: ENV, ...carelessProvider() });
    expect(careless.code).toBe(6);
    expect(careless.stdout).toContain("1 translated, 1 failed");
    expect(careless.stdout).toContain("src/locales/de/common.json › hi (de): placeholder {{name}}");
    expect(await readJson(dir, "src/locales/de/common.json")).toStrictEqual({
      hi: "Hallo {{name}}",
      ok: "[Ƒíñé]",
    });

    const good = await runCli(["translate"], { cwd: dir, env: ENV, ...recordingProvider() });
    expect(good.code, good.stderr).toBe(0);
    expect(good.stdout).toContain("1 translated");
    expect(await readJson(dir, "src/locales/de/common.json")).toStrictEqual({
      hi: "[Ŵéļçöɱé {{name}}]",
      ok: "[Ƒíñé]",
    });
  });
});

test("the LLM gets the outdated translation to update", async () => {
  const project = {
    ...PROJECT,
    "src/locales/en/common.json": '{ "title": "Quest" }\n',
    "src/locales/de/common.json": '{ "title": "Abenteuer" }\n',
  };
  await withProject(project, async (dir) => {
    await runCli(["translate"], { cwd: dir, env: ENV, ...recordingProvider() });
    await writeFiles(dir, { "src/locales/en/common.json": '{ "title": "The quest" }\n' });
    const second = recordingProvider();
    await runCli(["translate"], { cwd: dir, env: ENV, ...second });
    expect(second.requests[0].prompt).toContain('"outdatedTranslation":"Abenteuer"');
  });
});

test("a plural that failed is written as source text, and translated by the next run", async () => {
  const project = {
    ...PROJECT,
    "quaso.config.json": { ...CONFIG, languages: ["pl"] },
    "src/locales/en/common.json":
      '{ "ok": "OK", "hi_one": "{{name}}: {{count}} coin", "hi_other": "{{name}}: {{count}} coins" }\n',
  };
  await withProject(project, async (dir) => {
    const careless = await runCli(["translate"], { cwd: dir, env: ENV, ...carelessProvider() });
    expect(careless.code).toBe(6);
    expect(await readJson(dir, "src/locales/pl/common.json")).toStrictEqual({
      ok: "[ÖĶ]",
      hi_one: "{{name}}: {{count}} coin",
      hi_few: "{{name}}: {{count}} coins",
      hi_many: "{{name}}: {{count}} coins",
      hi_other: "{{name}}: {{count}} coins",
    });
    const good = await runCli(["translate"], { cwd: dir, env: ENV, ...recordingProvider() });
    expect(good.code, good.stderr).toBe(0);
    expect(await readJson(dir, "src/locales/pl/common.json")).toStrictEqual({
      ok: "[ÖĶ]",
      hi_one: "[{{name}}: {{count}} çöíñ]",
      hi_few: "[{{name}}: {{count}} çöíñś]",
      hi_many: "[{{name}}: {{count}} çöíñś]",
      hi_other: "[{{name}}: {{count}} çöíñś]",
    });
  });
});

test("source text written for a failed string is translated after the source text changes", async () => {
  const project = {
    ...PROJECT,
    "src/locales/en/common.json": '{ "hi": "Hi {{name}}", "ok": "OK" }\n',
  };
  await withProject(project, async (dir) => {
    const careless = await runCli(["translate"], { cwd: dir, env: ENV, ...carelessProvider() });
    expect(careless.code).toBe(6);
    expect(await readJson(dir, "src/locales/de/common.json")).toMatchObject({ hi: "Hi {{name}}" });
    await writeFiles(dir, {
      "src/locales/en/common.json": '{ "hi": "Hey {{name}}", "ok": "OK" }\n',
    });
    const good = await runCli(["translate"], { cwd: dir, env: ENV, ...recordingProvider() });
    expect(good.code, good.stderr).toBe(0);
    expect(await readJson(dir, "src/locales/de/common.json")).toMatchObject({
      hi: "[Ĥéý {{name}}]",
    });
  });
});

test("a translation written over a failed string's source text is kept", async () => {
  const project = {
    ...PROJECT,
    "src/locales/en/common.json": '{ "hi": "Hi {{name}}", "ok": "OK" }\n',
  };
  await withProject(project, async (dir) => {
    await runCli(["translate"], { cwd: dir, env: ENV, ...carelessProvider() });
    await writeFiles(dir, {
      "src/locales/de/common.json": '{ "hi": "Hallo {{name}}", "ok": "[ÖĶ]" }\n',
    });
    const second = recordingProvider();
    const run = await runCli(["translate"], { cwd: dir, env: ENV, ...second });
    expect(run.code, run.stderr).toBe(0);
    expect(second.requests).toStrictEqual([]);
    expect(await readJson(dir, "src/locales/de/common.json")).toMatchObject({
      hi: "Hallo {{name}}",
    });
  });
});

test("the translated elements of a list survive when a new element is added", async () => {
  const project = {
    ...PROJECT,
    "src/locales/en/common.json": '{ "tips": ["Rest", "Eat"] }\n',
    "src/locales/de/common.json": '{ "tips": ["Ruh dich aus"] }\n',
  };
  await withProject(project, async (dir) => {
    const run = await runCli(["translate"], { cwd: dir, env: ENV, ...recordingProvider() });
    expect(run.code, run.stderr).toBe(0);
    expect(await readJson(dir, "src/locales/de/common.json")).toStrictEqual({
      tips: ["Ruh dich aus", "[Éáţ]"],
    });
  });
});

test("a provider that stops answering keeps what was translated, in files with a translation", async () => {
  await withProject(ONE_BY_ONE, async (dir) => {
    const run = await runCli(["translate", "--json"], {
      cwd: dir,
      env: ENV,
      ...failingProvider(OFFLINE, 1),
    });
    expect(run.code).toBe(4);
    expect(JSON.parse(run.stdout).result.stopped.code).toBe("provider_unavailable");
    expect(await readJson(dir, "src/locales/de/a.json")).toStrictEqual({
      one: "[Öñé]",
      two: "Two",
    });
    await expect(fs.stat(join(dir, "src/locales/de/b.json"))).rejects.toThrow();
  });
});

test("a run that stops early saves finished files and leaves the others out", async () => {
  const project = {
    ...ONE_BY_ONE,
    "src/locales/en/a.json": '{ "one": "One", "two": "Two", "three": "Three", "four": "Four" }\n',
  };
  await withProject(project, async (dir) => {
    const run = await runCli(["translate"], {
      cwd: dir,
      env: ENV,
      ...failingProvider(OFFLINE, 3),
    });
    expect(run.code).toBe(4);
    expect(run.stdout).toContain("3 translated, 2 left");
    expect(run.stdout).not.toContain("Strings that failed");
    expect(run.stderr).toContain(
      "error: Gemini doesn't answer: Can't reach the Gemini API: fetch failed\n" +
        "Run quaso translate again later: it translates only what is missing.\n",
    );
    expect(await readJson(dir, "src/locales/de/a.json")).toStrictEqual({
      one: "[Öñé]",
      two: "[Ţŵö]",
      three: "[Ţĥŕéé]",
      four: "Four",
    });
    await expect(fs.stat(join(dir, "src/locales/de/b.json"))).rejects.toThrow();
  });
});

test("--json reports why a run stopped early", async () => {
  const project = { ...ONE_BY_ONE, "src/locales/en/c.json": '{ "four": "Four" }\n' };
  await withProject(project, async (dir) => {
    const run = await runCli(["translate", "--json"], {
      cwd: dir,
      env: ENV,
      ...failingProvider(REFUSED_KEY, 3),
    });
    expect(run.code).toBe(3);
    const { exitCode, result } = JSON.parse(run.stdout);
    expect(exitCode).toBe(3);
    expect(result.job.progress.translated).toBe(3);
    expect(result.stopped).toStrictEqual({
      code: "refused_key",
      message: "Gemini refused the key in GEMINI_API_KEY: HTTP 400: API key not valid.",
      hint: "Create a key at https://aistudio.google.com/apikey.",
    });
  });
});

test("Ctrl-C saves the finished translations, and the next run goes on", async () => {
  await withProject(ONE_BY_ONE, async (dir) => {
    const run = await runCli(["translate"], {
      cwd: dir,
      env: ENV,
      ...interruptingProvider("SIGINT", 1),
    });
    expect(run.code, run.stderr).toBe(130);
    expect(run.stdout).toContain("1 translated, 2 left");
    expect(run.stderr).toContain("Run quaso translate again to go on");
    expect(await readJson(dir, "src/locales/de/a.json")).toStrictEqual({
      one: "[Öñé]",
      two: "Two",
    });
    await expect(fs.stat(join(dir, "src/locales/de/b.json"))).rejects.toThrow();

    const second = recordingProvider();
    const next = await runCli(["translate"], { cwd: dir, env: ENV, ...second });
    expect(next.code, next.stderr).toBe(0);
    expect(second.requests).toHaveLength(2);
    expect(process.listenerCount("SIGTERM")).toBe(0);
  });
});

test("SIGTERM before the first translation writes nothing", async () => {
  await withProject(PROJECT, async (dir) => {
    const run = await runCli(["translate"], {
      cwd: dir,
      env: ENV,
      ...interruptingProvider("SIGTERM", 0),
    });
    expect(run.code).toBe(143);
    expect(run.stderr).toContain("Stopped before the end.");
    expect(await fs.readdir(join(dir, "src/locales"))).toStrictEqual(["en"]);
  });
});

test("a model without its provider's key is refused before anything is sent", async () => {
  await withProject(PROJECT, async (dir) => {
    const provider = recordingProvider();
    const run = await runCli(["translate", "--model", "claude-haiku-5-5"], {
      cwd: dir,
      env: ENV,
      ...provider,
    });
    expect(run.code).toBe(3);
    expect(run.stderr).toContain(
      "The model claude-haiku-5-5 needs ANTHROPIC_API_KEY, which isn't set.",
    );
    expect(provider.requests).toStrictEqual([]);
  });
});

test("with only a Claude key, the default model is Claude's", async () => {
  await withProject(PROJECT, async (dir) => {
    const run = await runCli(["translate"], {
      cwd: dir,
      env: { ANTHROPIC_API_KEY: "test-key" },
      ...recordingProvider(),
    });
    expect(run.code, run.stderr).toBe(0);
    expect(run.stderr).toContain("Translating 2 strings with claude-haiku-5-5 (de)…");
  });
});

test("a limit for a key that doesn't exist is a warning", async () => {
  const project = {
    ...PROJECT,
    "quaso.config.json": {
      ...CONFIG,
      languages: ["de"],
      limits: [{ file: "common.json", key: "titel", maxLength: 10 }],
    },
  };
  await withProject(project, async (dir) => {
    const run = await runCli(["translate"], { cwd: dir, env: ENV, ...recordingProvider() });
    expect(run.code, run.stderr).toBe(0);
    expect(run.stderr).toMatch(/^warning: .*titel/);
  });
});

test("ICU text without the ICU setting is a warning, and the setting alone turns ICU on", async () => {
  const project = {
    ...PROJECT,
    "src/locales/en/common.json": '{ "coins": "{n, plural, one {# coin} other {# coins}}" }\n',
  };
  await withProject(project, async (dir) => {
    const plain = await runCli(["translate", "--dry-run"], { cwd: dir, env: {} });
    expect(plain.stderr).toContain(
      "warning: src/locales/en/common.json looks like ICU MessageFormat, but the project is " +
        'read as i18next. Add "settings": { "syntax": { "icu": true } } to quaso.config.json.',
    );
    await writeFiles(dir, {
      "quaso.config.json": {
        ...CONFIG,
        languages: ["de"],
        settings: { syntax: { icu: true } },
      },
    });
    const icu = await runCli(["translate"], { cwd: dir, env: ENV, ...recordingProvider() });
    expect(icu.code, icu.stderr).toBe(0);
    expect(icu.stderr).not.toContain("warning");
    expect(await readJson(dir, "src/locales/de/common.json")).toStrictEqual({
      coins: "[{n, plural, one {# çöíñ} other {# çöíñś}}]",
    });
  });
});

test("--dry-run needs no key, and sends the provider nothing", async () => {
  const fetching = vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("No network"));
  await withProject(PROJECT, async (dir) => {
    const run = await runCli(["translate", "--dry-run"], { cwd: dir, env: {} });
    expect(run.code, run.stderr).toBe(0);
    expect(run.stdout).toContain("de  2 strings  2 words");
    expect(fetching).not.toHaveBeenCalled();
  });
  fetching.mockRestore();
});

test("existing translations that fail the quality checks are kept and counted", async () => {
  const project = {
    ...PROJECT,
    "src/locales/en/common.json": '{ "hi": "Hi {{name}}" }\n',
    "src/locales/de/common.json": '{ "hi": "Hallo" }\n',
  };
  await withProject(project, async (dir) => {
    const run = await runCli(["translate"], { cwd: dir, env: ENV, ...recordingProvider() });
    expect(run.code, run.stderr).toBe(0);
    expect(run.stdout).toContain(
      "1 translation in your files fails the quality checks: quaso translate --qa translates them again.",
    );
    expect(await readJson(dir, "src/locales/de/common.json")).toStrictEqual({ hi: "Hallo" });
  });
});

test("a translation file with invalid JSON is named with its line, and kept", async () => {
  const project = { ...PROJECT, "src/locales/de/common.json": '{\n  "title": "Quest",\n}\n' };
  await withProject(project, async (dir) => {
    const run = await runCli(["translate"], { cwd: dir, env: ENV, ...recordingProvider() });
    expect(run.code).toBe(5);
    expect(run.stderr).toContain(
      "error: A translation file can't be read.\n  src/locales/de/common.json:2:19: ",
    );
    expect(await fs.readFile(join(dir, "src/locales/de/common.json"), "utf8")).toBe(
      '{\n  "title": "Quest",\n}\n',
    );
  });
});

test("--language refuses a language the config doesn't list, and says where to add it", async () => {
  await withProject(PROJECT, async (dir) => {
    const run = await runCli(["translate", "--language", "it"], { cwd: dir, env: ENV });
    expect(run.code).toBe(2);
    expect(run.stderr).toContain("quaso.config.json doesn't list the language it.");
    expect(run.stderr).toContain('Add it to "languages" first. The config has de.');
  });
});

test("a translation changed together with its source text is kept", async () => {
  await withProject(PROJECT, async (dir) => {
    await runCli(["translate"], { cwd: dir, env: ENV, ...recordingProvider() });
    await writeFiles(dir, {
      "src/locales/en/common.json": '{ "title": "Journey", "ok": "Fine" }\n',
      "src/locales/de/common.json": '{ "title": "Reise", "ok": "[ÖĶ]" }\n',
    });
    const run = await runCli(["translate"], { cwd: dir, env: ENV, ...recordingProvider() });
    expect(run.code, run.stderr).toBe(0);
    expect(await readJson(dir, "src/locales/de/common.json")).toStrictEqual({
      title: "Reise",
      ok: "[Ƒíñé]",
    });
  });
});

test("a lock without the hashes of the translations still finds the outdated ones", async () => {
  const project = {
    ...PROJECT,
    "src/locales/de/common.json": '{ "title": "Abenteuer", "ok": "Gut" }\n',
    "quaso.lock.json": {
      version: 1,
      translations: {
        de: { "common.json": { '["title"]': "0000000000000000", '["ok"]': "98c4922bb641c65c" } },
      },
    },
  };
  await withProject(project, async (dir) => {
    const run = await runCli(["translate"], { cwd: dir, env: ENV, ...recordingProvider() });
    expect(run.code, run.stderr).toBe(0);
    expect(await readJson(dir, "src/locales/de/common.json")).toStrictEqual({
      title: "[Ǫúéśţ]",
      ok: "Gut",
    });
  });
});

/** The fake translator, running `whileTranslating` before each answer. */
function busyProvider(whileTranslating: () => Promise<unknown>) {
  const fake = createFakeTranslator();
  const provider: TranslationProvider = {
    ...fake,
    async translate(request) {
      await whileTranslating();
      return fake.translate(request);
    },
  };
  return { llmProvider: () => provider };
}

test("a file someone changed during the run is kept, and the next run translates the rest", async () => {
  await withProject({ ...PROJECT, "src/locales/en/b.json": '{ "b": "B" }\n' }, async (dir) => {
    const edited = { "src/locales/de/common.json": '{ "title": "Abenteuer" }\n' };
    const run = await runCli(["translate"], {
      cwd: dir,
      env: ENV,
      ...busyProvider(() => writeFiles(dir, edited)),
    });
    expect(run.code).toBe(6);
    expect(run.stdout).toContain("Kept src/locales/de/common.json: it changed during the run.");
    expect(await readJson(dir, "src/locales/de/common.json")).toStrictEqual({ title: "Abenteuer" });
    expect(await readJson(dir, "src/locales/de/b.json")).toStrictEqual({ b: "[Ɓ]" });

    const next = await runCli(["translate"], { cwd: dir, env: ENV, ...recordingProvider() });
    expect(next.code, next.stderr).toBe(0);
    expect(await readJson(dir, "src/locales/de/common.json")).toStrictEqual({
      title: "Abenteuer",
      ok: "[ÖĶ]",
    });
  });
});

test("two runs at once, each for its own language, both keep their part of the lock", async () => {
  const project = { ...PROJECT, "quaso.config.json": { ...CONFIG, languages: ["de", "pl"] } };
  await withProject(project, async (dir) => {
    const polish = () =>
      runCli(["translate", "--language", "pl"], { cwd: dir, env: ENV, ...recordingProvider() });
    await runCli(["translate", "--language", "de"], {
      cwd: dir,
      env: ENV,
      ...busyProvider(polish),
    });
    const lock = (await readJson(dir, "quaso.lock.json")) as { translations: object };
    expect(Object.keys(lock.translations)).toStrictEqual(["de", "pl"]);
    expect(lock).toHaveProperty(["translations", "pl", "common.json", '["title"]']);
  });
});

test("values the source file has no string for are named when they are removed", async () => {
  const project = {
    ...PROJECT,
    "src/locales/en/common.json":
      '{ "menu": { "play": "Play" }, "coins_one": "Coin", "coins_other": "Coins" }\n',
    "src/locales/de/common.json":
      '{ "menu.play": "Los", "coins_zero": "Nix", "coins_one": "Münze", "coins_other": "Münzen" }\n',
  };
  await withProject(project, async (dir) => {
    const run = await runCli(["translate"], { cwd: dir, env: ENV, ...recordingProvider() });
    expect(run.code, run.stderr).toBe(0);
    expect(run.stderr).toContain(
      "warning: Removed 2 values from src/locales/de/common.json without a string in the " +
        "source file: menu.play, coins_zero\n",
    );
  });
});

test("a Markdown translation is kept until its source text changes", async () => {
  const project = {
    "quaso.config.json": {
      ...CONFIG,
      languages: ["de"],
      files: [{ source: "docs/en/**/*.md", translation: "docs/{lang}/{path}" }],
    },
    "docs/en/guide.md": "Play the game.\n",
    "docs/de/guide.md": "Spiel das Spiel.\n",
  };
  await withProject(project, async (dir) => {
    const run = await runCli(["translate"], { cwd: dir, env: ENV, ...recordingProvider() });
    expect(run.code, run.stderr).toBe(0);
    expect(await fs.readFile(join(dir, "docs/de/guide.md"), "utf8")).toBe("Spiel das Spiel.\n");
    await writeFiles(dir, { "docs/en/guide.md": "Win.\n" });
    await runCli(["translate"], { cwd: dir, env: ENV, ...recordingProvider() });
    expect(await fs.readFile(join(dir, "docs/de/guide.md"), "utf8")).not.toContain("Spiel");
  });
});
