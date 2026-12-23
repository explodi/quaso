// SPDX-License-Identifier: MIT
import { expect, test } from "vitest";
import * as fs from "node:fs/promises";
import { join } from "node:path";
import { runCli, withProject } from "../test_helpers.ts";
import { defaultTranslation } from "./init.ts";
import { loadProject } from "../config.ts";
import { collectSources, translationPath } from "../files.ts";

const SOURCE = { "src/locales/en/common.json": '{ "title": "Quest" }' };

async function readConfig(dir: string) {
  return JSON.parse(await fs.readFile(join(dir, "quaso.config.json"), "utf8"));
}

test("init language mappings preserve nested translation destinations", async () => {
  await withProject({ "src/locales/en/menu/play.json": "{}" }, async (dir) => {
    const run = await runCli(
      [
        "init",
        "--languages",
        "zh-Hans,pt-PT",
        "--language-mapping",
        "zh-Hans=zh",
        "--language-mapping",
        "pt-PT=pt",
        "--json",
      ],
      { cwd: dir },
    );
    expect(run.code, run.stderr).toBe(0);
    expect(JSON.parse(run.stdout).result.config.languageMapping).toStrictEqual({
      "zh-Hans": "zh",
      "pt-PT": "pt",
    });
    const project = await loadProject(dir);
    const sources = await collectSources(project);
    expect(translationPath(project, sources.files[0], "zh-Hans")).toStrictEqual(
      "src/locales/zh/menu/play.json",
    );
    expect(translationPath(project, sources.files[0], "pt-PT")).toStrictEqual(
      "src/locales/pt/menu/play.json",
    );
  });
});

test("init refuses conflicting language mappings before writing", async () => {
  await withProject(SOURCE, async (dir) => {
    const run = await runCli(
      ["init", "--languages", "pt-PT", "--language-mapping", "pt-PT=pt,pt-pt=portuguese"],
      { cwd: dir },
    );
    expect(run.code).toBe(2);
    expect(run.stderr).toContain("more than one folder");
    expect(await fs.readdir(dir)).toStrictEqual(["src"]);
  });
});

test("init refuses a mapped language outside its targets", async () => {
  await withProject(SOURCE, async (dir) => {
    const run = await runCli(["init", "--languages", "de", "--language-mapping", "zh-Hans=zh"], {
      cwd: dir,
    });
    expect(run.code).toBe(2);
    expect(run.stderr).toContain("not one of --languages");
    expect(await fs.readdir(dir)).toStrictEqual(["src"]);
  });
});

test("init refuses unsafe language folder names", async () => {
  await withProject(SOURCE, async (dir) => {
    const run = await runCli(["init", "--languages", "de", "--language-mapping", "de=../outside"], {
      cwd: dir,
    });
    expect(run.code).toBe(2);
    expect(run.stderr).toContain("can't be a folder or file name");
    expect(await fs.readdir(dir)).toStrictEqual(["src"]);
  });
});

test("init refuses malformed mapping entries", async () => {
  await withProject(SOURCE, async (dir) => {
    const run = await runCli(["init", "--languages", "de", "--language-mapping", "de"], {
      cwd: dir,
    });
    expect(run.code).toBe(2);
    expect(run.stderr).toContain("must be a language tag followed by =folder");
    expect(await fs.readdir(dir)).toStrictEqual(["src"]);
  });
});

test("defaultTranslation replaces the source language's folder or file name", () => {
  expect(defaultTranslation("src/locales/en/**/*.json", "en")).toStrictEqual(
    "src/locales/{lang}/{path}",
  );
  expect(defaultTranslation("public/locales/en/*.json", "en")).toStrictEqual(
    "public/locales/{lang}/{path}",
  );
  expect(defaultTranslation("locales/en/app/*.json", "en")).toStrictEqual(
    "locales/{lang}/app/{path}",
  );
  expect(defaultTranslation("locales/en.json", "en")).toBe("locales/{lang}.json");
  expect(defaultTranslation("i18n/*.json", "en")).toBe(null);
});

test("init writes a starter config and never overwrites one", async () => {
  await withProject({ "src/locales/en/common.json": "{}" }, async (dir) => {
    const run = await runCli(["init", "--languages", "de,fr", "--languages", "pt-BR"], {
      cwd: dir,
      env: { QUASO_HOSTNAME: "translate.game.test" },
    });
    expect(run.code, run.stderr).toBe(0);
    expect(run.stdout).toContain("src/locales/en/**/*.json (1 file found)");
    const config = JSON.parse(await fs.readFile(join(dir, "quaso.config.json"), "utf8"));
    expect(config).toStrictEqual({
      $schema: "https://translate.game.test/schema/config-v1.json",
      sourceLanguage: "en",
      languages: ["de", "fr", "pt-BR"],
      files: [{ source: "src/locales/en/**/*.json", translation: "src/locales/{lang}/{path}" }],
    });
    const again = await runCli(["init", "--languages", "ja"], { cwd: dir });
    expect(again.code).toBe(2);
    expect(again.stderr).toContain("init never overwrites it");
    expect(JSON.parse(await fs.readFile(join(dir, "quaso.config.json"), "utf8"))).toStrictEqual(
      config,
    );
  });
});

test("init takes --source and --files, without $schema when no hostname", async () => {
  await withProject({ "text/de.json": "{}" }, async (dir) => {
    const run = await runCli(
      ["init", "--json", "--source", "de", "--languages", "en", "--files", "text/{source}.json"],
      { cwd: dir },
    );
    expect(run.code, run.stderr).toBe(0);
    const document = JSON.parse(run.stdout);
    expect(document.command).toBe("init");
    expect(document.result.config).toStrictEqual({
      sourceLanguage: "de",
      languages: ["en"],
      files: [{ source: "text/de.json", translation: "text/{lang}.json" }],
    });
  });
});

test("init finds the source files and the languages that have a folder", async () => {
  const project = {
    "public/locales/en/translation.json": "{}",
    "public/locales/de/translation.json": "{}",
    "public/locales/pt_BR/translation.json": "{}",
    "public/locales/common/shared.json": "{}",
  };
  await withProject(project, async (dir) => {
    const run = await runCli(["init"], { cwd: dir });
    expect(run.code, run.stderr).toBe(0);
    expect(await readConfig(dir)).toStrictEqual({
      sourceLanguage: "en",
      languages: ["de", "pt-BR"],
      languageMapping: { "pt-BR": "pt_BR" },
      files: [
        { source: "public/locales/en/**/*.json", translation: "public/locales/{lang}/{path}" },
      ],
    });
    expect(run.stdout).toContain("public/locales/en/**/*.json (1 file found)");
    expect(run.stderr).toBe("");
  });
});

test("init finds one file per language", async () => {
  await withProject({ "locales/en.json": "{}", "locales/fr.json": "{}" }, async (dir) => {
    const run = await runCli(["init"], { cwd: dir });
    expect(run.code, run.stderr).toBe(0);
    expect(await readConfig(dir)).toStrictEqual({
      sourceLanguage: "en",
      languages: ["fr"],
      files: [{ source: "locales/en.json", translation: "locales/{lang}.json" }],
    });
  });
});

test("init writes nothing when it finds no source file", async () => {
  await withProject({ "text/en/a.json": "{}" }, async (dir) => {
    const run = await runCli(["init", "--languages", "de"], { cwd: dir });
    expect(run.code).toBe(2);
    expect(run.stderr).toContain("No source files for the language en in");
    expect(run.stderr).toContain(
      "Looked for en/**/*.json and en.json in src/locales, public/locales",
    );
    expect(run.stderr).toContain("--files 'text/{source}/**/*.json'");
    expect(await fs.readdir(dir)).toStrictEqual(["text"]);
  });
});

test("init writes nothing when --files matches nothing", async () => {
  await withProject(SOURCE, async (dir) => {
    const run = await runCli(["init", "--languages", "de", "--files", "text/en/*.json"], {
      cwd: dir,
    });
    expect(run.code).toBe(2);
    expect(run.stderr).toContain("text/en/*.json matches no files in");
    expect(await fs.readdir(dir)).toStrictEqual(["src"]);
  });
});

test("init asks for --files when source files are in more than one place", async () => {
  await withProject({ ...SOURCE, "locales/en.json": "{}" }, async (dir) => {
    const run = await runCli(["init", "--languages", "de"], { cwd: dir });
    expect(run.code).toBe(2);
    expect(run.stderr).toContain(
      "Source files are in more than one place: src/locales/en/**/*.json, locales/en.json.",
    );
    expect(run.stderr).toContain("--files 'src/locales/en/**/*.json'");
    expect(await fs.readdir(dir)).toStrictEqual(["locales", "src"]);
  });
});

test("init turns ICU MessageFormat on when a source file uses it", async () => {
  const project = {
    "messages/en.json": '{ "coins": "{count, plural, one {# coin} other {# coins}}" }',
  };
  await withProject(project, async (dir) => {
    const run = await runCli(["init", "--languages", "de"], { cwd: dir });
    expect(run.code, run.stderr).toBe(0);
    expect((await readConfig(dir)).settings).toStrictEqual({ syntax: { icu: true } });
    expect(run.stdout).toContain("ICU MessageFormat (used in messages/en.json)");
  });
});

test("init --icu turns ICU MessageFormat on for files without a block", async () => {
  await withProject(SOURCE, async (dir) => {
    const run = await runCli(["init", "--languages", "de", "--icu"], { cwd: dir });
    expect(run.code, run.stderr).toBe(0);
    expect((await readConfig(dir)).settings).toStrictEqual({ syntax: { icu: true } });
  });
});

test("init ends with the CLI's own next step when no instance is set", async () => {
  await withProject(SOURCE, async (dir) => {
    const run = await runCli(["init", "--languages", "de"], { cwd: dir });
    expect(run.stdout).toContain(
      "Next: set GEMINI_API_KEY or ANTHROPIC_API_KEY, then run npx quaso translate.",
    );
  });
});

test("init doesn't ask for a key that is set", async () => {
  await withProject(SOURCE, async (dir) => {
    const env = { ANTHROPIC_API_KEY: "test-key" };
    const run = await runCli(["init", "--languages", "de"], { cwd: dir, env });
    expect(run.stdout).toContain("Next: run npx quaso translate.");
  });
});

test("init ends with the upload when an instance is set", async () => {
  await withProject(SOURCE, async (dir) => {
    const env = { QUASO_HOSTNAME: "quaso.test" };
    const run = await runCli(["init", "--languages", "de"], { cwd: dir, env });
    expect(run.stdout).toContain("Next: set QUASO_API_KEY, then run npx quaso upload.");
  });
});

test("init warns about languages it doesn't know, and suggests the code", async () => {
  await withProject(SOURCE, async (dir) => {
    const run = await runCli(["init", "--languages", "german,klingon,es-419"], { cwd: dir });
    expect(run.code, run.stderr).toBe(0);
    expect(run.stderr).toBe(
      "warning: german isn't a known language code. In quaso.config.json, use de.\n" +
        "warning: klingon isn't a known language code. " +
        "In quaso.config.json, use a code such as de or pt-BR.\n",
    );
  });
});

test("init warns about an existing folder that the config leaves unused", async () => {
  const project = { ...SOURCE, "src/locales/zh-CN/common.json": "{}" };
  await withProject(project, async (dir) => {
    const run = await runCli(["init", "--languages", "zh-Hans"], { cwd: dir });
    expect(run.code, run.stderr).toBe(0);
    expect(run.stderr).toBe(
      "warning: src/locales/zh-CN isn't used by quaso.config.json. If it holds the zh-Hans " +
        'translations, add "languageMapping": { "zh-Hans": "zh-CN" }.\n',
    );
  });
});

test.each([
  [[], "--languages is required"],
  [["--languages", "de,not a tag"], "isn't a valid BCP 47 language tag"],
  [["--languages", "de fr"], "Separate languages with commas: --languages de,fr"],
  [["--languages", "pt_BR"], "Did you mean pt-BR?"],
  [["--languages", "en"], "--languages: en is the source language."],
  [["--languages", "de", "--files", "src/locales/*/*.json"], "--translation is needed"],
  [["--languages", "de", "--files", "../x/*.json"], "must stay inside"],
  [["--languages", "de", "--translation", "x/{path}"], "must contain {lang}"],
  [["--languages", "de", "--translation", "x/{lang}/{file}"], "unknown placeholder"],
  [
    ["--languages", "de", "--files", "src/[z-a]/en/*.json", "--translation", "src/{lang}/{path}"],
    "isn't a valid glob",
  ],
  [
    [
      "--languages",
      "de",
      "--files",
      "src/locales/**/*.json",
      "--translation",
      "src/locales/{lang}/{path}",
    ],
    "quaso upload would send them as source files",
  ],
])("init refuses bad options and writes nothing: %j", async (args, message) => {
  await withProject(SOURCE, async (dir) => {
    const run = await runCli(["init", ...args], { cwd: dir });
    expect(run.code).toBe(2);
    expect(run.stderr).toContain(message);
    expect(run.stderr).not.toContain("a bug in quaso");
    expect(await fs.readdir(dir)).toStrictEqual(["src"]);
  });
});
