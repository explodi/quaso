// SPDX-License-Identifier: MIT
/**
 * `quaso translate`: asks the LLM to translate the untranslated and outdated strings (and, with
 * `--retranslate`, the green ones again) of the config's languages or `--language`, in every
 * file or `--file`. Without an instance, the CLI does the work (`local.ts`); with one, it starts
 * a job there and waits for it, unless `--no-wait`. Strings that failed make the exit code 6.
 */
import {
  type CreateJobRequest,
  type CreateJobResult,
  isValidLanguageTag,
  type JobEstimate,
  type JobInfo,
} from "@quaso/core";
import { flag, option, values } from "../args.ts";
import { canonical, hasInstance } from "../config.ts";
import type { Command, Context } from "../context.ts";
import { CliError, EXIT, usageError } from "../errors.ts";
import { resolveFileArgs } from "../files.ts";
import { jobJson, localFailures, renderJob, waitForJob } from "../jobs.ts";
import { translateLocally } from "../local.ts";
import { count, type Output, table } from "../output.ts";

export const translate: Command = {
  name: "translate",
  summary: "Translate what is missing or outdated with an LLM",
  description: [
    "Asks the LLM for the strings of the config's languages (or --language) that have no " +
      "translation, or one made for older source text, in every file (or --file). Every answer " +
      "goes through the quality checks; the strings that fail are listed as " +
      "file › key (lang): reason, with exit code 6.",
    "Without an instance, set GEMINI_API_KEY or ANTHROPIC_API_KEY: the CLI asks the LLM itself, " +
      "reads the config's settings and the context files, and writes the translation files. " +
      "quaso.lock.json records the source text each translation was made for; commit it with " +
      "them. A string that fails keeps the translation it had. When you stop the command, or the " +
      "provider stops answering, finished translations are saved and the next run goes on.",
    "With an instance (QUASO_HOSTNAME, or hostname in the config), it starts a translation job " +
      "there and waits for it; quaso download then writes the files. Outdated proofread (blue) " +
      "strings are updated too, because proofreading holds only for the text it was made for. " +
      "Current proofread strings never change.",
  ],
  options: [
    {
      name: "language",
      type: "list",
      value: "<lang>",
      description: "Only these languages (repeatable, or a comma list); default: the config's",
    },
    {
      name: "file",
      type: "multiple",
      value: "<path>",
      description:
        "Only this source file: its path, or its path below the source folder, such as " +
        "common.json; repeatable",
    },
    {
      name: "retranslate",
      type: "boolean",
      description: "Also translate green (not proofread) strings again; blue ones never change",
    },
    {
      name: "qa",
      type: "boolean",
      description:
        "Also translate again the green strings that fail the quality checks, such as imported ones",
    },
    {
      name: "instruction",
      type: "string",
      value: "<text>",
      description: 'An instruction for this run, such as "Use the informal you"',
    },
    {
      name: "model",
      type: "string",
      value: "<name>",
      description: "The model for this run, such as gemini-flash-latest or claude-haiku-5-5",
    },
    {
      name: "no-wait",
      type: "boolean",
      description: "With an instance: start the job and exit, without waiting for it",
    },
    {
      name: "local",
      type: "boolean",
      description:
        "Translate without an instance and write the translation files, even when the " +
        "config names an instance",
    },
    {
      name: "dry-run",
      type: "boolean",
      description: "Count the strings and words, and estimate the requests and tokens",
    },
  ],
  exitCodes: [0, 1, 2, 3, 4, 5, 6, 130, 143],
  examples: [
    "quaso translate",
    "quaso translate --language de,fr --file common.json",
    "quaso translate --dry-run",
    'quaso translate --retranslate --instruction "Address the player informally"',
    "quaso translate --no-wait --json",
  ],
  async run(ctx: Context) {
    for (const tag of values(ctx.args, "language")) {
      if (!isValidLanguageTag(tag)) {
        throw usageError(`--language ${tag} isn't a valid BCP 47 language tag.`);
      }
    }
    const project = await ctx.project();
    const sources = await ctx.sources();
    const requested = [...new Set(values(ctx.args, "language").map(canonical))];
    for (const language of requested) {
      if (language === project.sourceLanguage) {
        throw usageError(`${language} is the source language: it isn't translated.`);
      }
    }
    const named = values(ctx.args, "file");
    const files = named.length > 0 ? resolveFileArgs(project, sources, ctx.cwd, named) : null;
    const dryRun = flag(ctx.args, "dry-run");
    const instruction = option(ctx.args, "instruction");
    const model = option(ctx.args, "model");
    if (flag(ctx.args, "local") || !hasInstance(ctx.env, project)) {
      if (flag(ctx.args, "no-wait")) {
        throw usageError("--no-wait needs an instance: without one, the CLI does the translating.");
      }
      const unlisted = requested.find((language) => !project.languages.includes(language));
      if (unlisted !== undefined) {
        throw usageError(`${project.configName} doesn't list the language ${unlisted}.`, {
          code: "unknown_language",
          hint: `Add it to "languages" first. The config has ${project.languages.join(", ")}.`,
        });
      }
      return translateLocally(ctx, project, sources, {
        languages: requested.length > 0 ? requested : project.languages,
        files,
        retranslate: flag(ctx.args, "retranslate"),
        qa: flag(ctx.args, "qa"),
        instruction: instruction?.trim() || undefined,
        model: model?.trim() || undefined,
        dryRun,
      });
    }
    const request: CreateJobRequest = {
      languages: requested.length > 0 ? requested : project.languages,
    };
    if (files !== null) request.files = files.map((file) => file.server);
    if (flag(ctx.args, "retranslate")) request.retranslate = true;
    if (flag(ctx.args, "qa")) request.qa = true;
    if (instruction !== undefined && instruction.trim() !== "") request.instruction = instruction;
    if (model !== undefined && model.trim() !== "") request.model = model.trim();
    if (dryRun) request.dryRun = true;

    const client = ctx.client(project);
    ctx.out.info(
      `${dryRun ? "Estimating" : "Starting"} the translation of ${request.languages!.join(
        ", ",
      )} on ${client.baseUrl}…`,
    );
    let created: CreateJobResult;
    try {
      created = await client.post<CreateJobResult>("/jobs", request, {
        retry: dryRun ? "safe" : "once",
      });
    } catch (error) {
      throw withHint(error, project.configName);
    }
    const server = client.baseUrl;
    if (created.estimate !== null) {
      const estimate = created.estimate;
      return {
        exitCode: EXIT.ok,
        json: { server, dryRun: true, estimate },
        render: (out) => renderEstimate(out, estimate),
      };
    }
    const job = created.job;
    if (flag(ctx.args, "no-wait")) {
      return {
        exitCode: EXIT.ok,
        json: { server, dryRun: false, waited: false, job, failures: [] },
        render: (out) => renderQueued(out, job),
      };
    }
    const waited = await waitForJob(
      client,
      job,
      ctx.out,
      (ms) => ctx.sleep(ms),
      (final) => localFailures(final, project, sources),
    );
    return {
      exitCode: waited.exitCode,
      json: { server, dryRun: false, waited: true, ...jobJson(waited) },
      render: (out) => renderJob(out, waited),
    };
  },
};

/** Adds what to do to the instance's refusals that people can fix. */
function withHint(error: unknown, configName: string): unknown {
  if (
    error instanceof CliError &&
    error.code === "bad_request" &&
    !error.hint &&
    /has no language/.test(error.message)
  ) {
    return new CliError(error.exitCode, error.message, {
      code: error.code,
      status: error.status,
      details: error.details,
      hint: `quaso upload adds the languages of ${configName} to the instance.`,
    });
  }
  return error;
}

export function renderEstimate(out: Output, estimate: JobEstimate): void {
  const { dim, yellow } = out.out;
  out.print(yellow("Dry run: nothing was translated."));
  const rows = estimate.languages.map((language) => [
    language.language,
    count(language.strings, "string"),
    count(language.words, "word"),
  ]);
  for (const line of table(rows, { right: [1, 2] })) out.print(`  ${line}`);
  out.print();
  if (estimate.strings === 0) {
    out.print("Nothing to translate: every string in scope is translated.");
    return;
  }
  out.print(
    `${count(estimate.strings, "string")} (${count(estimate.words, "word")}) in ${count(
      estimate.requests,
      "request",
    )}: about ${estimate.estimatedTokens.input.toLocaleString("en")} input and ${estimate.estimatedTokens.output.toLocaleString(
      "en",
    )} output tokens.`,
  );
  out.print(workSummary(estimate.work));
  out.print(dim("Thinking models use more tokens than this; retries add some too."));
}

/** "Of these: 3 untranslated, 2 outdated to update…", leaving out what is zero. */
function workSummary(work: JobEstimate["work"]): string {
  const parts: string[] = [];
  if (work.translate > 0) parts.push(`${work.translate} untranslated`);
  if (work.retranslate > 0) parts.push(`${work.retranslate} green to translate again`);
  if (work.update > 0) parts.push(`${work.update} outdated to update`);
  return `Of these: ${parts.join(", ")}.`;
}

function renderQueued(out: Output, job: JobInfo): void {
  if (job.status === "done") {
    out.print("Nothing to translate: every string in scope is translated.");
    return;
  }
  out.print(
    `Translation job ${job.id} is queued for ${count(job.progress.total, "string")}. ` +
      "The instance runs it; quaso status shows the result.",
  );
}
