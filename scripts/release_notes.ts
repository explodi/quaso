// SPDX-License-Identifier: MIT
/**
 * Prints the release notes of the checked-out commit: the messages of the commits since the last
 * version. A commit on main is a squashed pull request, so its message is the pull request's title
 * and description. Without a description it needs no release: no notes, no release.
 */
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

export interface Commit {
  title: string;
  description: string;
}

export function releaseNotes(commits: Commit[]): string {
  return commits
    .map(({ title, description }) => ({ title, text: unwrap(withoutComments(description)) }))
    .filter(({ text }) => text !== "")
    .map(({ title, text }) => `## ${title}\n\n${text}`)
    .join("\n\n");
}

/** Removes HTML comments, such as the pull request template that nobody replaced. */
function withoutComments(markdown: string): string {
  return markdown.replace(/<!--[\s\S]*?-->/g, "").trim();
}

const CODE_BLOCK = /(^ *```[\s\S]*?^ *```)/m;
const LINE_THAT_ENDS_ITSELF = /^ *(#|\||$)/;
const LINE_THAT_STARTS_A_BLOCK = /^ *([-*+] |\d+[.)] |#|>|\||$)/;

/** GitHub wraps the messages of squashed commits, but shows each line break on a release's page. */
function unwrap(markdown: string): string {
  return markdown
    .split(CODE_BLOCK)
    .map((part) => (CODE_BLOCK.test(part) ? part : joinWrappedLines(part)))
    .join("");
}

function joinWrappedLines(text: string): string {
  return text.split("\n").reduce((joined, line) => {
    const previousLine = joined.slice(joined.lastIndexOf("\n") + 1);
    const startsNewLine =
      LINE_THAT_ENDS_ITSELF.test(previousLine) || LINE_THAT_STARTS_A_BLOCK.test(line);
    return startsNewLine ? `${joined}\n${line}` : `${joined} ${line.trimStart()}`;
  });
}

function git(...args: string[]): string {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8" });
}

/** The commits after the last version, newest first; without any version, only the newest commit. */
function commitsToRelease(): Commit[] {
  // HEAD itself has a tag when a run is repeated.
  const [lastVersion] = git("tag", "--merged", "HEAD^", "--sort=-version:refname", "v*").split(
    "\n",
  );
  const range = `${lastVersion || "HEAD^"}..HEAD`;
  return git("log", "-z", "--format=%s%n%b", range)
    .split("\0")
    .filter((message) => message !== "")
    .map((message) => {
      const [title, ...description] = message.split("\n");
      return { title, description: description.join("\n") };
    });
}

if (import.meta.main) process.stdout.write(releaseNotes(commitsToRelease()));
