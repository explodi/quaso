// SPDX-License-Identifier: MIT
/**
 * Builds the project website into site/dist/ (`npm run site:build`).
 *
 * Every page is static HTML, rendered here with react-dom/server (src/prerender.tsx), and is
 * complete without JavaScript. One small script (src/site.ts) adds copy buttons and search.
 *
 * - The landing page (src/Landing.tsx) becomes index.html, and src/NotFound.tsx 404.html.
 * - Each Markdown file in docs/ becomes a page: docs/README.md becomes docs/index.html and
 *   docs/contributing/architecture.md becomes docs/contributing/architecture.html. The Markdown
 *   is served beside it, for agents. Other files in docs/, such as images, are copied.
 * - navigation.ts orders the guides, and lists those that moved.
 * - search.json, llms.txt, robots.txt, sitemap.xml and the config file's JSON Schema.
 *
 * Links between pages are relative, so the site works at any address. The build fails when a
 * link, a picture, a heading or a guide in navigation.ts is missing.
 *
 * Environment variables, all optional, so that a fork needs no edits:
 * - `SITE_URL`: the site's public address, such as `https://<org>.github.io/quaso`. Without it,
 *   the site has no sitemap, canonical links or link previews, and 404.html expects to be at the
 *   root. The workflow passes `base_url` from actions/configure-pages.
 * - `SITE_REPOSITORY_URL`: the repository on GitHub. Default: from GitHub Actions' variables, or
 *   from the git remote `origin`.
 */
import { spawnSync } from "node:child_process";
import { statSync } from "node:fs";
import * as fs from "node:fs/promises";
import { dirname, join, relative, sep as SEPARATOR } from "node:path";
import { fileURLToPath } from "node:url";
import { configJsonSchema } from "@quaso/core";
import { build as bundle } from "rolldown";
import { runnerImport } from "vite";
import {
  brokenOutputLinks,
  escapeHtml,
  type LinkContext,
  type LinkSource,
  type PathKind,
  rewriteMarkdownLinks,
} from "./links.ts";
import { renderDocument, type RenderedDoc } from "./markdown.ts";
import { MOVED, NAVIGATION, type NavigationGroup } from "./navigation.ts";
import type { DocGroup } from "./src/DocPage.tsx";
import type { SiteInfo } from "./src/Layout.tsx";
import {
  docPagePath,
  GFM_CSS,
  HOME,
  LLMS_TXT,
  relativeHref,
  repositoryFileUrl,
  SEARCH_INDEX,
  SITE_CSS,
  SITE_JS,
  siteUrlOf,
} from "./src/paths.ts";
import type { SearchEntry } from "./src/search.ts";
import { bundleStylesheet } from "./styles.ts";

const SITE = fileURLToPath(new URL(".", import.meta.url));
const REPOSITORY = join(SITE, "..");
const DOCS = join(REPOSITORY, "docs");
const OUT = join(SITE, "dist");

/** The address that instances serve the schema at too, so a config file can name either. */
const CONFIG_SCHEMA = "schema/config-v1.json";

/** A guide: a Markdown file in docs/ and the page it becomes. */
export interface Doc extends LinkSource, RenderedDoc {
  /** The Markdown for readers of the site, at `markdownPath`. */
  markdown: string;
  markdownPath: string;
}

/** Builds the site into site/dist/, or throws an error that lists every problem. */
export async function build(): Promise<void> {
  const site = await siteInfo();
  const problems: string[] = [];
  const context: LinkContext = {
    repositoryUrl: site.repositoryUrl,
    kind: kindOf,
    warn: (problem) => problems.push(problem),
  };

  await fs.rm(OUT, { recursive: true, force: true });
  await fs.cp(join(SITE, "public"), OUT, { recursive: true });
  const docs = await readDocs(context);
  const navigation = navigationGroups(NAVIGATION, docs);

  await writePages(docs, navigation, site);
  for (const [page, html] of redirectPages(MOVED, docs, site.siteUrl)) {
    await writeOutput(page, html);
  }
  await writeAssets();
  await writeOutput(SEARCH_INDEX, JSON.stringify(searchIndex(docs)));
  const schemaUrl = siteUrlOf(site.siteUrl, CONFIG_SCHEMA);
  await writeOutput(CONFIG_SCHEMA, JSON.stringify(configJsonSchema(schemaUrl), null, 2));
  await writeOutput(LLMS_TXT, llmsText(docs, site.siteUrl));
  await writeOutput("robots.txt", robotsText(site.siteUrl));
  if (site.siteUrl) await writeOutput("sitemap.xml", sitemap(docs, site.siteUrl));

  problems.push(...(await checkOutput(basePathOf(site.siteUrl))));
  if (problems.length > 0) {
    throw new Error(`Broken links:\n${[...new Set(problems)].join("\n")}`);
  }
  console.log(`Built ${docs.length + 2} pages into ${relative(process.cwd(), OUT) || "."}`);
}

async function siteInfo(): Promise<SiteInfo> {
  const { version } = JSON.parse(await fs.readFile(join(REPOSITORY, "package.json"), "utf8"));
  const siteUrl = process.env["SITE_URL"]?.trim().replace(/\/+$/, "");
  return { version, siteUrl: siteUrl || undefined, repositoryUrl: findRepositoryUrl() };
}

/** The repository on GitHub, such as `https://github.com/<org>/quaso`, if it can be found. */
function findRepositoryUrl(): string | undefined {
  const explicit = process.env["SITE_REPOSITORY_URL"];
  if (explicit) return explicit.replace(/\/+$/, "");
  const server = process.env["GITHUB_SERVER_URL"];
  const repository = process.env["GITHUB_REPOSITORY"];
  if (server && repository) return `${server}/${repository}`;
  const git = spawnSync("git", ["remote", "get-url", "origin"], {
    cwd: REPOSITORY,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
  // A missing git leaves `status` null, so this covers it too.
  if (git.status !== 0) return undefined;
  // git@github.com:org/repo.git or https://github.com/org/repo(.git); never credentials.
  const match = /github\.com[:/]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(git.stdout.trim());
  return match ? `https://github.com/${match[1]}/${match[2]}` : undefined;
}

/** The path of the site's root: `/`, or `/quaso/` for a project site on GitHub Pages. */
function basePathOf(siteUrl: string | undefined): string {
  return siteUrl ? new URL(`${siteUrl}/`).pathname : "/";
}

/** Reads and renders every guide, and copies the other files of docs/. Hidden files stay out. */
async function readDocs(context: LinkContext): Promise<Doc[]> {
  const docs: Doc[] = [];
  for (const path of await filesIn(DOCS)) {
    const source = path
      .slice(DOCS.length + 1)
      .split(SEPARATOR)
      .join("/");
    if (source.split("/").some((part) => part.startsWith("."))) continue;
    if (!/\.md$/i.test(source)) {
      await writeOutput(`docs/${source}`, await fs.readFile(path));
      continue;
    }
    const from = { source, page: docPagePath(source) };
    const markdown = await fs.readFile(path, "utf8");
    docs.push({
      ...from,
      ...(await renderDocument(markdown, from, context)),
      markdown: rewriteMarkdownLinks(markdown, from, context),
      markdownPath: `docs/${source}`,
    });
  }
  return docs;
}

/**
 * The sidebar's groups, with each page's title. Every page must be listed exactly once, and
 * every listed file must exist.
 */
export function navigationGroups(
  groups: NavigationGroup[],
  docs: Pick<Doc, "source" | "title">[],
): DocGroup[] {
  const titles = new Map(docs.map((doc) => [doc.source, doc.title]));
  const listed = groups.flatMap((group) => group.sources);
  const problems = [
    ...listed
      .filter((source) => !titles.has(source))
      .map((source) => `navigation.ts lists docs/${source}, which is missing`),
    ...listed
      .filter((source, index) => listed.indexOf(source) !== index)
      .map((source) => `navigation.ts lists docs/${source} more than once`),
    ...[...titles.keys()]
      .filter((source) => !listed.includes(source))
      .map((source) => `docs/${source} is missing from navigation.ts`),
  ];
  if (problems.length > 0) {
    throw new Error(`The documentation's sidebar is out of date:\n${problems.join("\n")}`);
  }
  return groups.map((group) => ({
    title: group.title,
    collapsed: group.collapsed,
    links: group.sources.map((source) => ({
      page: docPagePath(source),
      title: titles.get(source)!,
    })),
  }));
}

/**
 * The pages at the old addresses of guides that moved, by output path. GitHub Pages has no
 * redirects, so each page sends the reader on: at once with a script, which also keeps the
 * `#heading`, and otherwise with a refresh or its link.
 */
export function redirectPages(
  moved: Record<string, string>,
  docs: Pick<Doc, "source" | "title">[],
  siteUrl?: string,
): Map<string, string> {
  const titles = new Map(docs.map((doc) => [doc.source, doc.title]));
  const pages = new Map<string, string>();
  const problems: string[] = [];
  for (const [from, to] of Object.entries(moved)) {
    const [target, heading] = to.split("#");
    const title = titles.get(target);
    if (titles.has(from)) problems.push(`docs/${from} is in MOVED, but still exists`);
    if (title === undefined) {
      problems.push(`docs/${from} moved to docs/${target}, which is missing`);
      continue;
    }
    const page = docPagePath(from);
    const fragment = heading ? `#${heading}` : "";
    const href = relativeHref(page, docPagePath(target)) + fragment;
    const canonical = siteUrlOf(siteUrl, docPagePath(target));
    pages.set(
      page,
      `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>This page moved · Quaso</title>
<meta name="robots" content="noindex">
${canonical ? `<link rel="canonical" href="${canonical}">` : ""}
<script>location.replace("${href}"${heading ? "" : " + location.hash"})</script>
<meta http-equiv="refresh" content="0; url=${href}">
</head>
<body><p>This page moved to <a href="${href}">${escapeHtml(title)}</a>.</p></body>
</html>
`,
    );
  }
  if (problems.length > 0) throw new Error(`MOVED is out of date:\n${problems.join("\n")}`);
  return pages;
}

async function writePages(docs: Doc[], navigation: DocGroup[], site: SiteInfo): Promise<void> {
  // Node strips types but doesn't compile JSX: Vite's module runner loads the pages.
  const { module: prerender } = await runnerImport<typeof import("./src/prerender.tsx")>(
    join(SITE, "src", "prerender.tsx"),
    { root: SITE, configFile: false, logLevel: "error" },
  );
  const { repositoryUrl } = site;
  await writeOutput(HOME, prerender.renderLanding(site));
  await writeOutput("404.html", prerender.renderNotFound(basePathOf(site.siteUrl), site));
  for (const doc of docs) {
    const sourceUrl = repositoryUrl && repositoryFileUrl(repositoryUrl, `docs/${doc.source}`);
    const html = prerender.renderDoc({
      page: doc.page,
      title: doc.title,
      description: doc.description,
      html: doc.html,
      headings: doc.headings,
      navigation,
      markdown: doc.markdownPath,
      editUrl: sourceUrl?.replace("/blob/", "/edit/"),
      site,
    });
    await writeOutput(doc.page, html);
    await writeOutput(doc.markdownPath, doc.markdown);
  }
}

/** The script, the styles, and the fonts and pictures the styles name. */
async function writeAssets(): Promise<void> {
  const script = await bundle({
    input: join(SITE, "src", "site.ts"),
    write: false,
    output: { minify: true },
  });
  await writeOutput(SITE_JS, script.output[0].code);
  const styles = await bundleStylesheet(new URL("./src/styles.css", import.meta.url));
  await writeOutput(SITE_CSS, styles.css);
  await writeOutput(GFM_CSS, await fs.readFile(join(SITE, "src", "markdown.css"), "utf8"));
  for (const [name, source] of styles.assets) {
    await writeOutput(`assets/${name}`, await fs.readFile(source));
  }
  for (const font of [10, 15, 20, 25]) {
    const name = `Jersey-${font}-OFL.txt`;
    const licence = new URL(import.meta.resolve(`@quaso/design-system/assets/${name}`));
    await writeOutput(`assets/${name}`, await fs.readFile(licence));
  }
}

/** Sections of links to other guides: the guides themselves are the better results. */
const LINK_SECTIONS = ["Next steps", "See also"];

/** One entry for each section of each guide. Guides in collapsed groups rank last. */
export function searchIndex(
  docs: Pick<Doc, "source" | "page" | "title" | "sections">[],
  groups: NavigationGroup[] = NAVIGATION,
): SearchEntry[] {
  const secondary = groups.filter((group) => group.collapsed).flatMap((group) => group.sources);
  return docs.flatMap((doc) =>
    doc.sections
      .filter((section) => !LINK_SECTIONS.includes(section.heading))
      .map((section) => ({
        href: relativeHref(HOME, doc.page) + (section.id && `#${section.id}`),
        page: doc.title,
        heading: section.heading,
        text: section.text,
        ...(secondary.includes(doc.source) ? { secondary: true as const } : {}),
      })),
  );
}

/** The documentation's index for LLMs: every guide's Markdown, in the sidebar's order. */
export function llmsText(
  docs: Pick<Doc, "source" | "markdownPath" | "title" | "description">[],
  siteUrl?: string,
  groups: NavigationGroup[] = NAVIGATION,
): string {
  const line = (source: string) => {
    const doc = docs.find((doc) => doc.source === source)!;
    const link = `- [${doc.title}](${siteUrlOf(siteUrl, doc.markdownPath) ?? doc.markdownPath})`;
    return doc.description ? `${link}: ${doc.description}` : link;
  };
  const sections = groups.map(
    ({ title, sources }) => `## ${title}\n\n${sources.map(line).join("\n")}`,
  );
  return `# Quaso

> Quaso translates games and apps that use i18next JSON, ICU MessageFormat or Markdown. Its command line translates with Gemini or Claude and writes ordinary files, with no server. An optional self-hosted website lets people proofread.

Run \`npx quaso help --json\` for every command, option and exit code as JSON.

${sections.join("\n\n")}
`;
}

function robotsText(siteUrl: string | undefined): string {
  const rules = "User-agent: *\nAllow: /\n";
  return siteUrl ? `${rules}\nSitemap: ${siteUrlOf(siteUrl, "sitemap.xml")}\n` : rules;
}

function sitemap(docs: Doc[], siteUrl: string): string {
  const pages = [HOME, ...docs.map((doc) => doc.page)];
  const urls = pages.map((page) => `<url><loc>${siteUrlOf(siteUrl, page)}</loc></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>
`;
}

async function checkOutput(basePath: string): Promise<string[]> {
  const pages = new Map<string, string>();
  const files = new Set<string>();
  for (const path of await filesIn(OUT)) {
    const output = path
      .slice(OUT.length + 1)
      .split(SEPARATOR)
      .join("/");
    files.add(output);
    if (output.endsWith(".html")) pages.set(output, await fs.readFile(path, "utf8"));
  }
  return brokenOutputLinks(pages, files, basePath);
}

async function writeOutput(path: string, contents: string | Uint8Array): Promise<void> {
  const file = join(OUT, ...path.split("/"));
  await fs.mkdir(dirname(file), { recursive: true });
  await fs.writeFile(file, contents);
}

function kindOf(path: string): PathKind {
  const info = statSync(join(REPOSITORY, ...path.split("/")), { throwIfNoEntry: false });
  if (!info) return undefined;
  return info.isDirectory() ? "folder" : "file";
}

/** The files under `dir`, recursively and in a stable order; symbolic links aren't followed. */
async function filesIn(dir: string): Promise<string[]> {
  const entries = await fs.readdir(dir, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
}

if (import.meta.main) await build();
