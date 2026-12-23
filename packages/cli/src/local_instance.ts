// SPDX-License-Identifier: MIT
/**
 * The service an instance runs, on a database in memory that lasts for one command. `open()`
 * takes it through an instance's steps (upload the source files with the config's settings and
 * context files, import the translations), so its counts, prompts, checks and retries are an
 * instance's own. `save()` writes the translations back.
 *
 * The repository is the only store: the translation files hold the translations, and
 * `quaso.lock.json` the source text each one was made for.
 */
import process from "node:process";
import {
  DEFAULT_SYNTAX,
  type ExportFile,
  isMarkdownFormat,
  type JobInfo,
  JsonSyntaxError,
  type LlmProviderName,
  readSource,
  readTranslation,
  SourceError,
  type SourceFile as ParsedSource,
  type UploadRequest,
} from "@quaso/core";
import {
  createAnthropicProvider,
  createGeminiProvider,
  createService,
  ProviderError,
  type Service,
  ServiceError,
  type SyncSql,
  SYSTEM,
  type TranslationProvider,
} from "@quaso/service";
import { sqlOnDatabase } from "@quaso/service/node-sqlite-database";
import {
  readFolderContexts,
  readUploadFiles,
  uploadError,
  uploadRequest,
} from "./commands/upload.ts";
import type { Project } from "./config.ts";
import type { Context } from "./context.ts";
import { looksLikeIcu } from "./detect.ts";
import { CliError, EXIT } from "./errors.ts";
import {
  absolutePath,
  checkOutputPath,
  type SourceFile,
  type Sources,
  translationPath,
} from "./files.ts";
import {
  readBytes,
  readProjectText,
  RealPathGuard,
  removeFile,
  sameBytes,
  utf8,
  writeAtomic,
} from "./fs.ts";
import { apiError } from "./http.ts";
import { SETTLED } from "./jobs.ts";
import { type ProviderKey, providerFailure } from "./llm_keys.ts";
import { Lock } from "./lock.ts";
import { count } from "./output.ts";

/** Builds the provider for a key; tests pass one that answers without a network. */
export type ProviderFactory = (apiKey: string, provider: LlmProviderName) => TranslationProvider;

/** How often a running job's progress is reported. */
const PROGRESS_INTERVAL_MS = 1_000;

/** How many removed keys a warning names. */
const MAX_KEYS_NAMED = 5;

/** Errors that the next request would most likely get too, after the provider's own retries. */
const PROVIDER_DOWN = new Set(["auth", "invalid_request", "rate_limited", "server", "network"]);

export interface Scope {
  /** Canonical tags, never the source language. */
  languages: string[];
  files: SourceFile[];
}

export interface WrittenFile {
  /** The local path, relative to the project folder. */
  path: string;
  language: string;
  change: "created" | "updated" | "deleted";
}

export interface SavedFiles {
  written: WrittenFile[];
  unchanged: number;
  /** Local paths left alone, because someone changed the file while the command ran. */
  keptEdits: string[];
}

export class LocalInstance {
  readonly service: Service;
  readonly #ctx: Context;
  readonly #project: Project;
  readonly #sources: Sources;
  readonly #scope: Scope;
  readonly #sql: SyncSql;
  readonly #lock: Lock;
  /** The translation files as `open()` found them, by local path; null for a missing one. */
  readonly #opened = new Map<string, string | null>();
  /** The parsed source files, by server path. */
  #english: ReadonlyMap<string, ParsedSource> = new Map();
  /** The error of the provider's last request, if it couldn't answer, in the current step. */
  #providerDown: ProviderError | null = null;
  /** When the service asked to be woken up, in milliseconds since the epoch; null for never. */
  #wakeUpAt: number | null = null;
  /** From `run()` to `close()`: a second signal must not stop the saving. */
  #signals: CaughtSignals | null = null;
  readonly #closeDatabase: () => void;

  /** The project's source files, and the scope's translations. Without keys, it can't translate. */
  static async open(
    ctx: Context,
    project: Project,
    sources: Sources,
    scope: Scope,
    keys: readonly ProviderKey[],
  ): Promise<LocalInstance> {
    const files = await readUploadFiles(project, sources.files);
    const folderContexts = await readFolderContexts(project, sources.files);
    const lock = await Lock.load(project);
    const instance = new LocalInstance(ctx, project, sources, scope, lock, await openDatabase());
    try {
      await instance.service.start();
      for (const { provider, key } of keys) {
        await served(() =>
          instance.service.setSecret(SYSTEM, { name: `${provider}_api_key`, value: key }),
        );
      }
      await instance.#upload(files, folderContexts);
      instance.#english = parseSources(project, files);
      for (const language of scope.languages) await instance.#import(language);
      return instance;
    } catch (error) {
      instance.close();
      throw error;
    }
  }

  private constructor(
    ctx: Context,
    project: Project,
    sources: Sources,
    scope: Scope,
    lock: Lock,
    database: { sql: SyncSql; close(): void },
  ) {
    this.#ctx = ctx;
    this.#project = project;
    this.#sources = sources;
    this.#scope = scope;
    this.#lock = lock;
    this.#sql = database.sql;
    this.#closeDatabase = () => database.close();
    this.service = createService({
      sql: database.sql,
      scheduler: {
        schedule: (at) => void (this.#wakeUpAt = at),
        cancel: () => void (this.#wakeUpAt = null),
      },
      providerFactory: (key, name) => this.#watch((ctx.llmProvider ?? defaultProvider)(key, name)),
    });
  }

  close(): void {
    this.#signals?.release();
    this.#closeDatabase();
  }

  /** The provider, noting when it can't answer. */
  #watch(provider: TranslationProvider): TranslationProvider {
    const ask = async <T>(request: () => Promise<T>): Promise<T> => {
      try {
        const answer = await request();
        this.#providerDown = null;
        return answer;
      } catch (error) {
        if (error instanceof ProviderError && PROVIDER_DOWN.has(error.kind)) {
          this.#providerDown = error;
        }
        throw error;
      }
    };
    return {
      name: provider.name,
      translate: (request) => ask(() => provider.translate(request)),
      // One request per file, one after the other: with a provider that is down, only the first waits.
      generateText: (request) =>
        this.#providerDown === null
          ? ask(() => provider.generateText(request))
          : Promise.reject(this.#providerDown),
      // For the website's model picker: a command would only wait for it.
      listModels: () => Promise.resolve([]),
    };
  }

  async #upload(
    files: UploadRequest["files"],
    folderContexts: UploadRequest["folderContexts"],
  ): Promise<void> {
    const request = { ...uploadRequest(this.#project, files), folderContexts };
    // Only the command starts a job: with its own languages, files and options.
    const llm = { ...request.settings?.llm, autoTranslate: false };
    request.settings = { ...request.settings, llm };
    try {
      const { warnings } = await served(() => this.service.upload(SYSTEM, request));
      for (const warning of warnings) this.#ctx.out.warn(warning);
    } catch (error) {
      throw uploadError(error, this.#project, this.#sources);
    }
    const icuFile = files.find((file) => looksLikeIcu(file.content));
    if (icuFile !== undefined && !request.settings.syntax?.icu) {
      this.#ctx.out.warn(
        `${icuFile.repoPath} looks like ICU MessageFormat, but the project is read as i18next. ` +
          `Add "settings": { "syntax": { "icu": true } } to ${this.#project.configName}.`,
      );
    }
  }

  /** Imports a language's translation files as green, with the outdated values marked so. */
  async #import(language: string): Promise<void> {
    const files: { path: string; content: string }[] = [];
    for (const source of this.#scope.files) {
      const path = translationPath(this.#project, source, language);
      const content = await readProjectText(this.#project, path);
      this.#opened.set(path, content);
      if (content !== null) files.push({ path: source.server, content });
    }
    if (files.length === 0) return;
    const reviews = files.map(({ path, content }) => {
      const { entries } = this.#english.get(path)!;
      const values = this.#readTranslation(path, language, content);
      return { path, ...this.#lock.review(language, path, entries, values) };
    });
    await served(() =>
      this.service.importTranslations(SYSTEM, {
        language,
        files,
        as: "green",
        keepIdentical: true,
        allowQaErrors: true,
      }),
    );
    // Only the lock knows these two states, so no import can express them.
    for (const { path, standIns, outdated } of reviews) {
      for (const key of standIns) {
        this.#sql.run(
          `DELETE FROM translations WHERE language = ? AND string_id = ${STRING_ID}`,
          language,
          path,
          key,
        );
      }
      for (const [key, madeFor] of outdated) {
        this.#sql.run(
          `UPDATE translations SET source_hash = ? WHERE language = ? AND string_id = ${STRING_ID}`,
          madeFor,
          language,
          path,
          key,
        );
      }
    }
  }

  /** The values in a translation file, by `entryKey()`. */
  #readTranslation(server: string, language: string, content: string) {
    const { entries } = this.#english.get(server)!;
    const file = this.#localPath(server, language);
    try {
      return readTranslation(content, entries, { language, file }).values;
    } catch (error) {
      if (!(error instanceof JsonSyntaxError || error instanceof SourceError)) throw error;
      const { line, column, detail } = error;
      throw new CliError(EXIT.invalidSource, "A translation file can't be read.", {
        code: "invalid_source",
        details: [{ file, line, column, message: detail }],
        hint: "Repair it, or delete it to translate the whole file again.",
      });
    }
  }

  /**
   * Runs a job until it settles. It stops early, with the error to report, on Ctrl-C or SIGTERM,
   * and when the provider refuses the key or can't answer any more. A failed request between
   * others that succeed stops nothing: the service retries it.
   */
  async run(
    { id, status }: JobInfo,
    model: string,
    report: (job: JobInfo) => void,
  ): Promise<{ job: JobInfo; stopped: CliError | null }> {
    const read = () => served(() => this.service.getJob(SYSTEM, { id }));
    let job = await read();
    if (SETTLED.has(status)) return { job, stopped: null };
    const signals = catchSignals();
    this.#signals = signals;
    const timer = setInterval(() => {
      // Only a report: an error in the job itself comes from the step below.
      read().then(report, () => {});
    }, PROGRESS_INTERVAL_MS);
    try {
      while (!SETTLED.has(job.status)) {
        const translatedBefore = job.progress.translated;
        const signal = await Promise.race([signals.caught, this.#step()]);
        job = await read();
        report(job);
        if (signal !== undefined) return { job, stopped: interruption(signal) };
        const down = this.#takeProviderError();
        if (down === null) continue;
        const isKeyRefused = down.kind === "auth";
        const isStuck = job.progress.translated === translatedBefore;
        const isOver = SETTLED.has(job.status);
        if (isKeyRefused || isStuck || isOver) {
          return { job, stopped: providerFailure(down, model) };
        }
      }
      return { job, stopped: null };
    } finally {
      clearInterval(timer);
    }
  }

  #takeProviderError(): ProviderError | null {
    const error = this.#providerDown;
    this.#providerDown = null;
    return error;
  }

  /** The job's next batches, once the service wants to go on. */
  async #step(): Promise<undefined> {
    if (this.#wakeUpAt === null) {
      throw new CliError(EXIT.unexpected, "The translation job stopped before it finished.");
    }
    const wait = this.#wakeUpAt - Date.now();
    this.#wakeUpAt = null;
    if (wait > 0) await this.#ctx.sleep(wait);
    await this.service.alarm();
  }

  /**
   * Writes the scope's translation files and the lock. An outdated translation stays in its file
   * until there is a new one. With `translatedOnly`, a file without any translation is left out.
   */
  async save(options: { translatedOnly: boolean }): Promise<SavedFiles> {
    const { files } = await served(() =>
      this.service.exportFiles(SYSTEM, {
        languages: this.#scope.languages,
        files: this.#scope.files.map((file) => file.server),
        untranslated: this.#project.config.untranslated,
      }),
    );
    const hashes = this.#sourceHashes();
    // Read again: another run may have saved other languages or files since `open()`.
    const lock = await Lock.load(this.#project);
    const saved: ExportFile[] = [];
    const keptEdits: string[] = [];
    for (const file of files) {
      const translations = hashes.get(fileKey(file.language, file.path)) ?? new Map();
      if (options.translatedOnly && translations.size === 0) continue;
      const path = this.#localPath(file.path, file.language);
      const opened = this.#opened.get(path) ?? null;
      if ((await readProjectText(this.#project, path)) !== opened) {
        keptEdits.push(path);
        continue;
      }
      if (opened !== null && file.content !== "") this.#warnAboutRemoved(path, opened, file);
      // Empty: a document without a translation, whose file is deleted.
      const values =
        file.content === ""
          ? new Map()
          : this.#readTranslation(file.path, file.language, file.content);
      lock.record(file.language, file.path, values, translations);
      saved.push(file);
    }
    const result = await writeTranslations(this.#project, this.#sources, saved);
    await lock.save(
      this.#project.languages,
      this.#sources.files.map((file) => file.server),
    );
    return { ...result, keptEdits };
  }

  /** A translation file only has the strings of its source file: names the others, which go. */
  #warnAboutRemoved(path: string, opened: string, file: ExportFile): void {
    if (isMarkdownFormat(this.#english.get(file.path)!.format)) return;
    const kept = new Set(textKeys(JSON.parse(file.content)));
    const removed = textKeys(JSON.parse(opened)).filter((key) => !kept.has(key));
    if (removed.length === 0) return;
    const more = removed.length > MAX_KEYS_NAMED ? ", …" : "";
    this.#ctx.out.warn(
      `Removed ${count(removed.length, "value")} from ${path} without a string in the source ` +
        `file: ${removed.slice(0, MAX_KEYS_NAMED).join(", ")}${more}`,
    );
  }

  #localPath(server: string, language: string): string {
    return translationPath(this.#project, this.#sources.byServer.get(server)!, language);
  }

  /** The hash of the source text each translation was made for, by `fileKey()`, then string. */
  #sourceHashes(): Map<string, Map<string, string>> {
    const rows = this.#sql.query<{ language: string; path: string; key: string; hash: string }>(
      `SELECT t.language, f.path, s.key, t.source_hash AS hash FROM translations t
       JOIN strings s ON s.id = t.string_id JOIN files f ON f.id = s.file_id
       ORDER BY s.position`,
    );
    const hashes = new Map<string, Map<string, string>>();
    for (const { language, path, key, hash } of rows) {
      const file = fileKey(language, path);
      if (!hashes.has(file)) hashes.set(file, new Map());
      hashes.get(file)!.set(key, hash);
    }
    return hashes;
  }
}

/** The string with a file's server path and an `entryKey()`. */
const STRING_ID =
  "(SELECT s.id FROM strings s JOIN files f ON f.id = s.file_id WHERE f.path = ? AND s.key = ?)";

/** The paths of the texts in a parsed JSON file, such as `menu › play`; blank ones are left out. */
function textKeys(value: unknown, path = ""): string[] {
  if (typeof value === "string") return value.trim() === "" ? [] : [path];
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, child]) =>
    textKeys(child, path === "" ? key : `${path} › ${key}`),
  );
}

const fileKey = (language: string, file: string) => `${language}\n${file}`;

const defaultProvider: ProviderFactory = (apiKey, provider) =>
  provider === "anthropic" ? createAnthropicProvider({ apiKey }) : createGeminiProvider({ apiKey });

/** Loaded here, so that commands that talk to an instance never load the database driver. */
async function openDatabase() {
  const { emitWarning } = process;
  // Node 22 warns that SQLite is experimental, which nobody who runs the CLI can act on.
  process.emitWarning = () => {};
  try {
    const { DatabaseSync } = await import("node:sqlite");
    return sqlOnDatabase(new DatabaseSync(":memory:"));
  } catch {
    throw new CliError(EXIT.usage, "Working without an instance needs Node.js 22.13 or later.", {
      code: "unsupported_runtime",
      hint: `This is Node.js ${process.versions.node}, which has no node:sqlite module.`,
    });
  } finally {
    process.emitWarning = emitWarning;
  }
}

type StopSignal = "SIGINT" | "SIGTERM";

interface CaughtSignals {
  caught: Promise<StopSignal>;
  release(): void;
}

/**
 * Catches Ctrl-C and SIGTERM until `release()`, so that a command can save its work. One Ctrl-C
 * can arrive twice: from the terminal, and passed on by `npx`.
 */
function catchSignals(): CaughtSignals {
  let resolve: (signal: StopSignal) => void;
  const caught = new Promise<StopSignal>((done) => (resolve = done));
  const listener = (signal: NodeJS.Signals) => resolve(signal as StopSignal);
  process.on("SIGINT", listener);
  process.on("SIGTERM", listener);
  return {
    caught,
    release() {
      process.off("SIGINT", listener);
      process.off("SIGTERM", listener);
    },
  };
}

function interruption(signal: StopSignal): CliError {
  const exitCode = signal === "SIGINT" ? EXIT.interrupted : EXIT.terminated;
  return new CliError(exitCode, "Stopped before the end.", {
    code: "interrupted",
    hint: "Run quaso translate again to go on: it translates only what is missing.",
  });
}

/** The source files, read as the service reads them, by server path. */
function parseSources(project: Project, files: UploadRequest["files"]): Map<string, ParsedSource> {
  const { config } = project;
  const syntax = { ...DEFAULT_SYNTAX, ...config.settings?.syntax };
  const parsed = new Map<string, ParsedSource>();
  for (const file of files) {
    const pluralExclusions = (config.pluralExclusions ?? [])
      .filter((exclusion) => exclusion.file === file.path)
      .map((exclusion) => exclusion.key);
    parsed.set(file.path, readSource(file.content, { file: file.path, syntax, pluralExclusions }));
  }
  return parsed;
}

/**
 * Writes the rendered files where the config's `translation` pattern says, after checking
 * every path. A file whose bytes are the same is left alone; an empty one (a document with
 * nothing to write) is deleted.
 */
async function writeTranslations(
  project: Project,
  sources: Sources,
  files: readonly ExportFile[],
): Promise<{ written: WrittenFile[]; unchanged: number }> {
  const guard = new RealPathGuard(project, sources);
  const planned: { path: string; language: string; bytes: Uint8Array }[] = [];
  for (const file of files) {
    const path = translationPath(project, sources.byServer.get(file.path)!, file.language);
    checkOutputPath(project, sources, path, file.language);
    await guard.check(path, file.language);
    planned.push({ path, language: file.language, bytes: utf8(file.content) });
  }
  const written: WrittenFile[] = [];
  let unchanged = 0;
  for (const { path, language, bytes } of planned) {
    const absolute = absolutePath(project, path);
    const local = await readBytes(absolute);
    const nothingToWrite = bytes.length === 0;
    const same = nothingToWrite ? local === null : local !== null && sameBytes(local, bytes);
    if (same) {
      unchanged++;
      continue;
    }
    if (nothingToWrite) await removeFile(absolute);
    else await writeAtomic(absolute, bytes);
    const change = nothingToWrite ? "deleted" : local === null ? "created" : "updated";
    written.push({ path, language, change });
  }
  return { written, unchanged };
}

/** Runs a call to the service; its errors become the CLI's, as an instance's answers do. */
export async function served<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (!(error instanceof ServiceError)) throw error;
    throw apiError(error.status, JSON.stringify(error.toBody()), "", "");
  }
}
