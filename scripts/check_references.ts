// SPDX-License-Identifier: MIT
import * as fs from "node:fs/promises";
/**
 * Fails when a source file cites the project's private planning notes, such as a sprint or a
 * numbered requirement: nobody else can read them, so a comment must say the reason itself.
 */
import { repositoryFiles } from "./_files.ts";

const SOURCE = /\.(ts|tsx|js|jsx|mjs|css|sh|ya?ml|jsonc)$|(^|\/)Dockerfile$/;
// Its examples are what this check looks for.
const SKIP = /^scripts\/check_scripts\.test\.ts$/;
const PLANNING =
  /\bdesign \u00a7|\bsprint (?:\d|plan)|\bS\d{1,2}\.\d{1,2}\b|\b(?:CLI|LATER|LLM|OPS|PROD|QA|STR)-\d/i;

/** The lines of a text that cite planning notes, each with its number. */
export function planningReferences(text: string): string[] {
  return text
    .split("\n")
    .map((line, index) => `${index + 1}: ${line.trim()}`)
    .filter((line) => PLANNING.test(line));
}

if (import.meta.main) {
  const found: string[] = [];
  for (const file of await repositoryFiles()) {
    if (!SOURCE.test(file) || SKIP.test(file)) continue;
    const lines = planningReferences(await fs.readFile(file, "utf8"));
    found.push(...lines.map((line) => `${file}:${line}`));
  }
  if (found.length > 0) {
    console.error(
      "These lines cite planning notes that readers can't open. Say the reason instead:",
    );
    for (const line of found) console.error(`  ${line}`);
    process.exit(1);
  }
  console.log("Planning references: ok");
}
