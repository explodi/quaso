// SPDX-License-Identifier: MIT
/**
 * `quaso upload`: sends the source files unchanged, each with its
 * server path, and reports what was added, changed and removed. The server parses them, so
 * a parser fix never needs a new CLI.
 */
import {
  readSource,
  readTranslation,
  entryKey,
  formatKeyPath,
  isTranslatable,
  MAX_CONTEXT_LENGTH,
  type ImportResult,
  type JobInfo,
  type Rename,
  type UploadContextChange,
  type UploadRequest,
  type UploadResult,
} from "@quaso/core";
import { flag, values } from "../args.ts";
import { canonical, type Project } from "../config.ts";
import { type Command, type Context, localizeError } from "../context.ts";
import { CliError, EXIT, usageError } from "../errors.ts";
import {
  CONTEXT_FILE_SUFFIX,
  folderContextFiles,
  resolveFileArgs,
  translationPath,
  type SourceFile,
  type Sources,
} from "../files.ts";
import { readProjectText } from "../fs.ts";
import { LONG_TIMEOUT_MS } from "../http.ts";
import { jobJson, localFailures, renderJob, type WaitedJob, waitForJob } from "../jobs.ts";
import { commandLine, count, type Output, table } from "../output.ts";

/** How many keys each list shows in text mode; `--json` has them all. */
const MAX_LISTED = 25;

export const upload: Command = {
  name: "upload",
  summary: "Send the source files and report what was added, changed and removed",
  description: [
    "Reads every source file that quaso.config.json points to and sends it to the instance, " +
      "with the config's languages (the instance adds those it lacks), length limits and " +
      "plural exclusions. Files missing from a full upload are hidden on the instance, never " +
      "deleted; with --file, only the files named are compared.",
    "The config's settings and the context files go with the files: the instance stores each " +
      "setting the config gives, over the value set on the website. In a terminal, the CLI " +
      "first lists what the upload would replace there and asks; --yes skips the question.",
    "When a removed key and an added key have the same English, the output suggests a " +
      "rename and prints the command that moves the translations and their history.",
    "When the instance translates new and changed strings automatically, the upload queues " +
      "a translation job; --wait waits for it like quaso translate, and exits with code 6 " +
      "when strings failed.",
  ],
  options: [
    {
      name: "import-translations",
      type: "list",
      value: "<lang[:blue|green]>",
      description: "Import selected local translation files in this run (default: blue)",
    },
    {
      name: "dry-run",
      type: "boolean",
      description: "Compute and show the changes without saving them",
    },
    {
      name: "file",
      type: "multiple",
      value: "<path>",
      description:
        "Upload only this source file (a server path such as common.json, or a local path); " +
        "repeatable. Other files stay as they are",
    },
    {
      name: "rename",
      type: "multiple",
      value: "<old=new>",
      description:
        "Move a key's translations and history to its new name: old=new or " +
        "file:old=new; repeatable. Keys shared by several strings take #text, #plural, " +
        '#ordinal, or a JSON array key path such as ["a.b"]; a key with = in it is ' +
        'written as a JSON string, such as "x = y"',
    },
    {
      name: "wait",
      type: "boolean",
      description:
        "Wait for the automatic translation job the upload queues, if any, and " +
        "list the strings that failed (exit code 6)",
    },
    {
      name: "yes",
      type: "boolean",
      description:
        "Don't ask before replacing settings and contexts set on the website; " +
        "the CLI only asks in a terminal",
    },
  ],
  exitCodes: [0, 1, 2, 3, 4, 5, 6],
  examples: [
    "quaso upload",
    "quaso upload --dry-run",
    "quaso upload --file common.json",
    "quaso upload --rename menu.start=menu.play",
    "quaso upload --wait",
    "quaso upload --json",
  ],
  async run(ctx: Context) {
    const project = await ctx.project();
    const sources = await ctx.sources();
    const dryRun = flag(ctx.args, "dry-run");
    const named = values(ctx.args, "file");
    const selected =
      named.length > 0 ? resolveFileArgs(project, sources, ctx.cwd, named) : sources.files;
    const renames = values(ctx.args, "rename").map((value) =>
      parseRename(value, (file) => resolveFileArgs(project, sources, ctx.cwd, [file])[0].server),
    );
    const client = ctx.client(project);
    const files = await readUploadFiles(project, selected);
    const repository = await repositoryTranslations(project, selected, files);
    const importLanguages = new Map<string, { as: "blue" | "green"; overwrite: boolean }>();
    for (const tag of project.config.translationsInRepository ?? [])
      importLanguages.set(canonical(tag), { as: "blue", overwrite: true });
    for (const option of values(ctx.args, "import-translations")) {
      const [tag, colour = "blue", extra] = option.split(":");
      const language = canonical(tag);
      const invalid =
        !project.languages.includes(language) ||
        (colour !== "blue" && colour !== "green") ||
        extra !== undefined;
      if (invalid)
        throw usageError(
          `--import-translations ${option}: use a configured language with :blue or :green.`,
        );
      if (!importLanguages.has(language))
        importLanguages.set(language, { as: colour as "blue" | "green", overwrite: false });
    }
    const request = uploadRequest(project, files);
    if (named.length > 0) {
      request.partial = true;
      // The instance takes settings from a full upload only: see `planUploadSettings`.
      delete request.settings;
    }
    // Sent even when empty: it tells the instance that a context file missing here was deleted.
    request.folderContexts =
      named.length > 0 ? [] : await readFolderContexts(project, sources.files);
    if (dryRun) request.dryRun = true;
    if (renames.length > 0) request.renames = renames;

    ctx.out.info(
      `${dryRun ? "Comparing" : "Uploading"} ${count(files.length, "file")} ${
        dryRun ? "with" : "to"
      } ${client.baseUrl}…`,
    );
    const send = async (body: UploadRequest, retry: "safe" | "once" | "idempotent") => {
      try {
        const answer = await client.post<UploadResult>("/sources", body, {
          timeoutMs: LONG_TIMEOUT_MS,
          retry,
        });
        // An instance from before settings came with uploads reports none.
        return { ...answer, settings: answer.settings ?? [] };
      } catch (error) {
        throw uploadError(error, project, sources);
      }
    };
    const asks = ctx.confirm !== null && !dryRun && !flag(ctx.args, "yes");
    if (asks && mayOverwrite(request)) {
      const preview = await send({ ...request, dryRun: true }, "safe");
      await confirmOverwrites(ctx, preview, sources, client.baseUrl);
    }
    const result = await send(
      request,
      dryRun ? "safe" : renames.length > 0 ? "once" : "idempotent",
    );
    const localTranslations = localTranslationReport(repository, result);
    const imports: (
      | ImportResult
      | { language: string; as: string; dryRun: true; files: string[] }
    )[] = [];
    for (const [language, options] of importLanguages) {
      const local = repository.filter((file) => file.language === language);
      if (local.length === 0) continue;
      if (dryRun) {
        imports.push({
          language,
          as: options.as,
          dryRun: true,
          files: local.map((file) => file.path),
        });
        continue;
      }
      imports.push(
        await client.post<ImportResult>(
          "/imports",
          {
            language,
            as: options.as,
            overwrite: options.overwrite,
            keepIdentical: options.overwrite,
            files: local.map(({ path, content }) => ({ path, content })),
          },
          { timeoutMs: LONG_TIMEOUT_MS, retry: "idempotent" },
        ),
      );
    }
    const wait = flag(ctx.args, "wait");
    const json = uploadJson(result, sources);
    let waited: WaitedJob | null = null;
    if (wait && result.job !== null && !result.dryRun) {
      const first = await client.get<JobInfo>(`/jobs/${result.job.id}`);
      waited = await waitForJob(
        client,
        first,
        ctx.out,
        (ms) => ctx.sleep(ms),
        (job) => localFailures(job, project, sources),
      );
    }
    return {
      exitCode: imports.some((result) => "refused" in result && result.refused.length > 0)
        ? EXIT.refused
        : (waited?.exitCode ?? EXIT.ok),
      json: {
        server: client.baseUrl,
        ...json,
        localTranslations,
        imports,
        wait: wait ? (waited ? jobJson(waited) : { job: null, note: waitNote(result) }) : undefined,
      },
      render: (out) => {
        renderUpload(out, result, sources, wait);
        renderLocalTranslations(
          out,
          localTranslations.filter((report) => !importLanguages.has(report.language)),
          project.languages,
        );
        for (const imported of imports) {
          if ("imported" in imported) {
            out.print(
              `Imported ${imported.imported} ${imported.language} translations; ${imported.refused.length} refused.`,
            );
            for (const refusal of imported.refused)
              for (const check of refusal.checks)
                out.print(
                  `  ${refusal.language} ${refusal.file} › ${refusal.key}: ${check.message}`,
                );
          } else
            out.print(
              `Would import ${imported.language} as ${imported.as} from ${imported.files.length} files.`,
            );
        }
        if (waited) {
          out.print();
          renderJob(out, waited);
        }
      },
    };
  },
};

/** Whether the upload carries anything that can replace what someone set on the website. */
function mayOverwrite(request: UploadRequest): boolean {
  const hasFileContext = request.files.some((file) => file.context !== undefined);
  const hasFolderContext = (request.folderContexts ?? []).length > 0;
  return request.settings !== undefined || hasFileContext || hasFolderContext;
}

/**
 * Lists the settings and website-edited contexts the upload would replace, from its dry run,
 * and asks whether to go on. Throws when the answer is no; returns at once when the upload
 * replaces nothing.
 */
async function confirmOverwrites(
  ctx: Context,
  preview: UploadResult,
  sources: Sources,
  server: string,
): Promise<void> {
  const contexts = preview.contexts.filter((context) => context.overwritesEdit === true);
  if (preview.settings.length === 0 && contexts.length === 0) return;
  if (preview.settings.length > 0) {
    ctx.out.info(`Settings this upload replaces on ${server}: ${preview.settings.join(", ")}`);
  }
  if (contexts.length > 0) {
    const names = contexts.map((context) => contextName(context, sources));
    ctx.out.info(`Contexts edited on the website that it replaces: ${names.join(", ")}`);
  }
  const confirmed = await ctx.confirm!("Replace them with the repository's?");
  if (confirmed) return;
  throw usageError("Upload cancelled: nothing was saved.", {
    code: "cancelled",
    hint: "To keep a value set on the website, copy it into the repository, or remove it there.",
  });
}

/**
 * The source files as an upload sends them: each with its server path and, for JSON, its
 * `.descriptions.json` sidecar. Files that aren't valid UTF-8 are reported together.
 */
export async function readUploadFiles(
  project: Project,
  selected: SourceFile[],
): Promise<UploadRequest["files"]> {
  const files: UploadRequest["files"] = [];
  const invalid: CliError[] = [];
  for (const source of selected) {
    try {
      const content = await readProjectText(project, source.local);
      if (content === null) {
        throw usageError(`${source.local} disappeared while the upload was being prepared.`);
      }
      // Only JSON files have a `.descriptions.json` sidecar: a document is its own context.
      const descriptions = source.local.endsWith(".json")
        ? await readProjectText(project, source.local.replace(/\.json$/, ".descriptions.json"))
        : null;
      const context = await readContextFile(project, `${source.local}${CONTEXT_FILE_SUFFIX}`);
      files.push({
        path: source.server,
        repoPath: source.local,
        content,
        ...(descriptions === null ? {} : { descriptions }),
        ...(context === null ? {} : { context }),
      });
    } catch (error) {
      if (error instanceof CliError && error.exitCode === EXIT.invalidSource) invalid.push(error);
      else throw error;
    }
  }
  if (invalid.length > 0) {
    throw new CliError(
      EXIT.invalidSource,
      `${count(invalid.length, "source file")} can't be read.`,
      {
        code: "invalid_source",
        details: invalid.flatMap((error) => error.details),
      },
    );
  }
  return files;
}

/** A context file's text without the whitespace editors leave around it; null if it has none. */
async function readContextFile(project: Project, path: string): Promise<string | null> {
  const text = await readProjectText(project, path);
  const context = text?.trim() ?? "";
  if (context === "") return null;
  if (context.length > MAX_CONTEXT_LENGTH) {
    throw usageError(
      `${path} has ${context.length.toLocaleString("en")} characters; a context can have at most ` +
        `${MAX_CONTEXT_LENGTH.toLocaleString("en")}.`,
    );
  }
  return context;
}

/** The context files of the folders that hold these source files. */
export async function readFolderContexts(
  project: Project,
  files: SourceFile[],
): Promise<NonNullable<UploadRequest["folderContexts"]>> {
  const byFolder = new Map<string, { local: string; context: string }>();
  for (const { local, server } of folderContextFiles(project, files)) {
    const context = await readContextFile(project, local);
    if (context === null) continue;
    const other = byFolder.get(server);
    if (other !== undefined) {
      const folder = server === "" ? "the top folder" : `folder ${server}`;
      throw usageError(`${other.local} and ${local} both describe ${folder} on the instance.`, {
        hint: `Keep one of them, or set "folder" on their entries of ${project.configName}.`,
      });
    }
    byFolder.set(server, { local, context });
  }
  return [...byFolder].map(([path, { context }]) => ({ path, context }));
}

/** A full upload of these files, with the config's languages, limits, exclusions and settings. */
export function uploadRequest(project: Project, files: UploadRequest["files"]): UploadRequest {
  const { config } = project;
  const request: UploadRequest = {
    files,
    sourceLanguage: config.sourceLanguage,
    languages: config.languages,
  };
  if (config.limits) request.limits = config.limits;
  if (config.pluralExclusions) request.pluralExclusions = config.pluralExclusions;
  if (config.arguments) request.arguments = config.arguments;
  if (config.descriptionSuffix) request.descriptionSuffix = config.descriptionSuffix;
  if (config.settings) request.settings = config.settings;
  return request;
}

/** The upload's error with local paths, and a clearer message for invalid source files. */
export function uploadError(error: unknown, project: Project, sources: Sources): unknown {
  const localized = localizeError(error, (file) => sources.byServer.get(file)?.local, {
    configName: project.configName,
  });
  if (localized instanceof CliError && localized.code === "invalid_source") {
    const files = new Set(localized.details.map((detail) => detail.file));
    return new CliError(
      EXIT.invalidSource,
      `${count(Math.max(files.size, 1), "source file")} can't be read.`,
      { code: "invalid_source", status: localized.status, details: localized.details },
    );
  }
  return localized;
}

/**
 * Parses `--rename`: `old=new` or `file:old=new`. A key may be a JSON array key path
 * (`["a.b"]`, then maybe `#plural`), or a JSON string (`"x = y"`) for a displayed key with
 * `=` in it; both may contain `=` and `:`. `resolveFile` turns a file argument into its
 * server path.
 */
export function parseRename(value: string, resolveFile: (file: string) => string): Rename {
  const invalid = () =>
    usageError(`--rename ${value} isn't old=new or file:old=new.`, {
      hint: "For example: --rename menu.start=menu.play, or --rename 'common.json:[\"a.b\"]=c'",
    });
  let rest = value;
  let file: string | undefined;
  const prefix = /^([^:=[\]"]+\.json):/.exec(value);
  if (prefix) {
    file = resolveFile(prefix[1]);
    rest = value.slice(prefix[0].length);
  }
  const quoted = quotedKeyEnd(rest);
  let from: string;
  let to: string;
  if (quoted !== -1) {
    if (rest[quoted + 1] !== "=") throw invalid();
    from = rest.slice(0, quoted + 1);
    to = rest.slice(quoted + 2);
  } else {
    const equals = rest.indexOf("=");
    if (equals === -1) throw invalid();
    from = rest.slice(0, equals);
    to = rest.slice(equals + 1);
  }
  from = checkRenameKey(from, invalid);
  to = checkRenameKey(to, invalid);
  return file === undefined ? { from, to } : { file, from, to };
}

const KIND_SUFFIX = /^#(text|plural|ordinal)$/;

/**
 * Where a key written as JSON at the start of `text` ends: a JSON array key path with an
 * optional kind (`["a.b"]#plural`), or a JSON string (`"x = y"`). -1 when it isn't one.
 */
function quotedKeyEnd(text: string): number {
  if (text.startsWith('"')) return jsonStringEnd(text);
  if (!text.startsWith("[")) return -1;
  const end = jsonArrayEnd(text);
  if (end === -1) return -1;
  const kind = /^#(text|plural|ordinal)/.exec(text.slice(end + 1));
  return kind ? end + kind[0].length : end;
}

/** A key of `--rename` as the instance takes it: a JSON string decoded; others checked. */
function checkRenameKey(key: string, invalid: () => Error): string {
  if (key === "") throw invalid();
  if (key.startsWith('"')) {
    let decoded: unknown;
    try {
      decoded = JSON.parse(key);
    } catch {
      throw usageError(`--rename: ${key} isn't a valid JSON string.`);
    }
    if (typeof decoded !== "string" || decoded === "") throw invalid();
    return decoded;
  }
  if (key.startsWith("[")) {
    const end = jsonArrayEnd(key);
    const path = end === -1 ? key : key.slice(0, end + 1);
    const kind = end === -1 ? "" : key.slice(end + 1);
    let parsed: unknown;
    try {
      parsed = JSON.parse(path);
    } catch {
      throw usageError(`--rename: ${key} isn't a valid JSON array key path.`);
    }
    if (
      !Array.isArray(parsed) ||
      parsed.length === 0 ||
      !parsed.every((part) => typeof part === "string" || Number.isInteger(part)) ||
      (kind !== "" && !KIND_SUFFIX.test(kind))
    ) {
      throw usageError(`--rename: ${key} must be a JSON array of keys, such as ["a.b", "c"].`);
    }
  }
  return key;
}

/** The index of the `"` that ends the JSON string at the start of `text`, or -1. */
function jsonStringEnd(text: string): number {
  for (let index = 1; index < text.length; index++) {
    if (text[index] === "\\") index++;
    else if (text[index] === '"') return index;
  }
  return -1;
}

/** The index of the `]` that ends the JSON array at the start of `text`, or -1. */
function jsonArrayEnd(text: string): number {
  let depth = 0;
  let inString = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (inString) {
      if (char === "\\") index++;
      else if (char === '"') inString = false;
    } else if (char === '"') {
      inString = true;
    } else if (char === "[") {
      depth++;
    } else if (char === "]") {
      depth--;
      if (depth === 0) return index;
    }
  }
  return -1;
}

/**
 * The command that applies rename suggestions, quoted for the shell. A displayed key that
 * `parseRename` would read otherwise (with `=`, or starting with `"`) is written as a
 * JSON string, so that every suggestion reads back as it was made.
 */
export function renameCommand(
  ...suggestions: { file: string; from: string; to: string }[]
): string {
  const key = (text: string, first: boolean) =>
    text.startsWith('"') || (first && text.includes("=") && quotedKeyEnd(text) === -1)
      ? JSON.stringify(text)
      : text;
  return commandLine([
    "quaso",
    "upload",
    ...suggestions.flatMap((suggestion) => [
      "--rename",
      `${suggestion.file}:${key(suggestion.from, true)}=${key(suggestion.to, false)}`,
    ]),
  ]);
}

function localOf(sources: Sources, file: string): string {
  return sources.byServer.get(file)?.local ?? file;
}

/** What a context describes, for people: a local file, a folder, or all files. */
function contextName(context: UploadContextChange, sources: Sources): string {
  if (context.target === "file") return localOf(sources, context.path);
  return context.path === "" ? "all files" : `folder ${context.path}`;
}

function uploadJson(result: UploadResult, sources: Sources) {
  return {
    ...result,
    files: result.files.map((file) => ({ ...file, localPath: localOf(sources, file.path) })),
    renameSuggestions: result.renameSuggestions.map((suggestion) => ({
      ...suggestion,
      command: renameCommand(suggestion),
    })),
    /** One command that applies every rename suggestion. */
    renameCommand:
      result.renameSuggestions.length > 0 ? renameCommand(...result.renameSuggestions) : null,
  };
}

function waitNote(result: UploadResult): string {
  return result.dryRun
    ? "A dry run queues no translation job, so there was nothing to wait for."
    : "The upload queued no automatic translation job, so there was nothing to wait for.";
}

function renderUpload(out: Output, result: UploadResult, sources: Sources, wait: boolean): void {
  const { bold, dim, green, yellow, red, cyan } = out.out;
  if (result.dryRun) out.print(yellow("Dry run: nothing was saved."));

  const rows = result.files.map((file) => {
    const counts = [
      file.added > 0 ? green(`${file.added} added`) : "",
      file.changed > 0 ? yellow(`${file.changed} changed`) : "",
      file.removed > 0 ? red(`${file.removed} removed`) : "",
      file.restored > 0 ? `${file.restored} restored` : "",
      file.moved > 0 ? dim(`${file.moved} moved`) : "",
    ]
      .filter(Boolean)
      .join(", ");
    return [
      localOf(sources, file.path),
      file.status === "unchanged" ? dim(file.status) : file.status,
      counts,
    ];
  });
  for (const line of table(rows)) out.print(`  ${line}`.trimEnd());

  // The keys of new files aren't listed one by one: the table above counts them.
  const newFiles = new Set(
    result.files.filter((file) => file.status === "new").map((file) => file.path),
  );
  const list = (title: string, keys: { file: string; key: string }[], style = (s: string) => s) => {
    const shown = keys.filter((ref) => !newFiles.has(ref.file));
    if (shown.length === 0) return;
    out.print();
    out.print(bold(`${title}: ${shown.length}`));
    for (const ref of shown.slice(0, MAX_LISTED)) {
      out.print(`  ${style(`${localOf(sources, ref.file)} › ${ref.key}`)}`);
    }
    if (shown.length > MAX_LISTED) {
      out.print(dim(`  … and ${shown.length - MAX_LISTED} more (--json lists them all)`));
    }
  };
  list("Added", result.added, green);
  list("Changed", result.changed, yellow);
  list("Removed (hidden on the instance, with their translations)", result.removed, red);
  list("Restored", result.restored);
  if (result.renamed.length > 0) {
    out.print();
    out.print(bold(`Renamed (${result.renamed.length}):`));
    for (const rename of result.renamed) {
      out.print(`  ${localOf(sources, rename.file)} › ${rename.from} → ${rename.to}`);
    }
  }
  if (result.hiddenFiles.length > 0) {
    out.print();
    out.print(
      bold(
        `Files hidden on the instance, because this upload doesn't have them (${result.hiddenFiles.length}):`,
      ),
    );
    for (const file of result.hiddenFiles) out.print(`  ${file}`);
  }
  if (result.languagesAdded.length > 0) {
    out.print();
    out.print(`Languages added on the instance: ${result.languagesAdded.join(", ")}`);
  }
  if (result.contexts.length > 0) {
    out.print();
    out.print(bold(`Context from context files (${result.contexts.length}):`));
    for (const context of result.contexts) {
      out.print(`  ${contextName(context, sources)}: ${context.change}`);
    }
  }
  if (result.settings.length > 0) {
    out.print();
    out.print(bold(`Settings from the config (${result.settings.length}):`));
    for (const setting of result.settings) out.print(`  ${setting}`);
  }
  if (result.renameSuggestions.length > 0) {
    out.print();
    out.print(bold("Possible renames (a removed key and an added key with the same English):"));
    for (const suggestion of result.renameSuggestions) {
      out.print(`  ${localOf(sources, suggestion.file)} › ${suggestion.from} → ${suggestion.to}`);
      out.print(`    ${cyan(renameCommand(suggestion))}`);
    }
    if (result.renameSuggestions.length > 1) {
      out.print("  All of them:");
      out.print(`    ${cyan(renameCommand(...result.renameSuggestions))}`);
    }
  }
  if (result.warnings.length > 0) {
    out.print();
    out.print(yellow(`Warnings (${result.warnings.length}):`));
    for (const warning of result.warnings) out.print(`  ${warning}`);
  }
  out.print();
  if (result.dryRun) {
    const changes =
      result.files.some((file) => file.status !== "unchanged") ||
      result.hiddenFiles.length > 0 ||
      result.languagesAdded.length > 0 ||
      result.contexts.length > 0 ||
      result.settings.length > 0 ||
      result.renamed.length > 0;
    out.print(
      changes
        ? `${count(result.files.length, "file")} compared; run without --dry-run to save.`
        : "Nothing would change: the instance already has these files.",
    );
  } else if (result.uploadId === null) {
    out.print("Nothing changed: the instance already has these files.");
  } else {
    out.print(`${count(result.files.length, "file")} uploaded (revision ${result.revision}).`);
  }
  if (result.job !== null && !wait) {
    out.print(`Translation job ${result.job.id} is queued for the added and changed strings.`);
  }
  if (wait && (result.job === null || result.dryRun)) out.print(waitNote(result));
}

type RepositoryFile = { language: string; path: string; content: string; keys: string[] };
async function repositoryTranslations(
  project: Project,
  selected: SourceFile[],
  sources: UploadRequest["files"],
): Promise<RepositoryFile[]> {
  const files: RepositoryFile[] = [];
  for (const source of selected) {
    const content = sources.find((file) => file.path === source.server)!.content;
    for (const language of project.languages) {
      const path = translationPath(project, source, language);
      const translation = await readProjectText(project, path);
      if (translation === null) continue;
      let entries;
      let read;
      try {
        entries = readSource(content, { file: source.local }).entries;
        read = readTranslation(translation, entries, { language, file: path });
      } catch (error) {
        throw new CliError(
          EXIT.invalidSource,
          `Can't inspect ${path}: ${(error as Error).message}`,
          {
            code: "invalid_source",
            details: [{ file: path, language, message: (error as Error).message }],
          },
        );
      }
      const keys = entries
        .filter(
          (entry) =>
            isTranslatable(entry.kind) && read.values.has(entryKey(entry.kind, entry.keyPath)),
        )
        .map((entry) => formatKeyPath(entry.keyPath));
      files.push({ language, path: source.server, content: translation, keys });
    }
  }
  return files;
}
type LocalTranslations = {
  language: string;
  /** New or restored strings: their local values are fresh translations. */
  new: number;
  newFiles: string[];
  /** Strings whose source text changed: their local values translate the previous text. */
  changed: number;
  changedFiles: string[];
};

function localTranslationReport(files: RepositoryFile[], upload: UploadResult) {
  const refKey = (file: string, key: string) => JSON.stringify([file, key]);
  const fresh = new Set(
    [...upload.added, ...upload.restored].map((ref) => refKey(ref.file, ref.key)),
  );
  const changed = new Set(upload.changed.map((ref) => refKey(ref.file, ref.key)));
  const reports = new Map<string, LocalTranslations>();
  for (const file of files) {
    const freshCount = file.keys.filter((key) => fresh.has(refKey(file.path, key))).length;
    const changedCount = file.keys.filter((key) => changed.has(refKey(file.path, key))).length;
    if (freshCount === 0 && changedCount === 0) continue;
    const report = reports.get(file.language) ?? {
      language: file.language,
      new: 0,
      newFiles: [],
      changed: 0,
      changedFiles: [],
    };
    report.new += freshCount;
    report.changed += changedCount;
    if (freshCount > 0) report.newFiles.push(file.path);
    if (changedCount > 0) report.changedFiles.push(file.path);
    reports.set(file.language, report);
  }
  return [...reports.values()];
}

/**
 * Explain local translations of uploaded strings, one line per group of languages with the same
 * count. A changed string's local value still translates its previous source text, so it is
 * worded as a warning instead of an invitation to import.
 */
function renderLocalTranslations(
  out: Output,
  reports: LocalTranslations[],
  projectLanguages: string[],
) {
  const fresh = reports.filter((report) => report.new > 0);
  if (fresh.length > 0) {
    for (const [strings, languages] of groupByCount(fresh, (report) => report.new))
      out.print(
        `${count(strings, "new string")} already ${strings === 1 ? "has" : "have"} translations in repository files (${languages.join(", ")}).`,
      );
    out.print(
      `Import them: ${importCommand(fresh, (report) => report.newFiles, projectLanguages)}`,
    );
  }
  const stale = reports.filter((report) => report.changed > 0);
  if (stale.length > 0) {
    for (const [strings, languages] of groupByCount(stale, (report) => report.changed))
      out.print(
        `${count(strings, "changed string")} still ${strings === 1 ? "has its" : "have their"} previous translations in repository files (${languages.join(", ")}).`,
      );
    out.print(
      "Those translate the old source text, so they weren't imported: the strings need translating again.",
    );
    out.print(
      `If you updated them along with the source, import them: ${importCommand(stale, (report) => report.changedFiles, projectLanguages)}`,
    );
  }
}

function groupByCount(
  reports: LocalTranslations[],
  strings: (report: LocalTranslations) => number,
): Map<number, string[]> {
  const groups = new Map<number, string[]>();
  for (const report of reports) {
    const languages = groups.get(strings(report)) ?? [];
    languages.push(report.language);
    groups.set(strings(report), languages);
  }
  return groups;
}

function importCommand(
  reports: LocalTranslations[],
  files: (report: LocalTranslations) => string[],
  projectLanguages: string[],
): string {
  const languages = reports.map((report) => report.language);
  // Without --language, import takes every configured language.
  const everyLanguage = projectLanguages.every((language) => languages.includes(language));
  const languageArgs = everyLanguage
    ? []
    : languages.flatMap((language) => ["--language", language]);
  const paths = [...new Set(reports.flatMap(files))];
  return commandLine([
    "quaso",
    "import",
    // Green: only a person can say that these translations are proofread.
    "--as",
    "green",
    ...languageArgs,
    ...paths.flatMap((path) => ["--file", path]),
  ]);
}
