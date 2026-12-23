// SPDX-License-Identifier: MIT
/**
 * `npm run build:cloudflare`: the npm package for Cloudflare, in packages/cloudflare/dist: the
 * bundled Worker, the website, and the example files that operators copy. The server's image is
 * named by QUASO_IMAGE, and its tag is always the package's own version.
 */
import { execFileSync } from "node:child_process";
import * as fs from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { VERSION as version } from "../packages/core/src/version.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PACKAGE = `${ROOT}packages/cloudflare`;
const DIST = `${PACKAGE}/dist`;
const EXAMPLE = `${ROOT}deploy/cloudflare`;

/** The npm package's `package.json`. `node` is the range that Wrangler supports. */
export function packageJson(source: Record<string, any>, node: string, repository?: string) {
  return {
    name: source.name,
    version,
    description: "Quaso for your own Cloudflare account: the Worker, the website and example files",
    license: "MIT",
    type: "module",
    files: ["worker.js", "assets", "example", "README.md", "LICENSE"],
    engines: { node },
    // npm installs a peer too, and puts its command where `npx wrangler` finds it.
    peerDependencies: { wrangler: source.devDependencies.wrangler },
    ...(repository && {
      repository: {
        type: "git",
        url: `git+https://github.com/${repository}.git`,
        directory: "packages/cloudflare",
      },
    }),
  };
}

/** The repository's example for this package and version. `image` is `owner/quaso` on Docker Hub. */
export function exampleConfig(source: string, packageName: string, image: string): string {
  if (!/^[\w.-]+\/[\w.-]+$/.test(image)) throw new Error("Set QUASO_IMAGE, such as owner/quaso.");
  return source
    .replace(/"image": "[^"]+"/, `"image": "docker.io/${image}:${version}"`)
    .replaceAll(/node_modules\/@[^/]+\/[^/]+\//g, `node_modules/${packageName}/`);
}

if (import.meta.main) {
  const source = JSON.parse(await fs.readFile(`${PACKAGE}/package.json`, "utf8"));
  const config = await fs.readFile(`${EXAMPLE}/wrangler.jsonc`, "utf8");
  const example = exampleConfig(config, source.name, process.env.QUASO_IMAGE ?? "");
  const wrangler = createRequire(`${PACKAGE}/package.json`)("wrangler/package.json");
  const manifest = packageJson(source, wrangler.engines.node, process.env.GITHUB_REPOSITORY);
  await fs.rm(DIST, { recursive: true, force: true });
  // Wrangler's own bundle; its build step also builds the website.
  execFileSync(
    "npx",
    ["wrangler", "deploy", "--dry-run", "--outdir", "dist", "--containers-rollout", "none"],
    { cwd: PACKAGE, stdio: "inherit", env: { ...process.env, WRANGLER_SEND_METRICS: "false" } },
  );
  await fs.rm(`${DIST}/README.md`, { force: true });
  await fs.rm(`${DIST}/worker.js.map`, { force: true });
  await fs.cp(`${ROOT}packages/web/dist`, `${DIST}/assets`, {
    recursive: true,
    filter: (path) => !path.endsWith(".map"),
  });
  await fs.mkdir(`${DIST}/example`);
  await fs.writeFile(`${DIST}/example/wrangler.jsonc`, example);
  await fs.copyFile(`${EXAMPLE}/main.tf`, `${DIST}/example/main.tf`);
  // npm renames a .gitignore when it installs a package, so this one travels without its dot.
  await fs.copyFile(`${EXAMPLE}/.gitignore`, `${DIST}/example/gitignore`);
  await fs.writeFile(`${DIST}/package.json`, `${JSON.stringify(manifest, null, 2)}\n`);
  await fs.copyFile(`${PACKAGE}/README.md`, `${DIST}/README.md`);
  await fs.copyFile(`${ROOT}LICENSE`, `${DIST}/LICENSE`);
}
