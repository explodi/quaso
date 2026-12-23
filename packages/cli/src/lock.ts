// SPDX-License-Identifier: MIT
/**
 * `quaso.lock.json`: what `quaso translate` remembers between runs without an instance. For
 * each value in a translation file, it keeps `<source hash>:<value hash>`. The source hash is
 * of the text the translation was made for: the next run then knows which translations to make
 * again because their source text changed, and that a value equal to the source text is a
 * translation. Source text written in place of a missing translation has `untranslated` there.
 * The value hash tells a value that someone changed since, which is never replaced.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  entryKey,
  entryValue,
  hashValue,
  type PluralForms,
  type SourceEntry,
  type TextValue,
} from "@quaso/core";
import type { Project } from "./config.ts";
import { usageError } from "./errors.ts";
import { utf8, writeAtomic } from "./fs.ts";

export const LOCK_FILE = "quaso.lock.json";

/** Enough of a SHA-256 to tell a changed text, and short enough to commit. */
const HASH_LENGTH = 16;

const UNTRANSLATED = "untranslated";

/** The hashes by language, then by the file's server path, then by `entryKey()`. */
type Translations = Record<string, Record<string, Record<string, string>>>;

export class Lock {
  readonly #path: string;
  #translations: Translations;

  private constructor(path: string, translations: Translations) {
    this.#path = path;
    this.#translations = translations;
  }

  /** The project's lock; an empty one when the project has none yet. */
  static async load(project: Project): Promise<Lock> {
    const path = join(project.dir, LOCK_FILE);
    let text: string;
    try {
      text = await readFile(path, "utf8");
    } catch (error) {
      if ((error as { code?: string }).code === "ENOENT") return new Lock(path, {});
      throw error;
    }
    try {
      const lock = JSON.parse(text);
      if (lock.version !== 1 || !isRecord(lock.translations)) throw new Error();
      return new Lock(path, lock.translations);
    } catch {
      throw usageError(`Can't read ${LOCK_FILE}: it isn't a lock file this version wrote.`, {
        hint:
          "Restore it from Git. If you delete it instead, run quaso translate --retranslate: " +
          "without the file, a translation of older source text looks current.",
      });
    }
  }

  /**
   * Reads a translation file's values against the lock, by `entryKey()`. `standIns` are source
   * text written in place of a missing translation: a value that only repeats the source, unless
   * the lock knows it as a translation, or one the lock recorded as a stand-in. `outdated`
   * translations were made for an older source text, given as its hash. Every other value
   * translates the current source text, such as one that someone changed since the last run.
   */
  review(
    language: string,
    file: string,
    entries: readonly SourceEntry[],
    values: ReadonlyMap<string, TextValue>,
  ): { standIns: string[]; outdated: Map<string, string> } {
    const known = this.#translations[language]?.[file] ?? {};
    const standIns: string[] = [];
    const outdated = new Map<string, string>();
    for (const entry of entries) {
      const key = entryKey(entry.kind, entry.keyPath);
      const value = values.get(key);
      const source = entryValue(entry);
      if (value === undefined || source === undefined) continue;
      const [madeFor, recordedValue] = known[key]?.split(":") ?? [];
      const isAsRecorded = recordedValue === undefined || recordedValue === shortHash(value);
      if (madeFor === undefined || madeFor === UNTRANSLATED) {
        const isRecordedStandIn = madeFor === UNTRANSLATED && isAsRecorded;
        if (isRecordedStandIn || repeatsSource(value, source)) standIns.push(key);
      } else if (madeFor !== shortHash(source) && isAsRecorded) {
        outdated.set(key, madeFor);
      }
    }
    return { standIns, outdated };
  }

  /**
   * Replaces what the lock holds for a language's file: the file's values as written, and the
   * source hash of each one that is a translation.
   */
  record(
    language: string,
    file: string,
    values: ReadonlyMap<string, TextValue>,
    sourceHashes: ReadonlyMap<string, string>,
  ): void {
    const hashes: Record<string, string> = {};
    for (const [key, value] of values) {
      const madeFor = sourceHashes.get(key)?.slice(0, HASH_LENGTH) ?? UNTRANSLATED;
      hashes[key] = `${madeFor}:${shortHash(value)}`;
    }
    this.#translations[language] = { ...this.#translations[language], [file]: hashes };
  }

  /** Writes the lock, without the languages and files the project no longer has. */
  async save(languages: readonly string[], files: readonly string[]): Promise<void> {
    const kept: Translations = {};
    for (const language of [...languages].sort()) {
      const byFile = this.#translations[language] ?? {};
      kept[language] = {};
      for (const file of [...files].sort()) {
        if (byFile[file] !== undefined) kept[language][file] = byFile[file];
      }
    }
    this.#translations = kept;
    const text = JSON.stringify({ version: 1, translations: kept }, null, 2);
    await writeAtomic(this.#path, utf8(`${text}\n`));
  }
}

/**
 * Whether a value is the source text. A plural written for a missing translation has the
 * language's own forms, each with the source text of its category, or else of `other`.
 */
function repeatsSource(value: TextValue, source: TextValue): boolean {
  if (typeof value === "string" || typeof source === "string") return value === source;
  const forms = Object.entries(value) as [keyof PluralForms, string][];
  return forms.every(([category, form]) => form === (source[category] ?? source.other));
}

function shortHash(value: TextValue): string {
  return hashValue(value).slice(0, HASH_LENGTH);
}

function isRecord(value: unknown): value is Record<string, never> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
