// SPDX-License-Identifier: MIT
/**
 * `npm run build:cli`: bundles the CLI with rolldown into one JavaScript file for npm,
 * `packages/cli/dist/quaso.mjs`, that runs on Node.js 22.13 or later, and writes the npm
 * package around it (`package.json`, `README.md`, `LICENSE`).
 *
 * The build fails if the bundle could start a process (`child_process`, `spawn(`) or
 * imports anything but `node:` built-ins. The package's version is
 * the repository's, from the root package.json.
 */
import * as fs from "node:fs/promises";
import { fileURLToPath as fromFileUrl } from "node:url";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import { build } from "rolldown";

const ROOT = fromFileUrl(new URL("..", import.meta.url));
const CLI = join(ROOT, "packages", "cli");
const ENTRY = join(CLI, "main.ts");
const DIST = join(CLI, "dist");
const BUNDLE = "quaso.mjs";

/** What the bundle must never contain: code that starts processes. */
export const FORBIDDEN = ["child_process", "spawn("];

/** The first lines of the bundle: the shebang for npm's `bin`, then the licence. */
export const HEADER = "#!/usr/bin/env node\n// SPDX-License-Identifier: MIT\n";

/**
 * Problems with a bundle's code: forbidden words, and imports that aren't `node:` built-ins.
 * A method named `require`, such as `permissions.require("upload")`, isn't an import.
 */
export function checkBundle(code: string): string[] {
  const problems: string[] = [];
  for (const word of FORBIDDEN) {
    if (code.includes(word)) problems.push(`contains "${word}"`);
  }
  const imports = code.matchAll(
    /^\s*(?:import|export)\b[^;"'`]*?\bfrom\s*["']([^"']+)["']|^\s*import\s*["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']\s*\)|(?<![.\w$])require\(\s*["']([^"']+)["']\s*\)/gm,
  );
  for (const match of imports) {
    const specifier = match[1] ?? match[2] ?? match[3] ?? match[4];
    if (!specifier.startsWith("node:")) problems.push(`imports "${specifier}"`);
  }
  return problems;
}

/**
 * The npm package's `package.json`; `name` is the one in packages/cli/package.json. The
 * repository (`owner/name`) and the homepage come from the build, so a fork publishes its own.
 */
export function packageJson(
  name: string,
  version: string,
  links: { repository?: string; homepage?: string } = {},
): Record<string, unknown> {
  const { repository, homepage } = links;
  return {
    name,
    version,
    description:
      "Translate your game from the command line: i18next JSON, ICU MessageFormat and " +
      "Markdown, with your own Gemini or Claude key, or with a Quaso server for your team",
    license: "MIT",
    type: "module",
    bin: { quaso: BUNDLE },
    files: [BUNDLE, "README.md", "LICENSE"],
    // The first Node.js 22 that has node:sqlite without a flag.
    engines: { node: ">=22.13" },
    keywords: [
      "i18n",
      "l10n",
      "localization",
      "translation",
      "i18next",
      "icu",
      "messageformat",
      "game",
      "gamedev",
      "cli",
      "llm",
      "gemini",
      "claude",
      "quaso",
    ],
    ...(homepage ? { homepage } : {}),
    ...(repository
      ? {
          repository: {
            type: "git",
            url: `git+https://github.com/${repository}.git`,
            directory: "packages/cli",
          },
          bugs: { url: `https://github.com/${repository}/issues` },
        }
      : {}),
  };
}

/**
 * Bundles the CLI into `output`, with the header, and checks it. Returns the problems
 * found (the file is removed when there are any).
 */
export async function bundleCli(output: string): Promise<string[]> {
  try {
    // The "node" platform leaves `node:` imports as they are and bundles everything else.
    await build({
      input: ENTRY,
      cwd: ROOT,
      platform: "node",
      logLevel: "warn",
      output: { file: output, format: "esm" },
    });
  } catch (error) {
    return [`rolldown failed:\n${error instanceof Error ? error.message : String(error)}`];
  }
  let text = await fs.readFile(output, "utf8");
  if (text.startsWith("#!")) text = text.slice(text.indexOf("\n") + 1);
  const problems = checkBundle(text);
  if (problems.length > 0) {
    await fs.rm(output);
    return problems;
  }
  await fs.writeFile(output, HEADER + text);
  if (process.platform !== "win32") await fs.chmod(output, 0o755);
  return [];
}

if (import.meta.main) {
  // The published version is the repository's, the one `quaso version` reports.
  const { VERSION: version } = await import("../packages/cli/src/version.ts");
  const { name } = JSON.parse(await fs.readFile(join(CLI, "package.json"), "utf8"));
  await fs.rm(DIST, { recursive: true }).catch(() => {});
  await fs.mkdir(DIST, { recursive: true });
  const output = join(DIST, BUNDLE);
  const problems = await bundleCli(output);
  if (problems.length > 0) {
    console.error("The CLI bundle is refused:");
    for (const problem of problems) console.error(`  ${problem}`);
    process.exit(1);
  }
  const links = {
    repository: process.env.GITHUB_REPOSITORY,
    homepage: process.env.PACKAGE_HOMEPAGE,
  };
  await fs.writeFile(
    join(DIST, "package.json"),
    `${JSON.stringify(packageJson(name, version, links), null, 2)}\n`,
  );
  await fs.copyFile(join(CLI, "README.md"), join(DIST, "README.md"));
  const yamlPackage = createRequire(join(CLI, "package.json")).resolve("js-yaml/package.json");
  const license = await fs.readFile(join(ROOT, "LICENSE"), "utf8");
  const yamlLicense = await fs.readFile(join(dirname(yamlPackage), "LICENSE"), "utf8");
  await fs.writeFile(
    join(DIST, "LICENSE"),
    `${license}\nBundled dependency: js-yaml\n\n${yamlLicense}`,
  );
  const size = (await fs.stat(output)).size;
  console.log(`packages/cli/dist/${BUNDLE}: ${(size / 1024).toFixed(1)} KB, ${name} ${version}`);
}
