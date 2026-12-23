// SPDX-License-Identifier: MIT
/**
 * Prints the notes for a GitHub release: CHANGELOG.md's section for the major and minor number.
 *
 *   node scripts/release_notes.ts 1.1
 */
import { readFileSync } from "node:fs";

export function releaseNotes(changelog: string, minor: string): string {
  const sections = changelog.split(/^## /m).slice(1);
  const section = sections.find((text) => text.split("\n", 1)[0].trim() === minor);
  const notes = section?.slice(section.indexOf("\n")).trim();
  if (!notes) throw new Error(`CHANGELOG.md needs a section "## ${minor}" that says what is new.`);
  return unwrapped(notes);
}

/** GitHub shows each line break of a release's text, so a paragraph or list item must be one line. */
function unwrapped(markdown: string): string {
  const codeBlocks = /(^ *```[\s\S]*?^ *```)/m;
  return markdown
    .split(codeBlocks)
    .map((part, index) => (index % 2 === 1 ? part : part.replace(/(\S)\n *(?=[^\s-])/g, "$1 ")))
    .join("");
}

if (import.meta.main) {
  const changelog = readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8");
  console.log(releaseNotes(changelog, process.argv[2]));
}
