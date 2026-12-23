// SPDX-License-Identifier: MIT
/**
 * `quaso status`: progress per language, as a table or JSON.
 * `--fail-on` exits with code 7 when a string of the config's languages is untranslated,
 * outdated or not yet proofread, so CI can hold a release back.
 */
import { isValidLanguageTag, type StatusResult } from "@quaso/core";
import { flag, values } from "../args.ts";
import { canonical, hasInstance } from "../config.ts";
import type { Command, Context } from "../context.ts";
import { EXIT, usageError } from "../errors.ts";
import { localStatus } from "../local.ts";
import { count, type Output, table } from "../output.ts";

export const FAIL_ON = ["untranslated", "outdated", "green"] as const;
export type FailOn = (typeof FAIL_ON)[number];

export interface FailOnHit {
  language: string;
  state: FailOn;
  /** Strings in that state; for a language the instance lacks, every string. */
  count: number;
}

export const status: Command = {
  name: "status",
  summary: "Show progress per language: untranslated, green, blue, outdated, pending, QA",
  description: [
    "Shows, for every language, how many strings are untranslated, translated but not " +
      "proofread (green), proofread (blue), outdated (made for older source text), waiting for " +
      "review (pending) and failing the quality checks (QA), and the translated and proofread " +
      "share of the words. An outdated string is also green or blue.",
    "Without an instance (no QUASO_HOSTNAME and no hostname in the config, or with --local), " +
      "it counts the translation files and quaso.lock.json, and needs no key. Every translation " +
      "is then green, because people proofread on an instance.",
    "--fail-on makes it exit with code 7 when a string of the config's languages (or of " +
      "--language) is in one of the given states. green means translated but not yet " +
      "proofread.",
  ],
  options: [
    {
      name: "language",
      type: "list",
      value: "<lang>",
      description: "Only these languages (repeatable, or a comma list)",
    },
    {
      name: "fail-on",
      type: "list",
      value: "<state>",
      choices: FAIL_ON,
      description:
        "Exit with code 7 when a string is untranslated, outdated or green " +
        "(not proofread); repeatable, or a comma list",
    },
    {
      name: "local",
      type: "boolean",
      description: "Count the translation files, even when the config names an instance",
    },
  ],
  exitCodes: [0, 1, 2, 3, 4, 5, 7],
  examples: [
    "quaso status",
    "quaso status --language de,fr",
    "quaso status --fail-on untranslated,outdated",
    "quaso status --json",
  ],
  async run(ctx: Context) {
    const project = await ctx.project();
    for (const tag of values(ctx.args, "language")) {
      if (!isValidLanguageTag(tag)) {
        throw usageError(`--language ${tag} isn't a valid BCP 47 language tag.`);
      }
    }
    const requested = [...new Set(values(ctx.args, "language").map(canonical))];
    const failOn = values(ctx.args, "fail-on") as FailOn[];
    const local = flag(ctx.args, "local") || !hasInstance(ctx.env, project);
    const client = local ? null : ctx.client(project);
    // Every language, whatever --language says: one or several are handled the same way.
    const status =
      client === null
        ? await localStatus(ctx, project, await ctx.sources())
        : await client.get<StatusResult>("/status");

    const available = new Set(status.languages.map((language) => language.tag));
    const configured = new Set(project.languages);
    for (const language of requested) {
      if (language === canonical(status.sourceLanguage)) {
        throw usageError(`${language} is the source language, which has no progress.`);
      }
      // A config language the instance lacks is counted below (every string untranslated).
      if (!available.has(language) && !configured.has(language)) {
        const has = [...available].join(", ") || "none";
        throw usageError(
          local
            ? `${project.configName} doesn't list the language ${language}.`
            : `The instance has no language ${language}, and ${project.configName} doesn't list it.`,
          {
            code: "unknown_language",
            hint: local ? `Its languages are ${has}.` : `The instance has ${has}.`,
          },
        );
      }
    }
    const shown =
      requested.length > 0
        ? status.languages.filter((language) => requested.includes(language.tag))
        : status.languages;
    const counted = requested.length > 0 ? requested : project.languages;
    const missing = counted.filter((language) => !available.has(language));
    for (const language of missing) {
      ctx.out.warn(
        `${language} is in ${project.configName} but not on the instance yet; quaso upload adds it.`,
      );
    }

    const strings = status.languages[0]?.strings ?? 0;
    const hits: FailOnHit[] = [];
    for (const state of FAIL_ON.filter((state) => failOn.includes(state))) {
      for (const tag of counted) {
        const language = status.languages.find((entry) => entry.tag === tag);
        const found = language ? language[state] : state === "untranslated" ? strings : 0;
        if (found > 0) hits.push({ language: tag, state, count: found });
      }
    }
    const exitCode = hits.length > 0 ? EXIT.failOn : EXIT.ok;
    const json = {
      ...(client === null ? { local: true } : { server: client.baseUrl }),
      revision: local ? null : status.revision,
      sourceLanguage: status.sourceLanguage,
      languages: shown.map((language) => ({ ...language, inConfig: configured.has(language.tag) })),
      missing,
      failOn: failOn.length > 0 ? { states: failOn, met: hits.length > 0, hits } : null,
    };
    return {
      exitCode,
      json,
      render: (out: Output) => renderStatus(out, json, failOn),
    };
  },
};

function renderStatus(
  out: Output,
  result: {
    sourceLanguage: string;
    languages: (StatusResult["languages"][number] & { inConfig: boolean })[];
    missing: string[];
    failOn: { met: boolean; hits: FailOnHit[] } | null;
  },
  failOn: FailOn[],
): void {
  const { bold, dim, green, blue, red, yellow } = out.out;
  const first = result.languages[0];
  if (first) {
    out.print(
      `${count(first.strings, "string")}, ${count(first.words, "word")} ` +
        `(source language: ${result.sourceLanguage})`,
    );
    out.print();
  }
  if (result.languages.length === 0) {
    out.print(
      result.missing.length > 0
        ? `The instance doesn't have ${result.missing.join(", ")} yet: quaso upload adds ` +
            `${result.missing.length === 1 ? "it" : "them"}.`
        : "The instance has no languages yet: quaso upload adds the config's.",
    );
  } else {
    const number = (value: number, style: (text: string) => string) =>
      value > 0 ? style(String(value)) : dim("0");
    const rows = [
      [
        "Language",
        "Untranslated",
        "Green",
        "Blue",
        "Outdated",
        "Pending",
        "QA",
        "Translated • Proofread",
      ].map(bold),
      ...result.languages.map((language) => [
        `${language.tag.padEnd(6)} ${language.name}${language.inConfig ? "" : dim(" *")}`,
        number(language.untranslated, red),
        number(language.green, green),
        number(language.blue, blue),
        number(language.outdated, yellow),
        number(language.pending, (text) => text),
        number(language.qa, red),
        `${language.translatedPercent}% • ${language.proofreadPercent}%`,
      ]),
    ];
    for (const line of table(rows, { right: [1, 2, 3, 4, 5, 6] })) out.print(line);
    if (result.languages.some((language) => !language.inConfig)) {
      out.print(dim("* not in quaso.config.json: --fail-on leaves it out"));
    }
  }
  if (result.failOn) {
    out.print();
    if (result.failOn.met) {
      const list = result.failOn.hits.map((hit) => `${hit.language}: ${hit.count} ${hit.state}`);
      out.print(red(`--fail-on ${failOn.join(",")}: met (${list.join(", ")})`));
    } else {
      out.print(green(`--fail-on ${failOn.join(",")}: not met`));
    }
  }
}
