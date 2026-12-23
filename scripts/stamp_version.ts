// SPDX-License-Identifier: MIT
/**
 * Gives a build its number. The root package.json holds MAJOR.MINOR.0, which people edit; a
 * published build is MAJOR.MINOR.<commits up to HEAD>. The workflows run this before they build,
 * and nothing else does: a build that says MAJOR.MINOR.0 was made by hand.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

export function numberedVersion(version: string, commits: number): string {
  const base = /^(\d+\.\d+)\.0$/.exec(version);
  if (!base) throw new Error(`package.json must hold MAJOR.MINOR.0, not ${version}`);
  return `${base[1]}.${commits}`;
}

function git(...args: string[]): string {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).trim();
}

function commitCount(): number {
  // A shallow clone counts only the commits it fetched, which would publish a number too low.
  if (git("rev-parse", "--is-shallow-repository") !== "false") {
    throw new Error("The version needs the whole history: check out with fetch-depth: 0.");
  }
  return Number(git("rev-list", "--count", "HEAD"));
}

if (import.meta.main) {
  const path = `${ROOT}/package.json`;
  const source = readFileSync(path, "utf8");
  const { version } = JSON.parse(source);
  const numbered = numberedVersion(version, commitCount());
  writeFileSync(path, source.replace(`"version": "${version}"`, `"version": "${numbered}"`));
  console.log(numbered);
}
