// SPDX-License-Identifier: MIT
/**
 * `quaso translate` and `quaso status` without an instance: the same work and the same counts,
 * from the repository alone (`LocalInstance`).
 */
import { type JobInfo, type StatusResult } from "@quaso/core";
import { SYSTEM } from "@quaso/service";
import type { Project } from "./config.ts";
import type { CommandResult, Context } from "./context.ts";
import { type CliError, EXIT, type Problem } from "./errors.ts";
import type { SourceFile, Sources } from "./files.ts";
import { localFailures } from "./jobs.ts";
import { llmKeys, type ProviderKey, requireModelKey } from "./llm_keys.ts";
import { LocalInstance, type SavedFiles, served } from "./local_instance.ts";
import { count, formatProblem, type Output, sentenceFragment } from "./output.ts";
import { renderEstimate } from "./commands/translate.ts";

export interface LocalTranslation {
  /** Canonical tags, never the source language. */
  languages: string[];
  /** The source files to translate; null for all of them. */
  files: SourceFile[] | null;
  retranslate: boolean;
  qa: boolean;
  instruction?: string;
  model?: string;
  dryRun: boolean;
}

/** An estimate asks the LLM for nothing, so any key will do. */
const DRY_RUN_KEYS: ProviderKey[] = [{ provider: "gemini", key: "dry-run" }];

/** Translates the project's strings with the LLM and writes the translation files. */
export async function translateLocally(
  ctx: Context,
  project: Project,
  sources: Sources,
  options: LocalTranslation,
): Promise<CommandResult> {
  const keys = options.dryRun ? DRY_RUN_KEYS : llmKeys(ctx.env);
  const scope = { languages: options.languages, files: options.files ?? sources.files };
  const instance = await LocalInstance.open(ctx, project, sources, scope, keys);
  const { service } = instance;
  try {
    const { settings } = await served(() => service.getSettings(SYSTEM, {}));
    const model = options.model ?? settings.llm.model;
    if (!options.dryRun) requireModelKey(model, keys);

    const created = await served(() =>
      service.createJob(SYSTEM, {
        languages: options.languages,
        files: options.files?.map((file) => file.server),
        retranslate: options.retranslate || undefined,
        qa: options.qa || undefined,
        instruction: options.instruction,
        model: options.model,
        dryRun: options.dryRun || undefined,
      }),
    );
    if (created.estimate !== null) {
      const { estimate } = created;
      return {
        exitCode: EXIT.ok,
        json: { local: true, dryRun: true, estimate },
        render: (out) => renderEstimate(out, estimate),
      };
    }

    const { total } = created.job.progress;
    if (total > 0) {
      const languages = options.languages.join(", ");
      ctx.out.info(`Translating ${count(total, "string")} with ${model} (${languages})…`);
    }
    const { job, stopped } = await instance.run(created.job, model, (running) =>
      ctx.out.progress(progressLine(running)),
    );
    const { translated, reused = 0, failed } = job.progress;
    if (stopped !== null && translated + reused === 0) throw stopped;

    const saved = await instance.save({ translatedOnly: stopped !== null });
    const status = await served(() => service.getStatus(SYSTEM, {}));
    const result: LocalResult = {
      job,
      stopped,
      failures: localFailures(job, project, sources),
      failingChecks: status.languages.reduce((sum, language) => sum + language.qa, 0),
      ...saved,
    };
    const finished = job.status === "done" && failed === 0 && saved.keptEdits.length === 0;
    return {
      exitCode: stopped?.exitCode ?? (finished ? EXIT.ok : EXIT.refused),
      json: {
        local: true,
        dryRun: false,
        model,
        ...result,
        stopped: stopped && { code: stopped.code, message: stopped.message, hint: stopped.hint },
      },
      render: (out) => renderLocal(out, result),
    };
  } finally {
    instance.close();
  }
}

/** Progress per language from the repository alone, without an LLM key. */
export async function localStatus(
  ctx: Context,
  project: Project,
  sources: Sources,
): Promise<StatusResult> {
  const scope = { languages: project.languages, files: sources.files };
  const instance = await LocalInstance.open(ctx, project, sources, scope, []);
  try {
    return await served(() => instance.service.getStatus(SYSTEM, {}));
  } finally {
    instance.close();
  }
}

/** `40 of 120 strings (33%), 2 failed`. */
function progressLine(job: JobInfo): string {
  const { total, done, failed } = job.progress;
  const percent = Math.floor((done * 100) / total);
  const failures = failed > 0 ? `, ${failed} failed` : "";
  return `  ${done} of ${count(total, "string")} (${percent}%)${failures}`;
}

interface LocalResult extends SavedFiles {
  job: JobInfo;
  /** Why the run stopped early; what it had translated is saved. */
  stopped: CliError | null;
  failures: Problem[];
  /** Translations that were in the repository and fail the quality checks. */
  failingChecks: number;
}

function renderLocal(out: Output, result: LocalResult): void {
  const { bold, green, red, yellow } = out.out;
  const { job, stopped, failures, failingChecks, written, unchanged, keptEdits } = result;
  const { total, translated, reused = 0, failed } = job.progress;
  for (const file of written) {
    const colour = file.change === "deleted" ? red : green;
    out.print(`  ${colour(file.change.padEnd(8))} ${file.path}`);
  }
  if (total === 0) {
    out.print("Nothing to translate: every string in scope is translated.");
  } else {
    const parts = [green(`${translated} translated`)];
    if (reused > 0) parts.push(`${reused} reused`);
    if (stopped !== null) parts.push(yellow(`${total - translated - reused} left`));
    else if (failed > 0) parts.push(red(`${failed} failed`));
    const tokens = job.tokens.input + job.tokens.output + job.tokens.thinking;
    out.print(`${parts.join(", ")} (${tokens.toLocaleString("en")} tokens).`);
  }
  out.print(`Wrote ${count(written.length, "file")}, ${unchanged} unchanged.`);
  for (const path of keptEdits) {
    out.print(
      yellow(`Kept ${path}: it changed during the run. Run quaso translate again for its strings.`),
    );
  }
  if (failingChecks > 0) {
    out.print(
      yellow(
        `${count(failingChecks, "translation")} in your files ${failingChecks === 1 ? "fails" : "fail"} ` +
          "the quality checks: quaso translate --qa translates them again.",
      ),
    );
  }
  if (stopped !== null) return out.error(stopped);
  if (job.status !== "done") {
    out.print(yellow(`The translation ${job.status}: ${sentenceFragment(job.error ?? "")}`));
  }
  if (failures.length > 0) {
    out.print();
    out.print(bold(`Strings that failed (${failed}):`));
    for (const failure of failures) out.print(`  ${formatProblem(failure)}`);
  }
}
