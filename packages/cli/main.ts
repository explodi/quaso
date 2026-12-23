// SPDX-License-Identifier: MIT
/**
 * @module
 * The `quaso` command: translate a project's locale files with an LLM and check progress, or
 * exchange them with a Quaso instance. It runs on Node.js 22.13 or later, with only `node:`
 * built-ins and web APIs.
 *
 * ```sh
 * npx quaso init --languages de,fr
 * npx quaso translate
 * ```
 *
 * `run()` runs it in-process, for scripts: it returns the exit code.
 */
import process from "node:process";
import { isClosedPipe } from "./src/output.ts";
import { run } from "./src/run.ts";

export { COMMANDS, run, type RunOptions } from "./src/run.ts";
export { EXIT, EXIT_CODES } from "./src/errors.ts";
export { VERSION } from "./src/version.ts";

// Node 22 has no `import.meta.main` (it is undefined there): the bundle then always runs.
// Deno, and Node from 24.2, set it to false when this module is imported rather than run.
if (import.meta.main !== false) {
  // A closed pipe (`quaso status 2>&1 | head -1`) is not an error: the exit code stays the
  // command's. Both streams, since either may be the pipe.
  for (const stream of [process.stdout, process.stderr]) {
    stream.on?.("error", (error: unknown) => {
      if (!isClosedPipe(error)) throw error;
    });
  }
  process.exitCode = await run(process.argv.slice(2));
  // A stopped command has saved its work; its requests to the LLM would keep the process alive.
  const stoppedBySignal = process.exitCode > 128;
  if (stoppedBySignal) process.exit();
}
