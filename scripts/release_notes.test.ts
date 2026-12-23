// SPDX-License-Identifier: MIT
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { releaseNotes } from "./release_notes.ts";

const CHANGELOG = `# Changelog

What people notice.

## 1.10

Ten.

## 1.1

A paragraph that
goes on.

- One item that
  goes on.
- Another item.

\`\`\`jsonc
"vars": {
  "NEW": "1",
}
\`\`\`

## 1.0

The first public version.
`;

test("the notes are the number's own section, with each paragraph and item on one line", () => {
  expect(releaseNotes(CHANGELOG, "1.1")).toBe(`A paragraph that goes on.

- One item that goes on.
- Another item.

\`\`\`jsonc
"vars": {
  "NEW": "1",
}
\`\`\``);
  expect(releaseNotes(CHANGELOG, "1.10")).toBe("Ten.");
  expect(releaseNotes(CHANGELOG, "1.0")).toBe("The first public version.");
});

test("a number without a section, or with an empty one, has no notes", () => {
  expect(() => releaseNotes(CHANGELOG, "1.2")).toThrow('needs a section "## 1.2"');
  expect(() => releaseNotes("## 1.2\n\n## 1.1\n\nText.\n", "1.2")).toThrow("needs a section");
});

test("CHANGELOG.md describes the version in package.json, which a release announces", () => {
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const [major, minor] = JSON.parse(read("package.json")).version.split(".");
  expect(releaseNotes(read("CHANGELOG.md"), `${major}.${minor}`)).not.toBe("");
});
