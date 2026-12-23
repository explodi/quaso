// SPDX-License-Identifier: MIT
/**
 * `quaso init`: finds the source files and languages and writes a starter `quaso.config.json`.
 * It never overwrites a config file, and asks nothing.
 */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  canonicalLanguageTag,
  globBase,
  hasMagic,
  isValidLanguageTag,
  SUPPORTED_LANGUAGES,
} from "@quaso/core";
import { flag, option, values } from "../args.ts";
import {
  canonical,
  CONFIG_FILE,
  describeFsError,
  findConfig,
  normalizePattern,
  parseConfig,
  serverUrl,
} from "../config.ts";
import type { Command, Context } from "../context.ts";
import { convertCrowdin } from "../crowdin.ts";
import {
  findLanguageFolders,
  findSourceGlobs,
  isKnownLanguage,
  type LanguageFolder,
  LOCALE_FOLDERS,
  looksLikeIcu,
} from "../detect.ts";
import { CliError, EXIT, usageError } from "../errors.ts";
import { readText } from "../fs.ts";
import { glob } from "../glob.ts";
import { count, type Env } from "../output.ts";

interface FileMapping {
  source: string;
  translation: string;
  exclude?: string[];
}

export const init: Command = {
  name: "init",
  summary: "Find your source files and write quaso.config.json",
  description: [
    "Looks for the source files in the usual folders, such as src/locales/en, public/locales/en " +
      "or locales/en.json, and writes quaso.config.json in the current folder (or --cwd). " +
      "--languages are the languages to translate into; without it, the languages that already " +
      "have a folder beside the source language are used. ICU MessageFormat is turned on when a " +
      "source file uses it.",
    "It asks nothing, never overwrites an existing config file, and writes nothing when it finds " +
      "no source file. When QUASO_HOSTNAME is set, the file's $schema points at the instance's " +
      "JSON Schema, for completion in editors.",
  ],
  options: [
    {
      name: "languages",
      type: "list",
      value: "<langs>",
      description:
        "The languages to translate into, such as de,fr,pl (default: those that have a folder)",
    },
    {
      name: "source",
      type: "string",
      value: "<lang>",
      description: "The language of the source files (default: en)",
    },
    {
      name: "files",
      type: "string",
      value: "<glob>",
      description:
        "Where the source files are, when init doesn't find them; {source} is the source " +
        "language, such as 'text/{source}/**/*.json'",
    },
    {
      name: "translation",
      type: "string",
      value: "<pattern>",
      description:
        "Where translations go, with {lang} and {path} (default: beside the source language, " +
        "such as src/locales/{lang}/{path})",
    },
    {
      name: "language-mapping",
      type: "list",
      value: "<tag=folder,…>",
      description: "Existing translation folder names, such as zh-Hans=zh,pt-PT=pt; repeatable",
    },
    {
      name: "icu",
      type: "boolean",
      description: "The files use ICU MessageFormat (default: on when a source file has a block)",
    },
    {
      name: "from-crowdin",
      type: "optional-string",
      value: "[file]",
      description:
        "Convert Crowdin YAML (default: crowdin.yml); infer languages from local exports",
    },
  ],
  exitCodes: [0, 1, 2],
  examples: [
    "quaso init --languages de,fr,pl",
    "quaso init --source fr --languages en,de,ja",
    "quaso init --languages de,ja --files 'text/{source}/*.json'",
  ],
  async run(ctx: Context) {
    const target = join(ctx.cwd, CONFIG_FILE);
    const existing = await findConfig(ctx.cwd);
    if (existing === target) throw configExists(ctx);

    const source = option(ctx.args, "source") ?? "en";
    checkLanguageTag("--source", source);
    const requested = values(ctx.args, "languages");
    for (const language of requested) checkLanguageTag("--languages", language);
    if (requested.some((language) => canonical(language) === canonical(source))) {
      throw usageError(`--languages: ${source} is the source language.`);
    }

    const crowdinPath = option(ctx.args, "from-crowdin");
    const converted =
      crowdinPath === undefined
        ? undefined
        : await convertCrowdin(ctx.cwd, crowdinPath || "crowdin.yml", source);
    for (const message of [...(converted?.warnings ?? []), ...(converted?.proposals ?? [])]) {
      ctx.out.warn(message);
    }
    const hasPatterns =
      option(ctx.args, "files") !== undefined || option(ctx.args, "translation") !== undefined;
    if (converted && hasPatterns) {
      throw usageError("--from-crowdin supplies file patterns; omit --files and --translation.");
    }
    const files: FileMapping[] = converted?.files ?? [await chooseFiles(ctx, source)];

    const folders = (await findLanguageFolders(ctx.cwd, files[0].translation)).filter(
      ({ tag }) => canonical(tag) !== canonical(source),
    );
    const languages = chooseLanguages(requested, converted?.languages ?? [], folders);
    const languageMapping = {
      ...foldersOf(languages, converted?.languageMapping ?? {}),
      ...(requested.length === 0 ? mappingOf(folders) : {}),
      ...requestedMapping(values(ctx.args, "language-mapping"), languages),
    };

    const config: Record<string, unknown> = {};
    if (ctx.env.QUASO_HOSTNAME?.trim()) {
      config.$schema = `${serverUrl(ctx.env)}/schema/config-v1.json`;
    }
    config.sourceLanguage = source;
    config.languages = languages;
    if (Object.keys(languageMapping).length > 0) config.languageMapping = languageMapping;
    config.files = files;
    checkConfig(config);

    const found = await sourceFiles(ctx, files);
    if (found.length === 0) {
      throw usageError(`${sourcePatterns(files)} matches no files in ${ctx.cwd}.`, {
        code: "no_source_files",
        hint: "Nothing was written. Create the source files first, or correct --files.",
      });
    }
    const icuFile = await firstIcuFile(ctx, found);
    const icu = flag(ctx.args, "icu") || icuFile !== undefined;
    if (icu) config.settings = { syntax: { icu: true } };

    const text = `${JSON.stringify(config, null, 2)}\n`;
    if (converted && !ctx.out.json) ctx.out.print(text.trimEnd());
    await writeConfig(ctx, target, text);

    warnAboutLanguages(ctx, languages);
    warnAboutUnusedFolders(ctx, files[0].translation, languages, languageMapping, folders);
    if (existing !== null) {
      ctx.out.warn(`A parent folder has ${existing}; in ${ctx.cwd}, the new file applies instead.`);
    }

    return {
      exitCode: EXIT.ok,
      json: {
        path: target,
        config,
        sourceFiles: found,
        ...(converted ? { warnings: converted.warnings, proposals: converted.proposals } : {}),
      },
      render(out) {
        out.print(`Wrote ${target}`);
        out.print(`  Source language: ${source}`);
        out.print(`  Languages:       ${languages.join(", ")}`);
        out.print(
          `  Source files:    ${sourcePatterns(files)} (${count(found.length, "file")} found)`,
        );
        out.print(`  Translations:    ${files.map((mapping) => mapping.translation).join(", ")}`);
        const mapped = Object.entries(languageMapping).map((entry) => entry.join("="));
        if (mapped.length > 0) out.print(`  Language folders: ${mapped.join(", ")}`);
        if (icu) {
          const why = icuFile === undefined ? "" : ` (used in ${icuFile})`;
          out.print(`  Message format:  ICU MessageFormat${why}`);
        }
        out.print();
        for (const line of nextSteps(ctx.env)) out.print(line);
      },
    };
  },
};

function configExists(ctx: Context): CliError {
  return usageError(`${CONFIG_FILE} already exists in ${ctx.cwd}; init never overwrites it.`, {
    code: "config_exists",
    hint: "Edit it, or delete it and run quaso init again.",
  });
}

function checkLanguageTag(name: string, tag: string): void {
  if (isValidLanguageTag(tag)) return;
  const corrected = canonicalLanguageTag(tag.replaceAll("_", "-"));
  const hint = /\s/.test(tag)
    ? "Separate languages with commas: --languages de,fr"
    : corrected !== null
      ? `Did you mean ${corrected}?`
      : undefined;
  throw usageError(`${name}: ${tag} isn't a valid BCP 47 language tag.`, { hint });
}

/** The source glob, from `--files` or found in the usual folders, and where translations go. */
async function chooseFiles(ctx: Context, source: string): Promise<FileMapping> {
  const given = option(ctx.args, "files")?.replaceAll("{source}", source);
  const files = given ?? (await findSourceGlob(ctx.cwd, source));
  const pattern = normalizePattern(files);
  if (typeof pattern !== "string") throw usageError(`--files ${files} ${pattern.problem}.`);
  const translation = option(ctx.args, "translation") ?? defaultTranslation(pattern, source);
  if (translation === null) {
    throw usageError(
      `--files ${files} has no folder named ${source}, so --translation is needed.`,
      { hint: "For example: --translation 'locales/{lang}/{path}'" },
    );
  }
  if (!translation.includes("{lang}")) {
    throw usageError(`--translation ${translation} must contain {lang}.`);
  }
  return { source: pattern, translation };
}

async function findSourceGlob(cwd: string, source: string): Promise<string> {
  const globs = await findSourceGlobs(cwd, source);
  if (globs.length === 1) return globs[0];
  if (globs.length > 1) {
    throw usageError(`Source files are in more than one place: ${globs.join(", ")}.`, {
      code: "ambiguous_source_files",
      hint: `Nothing was written. Choose one, such as --files '${globs[0]}'.`,
    });
  }
  throw usageError(`No source files for the language ${source} in ${cwd}.`, {
    code: "no_source_files",
    hint:
      `Nothing was written. Looked for ${source}/**/*.json and ${source}.json in ` +
      `${LOCALE_FOLDERS.join(", ")}. Say where yours are, such as ` +
      "--files 'text/{source}/**/*.json', or set --source to their language.",
  });
}

function chooseLanguages(
  requested: string[],
  converted: string[],
  folders: readonly LanguageFolder[],
): string[] {
  const languages = [requested, converted, folders.map(({ tag }) => tag)].find(
    (tags) => tags.length > 0,
  );
  if (languages !== undefined) return languages;
  throw usageError("--languages is required: the languages to translate into.", {
    hint: "For example: quaso init --languages de,fr,pl",
  });
}

/** The mapping of folders whose name isn't the language's tag, such as `pt_BR`. */
function mappingOf(folders: readonly LanguageFolder[]): Record<string, string> {
  return Object.fromEntries(
    folders.filter(({ tag, folder }) => tag !== folder).map(({ tag, folder }) => [tag, folder]),
  );
}

/** The part of a mapping that concerns these languages. */
function foldersOf(
  languages: readonly string[],
  mapping: Record<string, string>,
): Record<string, string> {
  const wanted = new Set(languages.map(canonical));
  return Object.fromEntries(Object.entries(mapping).filter(([tag]) => wanted.has(canonical(tag))));
}

/** `--language-mapping`, checked. */
function requestedMapping(mappings: string[], languages: string[]): Record<string, string> {
  const targets = new Set(languages.map(canonical));
  const mapped: Record<string, string> = {};
  for (const mapping of mappings) {
    const equals = mapping.indexOf("=");
    const tag = mapping.slice(0, equals);
    const folder = mapping.slice(equals + 1);
    if (equals < 1 || folder === "" || !isValidLanguageTag(tag)) {
      throw usageError(`--language-mapping ${mapping} must be a language tag followed by =folder.`);
    }
    const language = canonical(tag);
    if (!targets.has(language)) {
      throw usageError(`--language-mapping ${tag} is not one of --languages.`);
    }
    if (mapped[language] !== undefined) {
      throw usageError(`--language-mapping has more than one folder for ${tag}.`);
    }
    mapped[language] = folder;
  }
  return mapped;
}

function checkConfig(config: Record<string, unknown>): void {
  const { problems } = parseConfig(JSON.stringify(config));
  if (problems.length === 0) return;
  throw usageError("These options don't make a valid config.", {
    code: "invalid_config",
    details: problems,
  });
}

async function sourceFiles(ctx: Context, files: readonly FileMapping[]): Promise<string[]> {
  const found = await Promise.all(
    files.map(({ source, exclude }) => glob(ctx.cwd, source, { exclude })),
  );
  return [...new Set(found.flat())];
}

async function firstIcuFile(ctx: Context, files: readonly string[]): Promise<string | undefined> {
  for (const file of files) {
    const text = await readText(join(ctx.cwd, ...file.split("/")), file);
    if (text !== null && looksLikeIcu(text)) return file;
  }
  return undefined;
}

async function writeConfig(ctx: Context, target: string, text: string): Promise<void> {
  try {
    await writeFile(target, text, { flag: "wx" });
  } catch (error) {
    if ((error as { code?: string }).code === "EEXIST") throw configExists(ctx);
    throw new CliError(EXIT.unexpected, `Can't write ${target}: ${describeFsError(error)}.`, {
      code: "io",
    });
  }
}

/** `german` is a valid tag, but no translation tool or browser knows a language by that name. */
function warnAboutLanguages(ctx: Context, languages: readonly string[]): void {
  for (const tag of languages) {
    if (isKnownLanguage(tag)) continue;
    const named = SUPPORTED_LANGUAGES.find(({ name }) => name.toLowerCase() === tag.toLowerCase());
    const suggestion = named === undefined ? "a code such as de or pt-BR" : named.tag;
    ctx.out.warn(`${tag} isn't a known language code. In ${CONFIG_FILE}, use ${suggestion}.`);
  }
}

/** A folder such as `zh-CN` stays unused when the language is asked for as `zh-Hans`. */
function warnAboutUnusedFolders(
  ctx: Context,
  translation: string,
  languages: readonly string[],
  mapping: Record<string, string>,
  folders: readonly LanguageFolder[],
): void {
  const mapped = new Map(Object.entries(mapping).map(([tag, folder]) => [canonical(tag), folder]));
  const used = new Set(languages.map((tag) => mapped.get(canonical(tag)) ?? tag));
  const existing = new Set(folders.map(({ folder }) => folder));
  const base = (tag: string) => new Intl.Locale(tag).language;
  for (const { folder, tag } of folders) {
    if (used.has(folder)) continue;
    const related = languages.find((language) => {
      const hasFolder = mapped.has(canonical(language)) || existing.has(language);
      return base(language) === base(tag) && !hasFolder;
    });
    const advice =
      related === undefined
        ? `Add ${tag} to "languages" to keep it up to date.`
        : `If it holds the ${related} translations, add "languageMapping": ` +
          `{ "${related}": "${folder}" }.`;
    const place = translation.slice(0, translation.indexOf("{lang}")) + folder;
    ctx.out.warn(`${place} isn't used by ${CONFIG_FILE}. ${advice}`);
  }
}

/** What to run next: on an instance when one is set, by the CLI alone otherwise. */
function nextSteps(env: Env): string[] {
  if (env.QUASO_HOSTNAME?.trim()) {
    const setKey = env.QUASO_API_KEY?.trim() ? "" : "set QUASO_API_KEY, then ";
    return [`Next: ${setKey}run npx quaso upload.`];
  }
  const hasLlmKey = Boolean(env.GEMINI_API_KEY?.trim() || env.ANTHROPIC_API_KEY?.trim());
  const setKey = hasLlmKey ? "" : "set GEMINI_API_KEY or ANTHROPIC_API_KEY, then ";
  return [
    `Next: ${setKey}run npx quaso translate.`,
    "To use a Quaso instance instead, set QUASO_HOSTNAME and QUASO_API_KEY, then run npx quaso upload.",
  ];
}

function sourcePatterns(files: readonly FileMapping[]): string {
  return files.map((mapping) => mapping.source).join(", ");
}

/**
 * The translation pattern for a source glob: its static folder with the source language's
 * segment replaced by `{lang}`, then `{path}` (`src/locales/en/**\/*.json` →
 * `src/locales/{lang}/{path}`); for a single file named after the source language
 * (`locales/en.json`), the same file name with `{lang}`. Null when neither applies.
 */
export function defaultTranslation(files: string, source: string): string | null {
  if (!hasMagic(files)) {
    const segments = files.split("/");
    if (segments[segments.length - 1] === `${source}.json`) {
      segments[segments.length - 1] = "{lang}.json";
      return segments.join("/");
    }
  }
  const base = globBase(files);
  const segments = base === "" ? [] : base.split("/");
  const index = segments.lastIndexOf(source);
  if (index === -1) return null;
  segments[index] = "{lang}";
  return [...segments, "{path}"].join("/");
}
