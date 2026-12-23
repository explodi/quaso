// SPDX-License-Identifier: MIT
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { releaseNotes } from "./release_notes.ts";

test("the notes are the title and description of each pull request", () => {
  expect(
    releaseNotes([
      {
        title: "feat: faster start (#12)",
        description: "The CLI starts faster.\n\n- No action.\n",
      },
      { title: "fix: a typo (#11)", description: "The error names the file." },
    ]),
  ).toBe(
    "## feat: faster start (#12)\n\nThe CLI starts faster.\n\n- No action.\n\n" +
      "## fix: a typo (#11)\n\nThe error names the file.",
  );
});

test("a pull request without a description isn't in the notes, and alone it has none", () => {
  const quiet = { title: "chore: tidy up (#13)", description: "\n" };
  const described = { title: "fix: a typo (#11)", description: "The error names the file." };
  expect(releaseNotes([quiet, described])).toBe(
    "## fix: a typo (#11)\n\nThe error names the file.",
  );
  expect(releaseNotes([quiet])).toBe("");
});

test("the pull request template is not a description", () => {
  const path = new URL("../.github/pull_request_template.md", import.meta.url);
  const template = readFileSync(path, "utf8");
  expect(releaseNotes([{ title: "chore: tidy up (#13)", description: template }])).toBe("");
  expect(releaseNotes([{ title: "fix: x (#14)", description: `${template}\nText.` }])).toBe(
    "## fix: x (#14)\n\nText.",
  );
});

test("lines that GitHub wrapped are joined again, and lists, tables and code stay as they are", () => {
  const description = `Each version has [release
notes](https://example.com) that say
what changed.

- The first item is
  long.
- The second item.

| a | b |
| - | - |
| 1 | 2 |

\`\`\`sh
one
two
\`\`\`

The last
line.`;
  expect(releaseNotes([{ title: "feat: notes (#15)", description }])).toBe(`## feat: notes (#15)

Each version has [release notes](https://example.com) that say what changed.

- The first item is long.
- The second item.

| a | b |
| - | - |
| 1 | 2 |

\`\`\`sh
one
two
\`\`\`

The last line.`);
});
