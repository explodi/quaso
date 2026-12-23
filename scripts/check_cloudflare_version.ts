// SPDX-License-Identifier: MIT
/**
 * The first part of the "build" command in deploy/cloudflare/wrangler.jsonc: it stops a deploy
 * whose server (the image) isn't the version of its Worker and website (the checkout).
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const CONFIG = "deploy/cloudflare/wrangler.jsonc";

/** The published versions among Git's tags: v1.0.120 is one, v1.0.0-rc.2 isn't. */
function versionsOf(tags: string): string[] {
  return tags.split(/\s+/).flatMap((tag) => /^v(\d+\.\d+\.\d+)$/.exec(tag)?.[1] ?? []);
}

/**
 * What the operator must correct, or null, in one line: Wrangler repeats it below its own long
 * report. `tagsHere` are the checked-out commit's tags, and `allTags` the clone's, both newest
 * first, as Git prints them.
 */
export function imageProblem(image: string, tagsHere: string, allTags: string): string | null {
  const versionsHere = versionsOf(tagsHere);
  if (versionsHere.length === 0) {
    const newest = versionsOf(allTags)[0];
    const checkout = newest
      ? `Check out the newest version in this clone: git checkout v${newest}`
      : "Get the versions with: git fetch --tags";
    return `The checked-out commit is not a published version of Quaso. ${checkout}`;
  }
  const [, name, version] = /^(.*?)(?::([^:/]*))?$/.exec(image)!;
  if (versionsHere.includes(version)) return null;
  const checkedOut = versionsHere[0];
  return (
    `You checked out Quaso ${checkedOut}, but the image is "${image}". ` +
    `In ${CONFIG}, write: "image": "${name}:${checkedOut}"`
  );
}

function git(...args: string[]): string {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8" });
}

if (import.meta.main) {
  const { config } = ts.parseConfigFileTextToJson(CONFIG, readFileSync(ROOT + CONFIG, "utf8"));
  const problem = imageProblem(
    config.containers[0].image,
    git("tag", "--sort=-version:refname", "--points-at", "HEAD"),
    git("tag", "--sort=-version:refname"),
  );
  if (problem) {
    console.error(problem);
    process.exit(1);
  }
}
