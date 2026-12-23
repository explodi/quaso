// SPDX-License-Identifier: MIT
/** What a project's files say about it, for `quaso init`: where they are, their languages, ICU. */
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { canonicalLanguageTag } from "@quaso/core";
import { glob } from "./glob.ts";

/** Where projects usually keep their locale files. */
export const LOCALE_FOLDERS = [
  "src/locales",
  "public/locales",
  "locales",
  "app/locales",
  "assets/locales",
  "src/assets/locales",
  "src/i18n",
  "i18n",
  "src/assets/i18n",
  "src/messages",
  "messages",
] as const;

/** The usual globs that match a source file: a folder of the language, or one file. */
export async function findSourceGlobs(root: string, sourceLanguage: string): Promise<string[]> {
  const candidates = LOCALE_FOLDERS.flatMap((folder) => [
    `${folder}/${sourceLanguage}/**/*.json`,
    `${folder}/${sourceLanguage}.json`,
  ]);
  const matches = await Promise.all(candidates.map((candidate) => glob(root, candidate)));
  return candidates.filter((_, index) => matches[index].length > 0);
}

export interface LanguageFolder {
  /** What stands for `{lang}` in the project's paths, such as `pt_BR`. */
  folder: string;
  /** The language it names, such as `pt-BR`. */
  tag: string;
}

/** The languages whose folder (or file) already exists where a `translation` pattern writes. */
export async function findLanguageFolders(
  root: string,
  translation: string,
): Promise<LanguageFolder[]> {
  const segments = translation.split("/");
  const index = segments.findIndex((segment) => segment.includes("{lang}"));
  const parent = join(root, ...segments.slice(0, index));
  const [prefix, suffix] = segments[index].split("{lang}");
  const isFolder = index < segments.length - 1;
  const entries = await readdir(parent, { withFileTypes: true }).catch(() => []);
  return entries
    .filter((entry) => entry.isDirectory() === isFolder)
    .filter((entry) => entry.name.startsWith(prefix) && entry.name.endsWith(suffix))
    .map((entry) => entry.name.slice(prefix.length, entry.name.length - suffix.length))
    .map((folder) => ({ folder, tag: folder.replaceAll("_", "-") }))
    .filter(({ tag }) => isKnownLanguage(tag))
    .sort((a, b) => a.tag.localeCompare(b.tag));
}

const languageNames = new Intl.DisplayNames(["en"], { type: "language", fallback: "none" });

/** Whether a tag names a real language: `german` is a valid tag that names none. */
export function isKnownLanguage(tag: string): boolean {
  const canonical = canonicalLanguageTag(tag);
  return canonical !== null && languageNames.of(canonical) !== undefined;
}

/** Whether a source file has a plural or select block, which only ICU MessageFormat has. */
export function looksLikeIcu(text: string): boolean {
  return /\{\s*\w+\s*,\s*(plural|select|selectordinal)\s*,/.test(text);
}
