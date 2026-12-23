// SPDX-License-Identifier: MIT
/**
 * Links in the documentation. The Markdown in docs/ is read on GitHub and on the site, so its
 * links are relative paths in the repository: the build points them to the site's pages, or to
 * GitHub for files the site doesn't have. Every link in the finished site is then checked.
 */
import * as posix from "node:path/posix";
import { docPagePath, DOCS_HOME, relativeHref, repositoryFileUrl } from "./src/paths.ts";

/** Files here are at the site's root, so docs can show the website's screenshots. */
const PUBLIC = "site/public/";

/** What a path in the repository is, if it exists. */
export type PathKind = "file" | "folder" | undefined;

export interface LinkContext {
  /** The repository on GitHub, for links to files outside docs/. */
  repositoryUrl?: string;
  /** What a path in the repository (such as `docs/cli.md`) is, if it exists. */
  kind: (path: string) => PathKind;
  /** Reports a link that leads nowhere. */
  warn: (message: string) => void;
}

export interface LinkSource {
  /** The Markdown file, relative to docs/. */
  source: string;
  /** Its page's output path. */
  page: string;
}

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&#x27;": "'",
  "&#38;": "&",
  "&nbsp;": " ",
};

export function unescapeHtml(text: string): string {
  return text.replace(/&(?:amp|lt|gt|quot|#39|#x27|#38|nbsp);/g, (entity) => ENTITIES[entity]);
}

export function escapeHtml(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
}

/**
 * Where a link in a Markdown file of docs/ should point on the site. Returns the new
 * address, and the output path of the documentation page it leads to, if any.
 */
export function rewriteHref(
  href: string,
  from: LinkSource,
  context: LinkContext,
): { href: string; page?: string } {
  // Fragments, absolute URLs (https:, mailto:) and protocol-relative ones stay as they are.
  if (
    href === "" ||
    href.startsWith("#") ||
    href.startsWith("//") ||
    /^[a-z][\w+.-]*:/i.test(href)
  ) {
    return { href };
  }
  const [, rawPath, suffix] = /^([^?#]*)(.*)$/s.exec(href)!;
  if (rawPath === "") return { href };
  let path: string;
  try {
    path = decodeURIComponent(rawPath);
  } catch {
    return { href };
  }
  // GitHub resolves links from the file's folder, or from the repository's root for `/…`.
  const joined = path.startsWith("/")
    ? posix.normalize(path.slice(1) || ".")
    : posix.join("docs", posix.dirname(from.source), path);
  const target = joined.replace(/\/+$/, "") || ".";
  if (target === ".." || target.startsWith("../")) return { href };
  const kind = context.kind(target);
  const where = `docs/${from.source}`;

  if (target === "docs" || target.startsWith("docs/")) {
    const inDocs = target.slice("docs/".length);
    let page: string | undefined;
    let output: string;
    if (/\.md$/i.test(inDocs)) {
      output = page = docPagePath(inDocs);
      if (kind !== "file") context.warn(`${where}: "${href}" leads to ${target}, which is missing`);
    } else if (kind === "folder" || path.endsWith("/")) {
      output = page = inDocs === "" ? DOCS_HOME : docPagePath(`${inDocs}/README.md`);
      if (inDocs !== "" && context.kind(`${target}/README.md`) !== "file") {
        context.warn(`${where}: "${href}" leads to ${target}/, which has no README.md`);
      }
    } else {
      output = target;
      if (kind === undefined) {
        context.warn(`${where}: "${href}" leads to ${target}, which is missing`);
      }
    }
    const rewritten = encodeURI(relativeHref(from.page, output)) + suffix;
    return page ? { href: rewritten, page } : { href: rewritten };
  }

  if (kind === undefined) context.warn(`${where}: "${href}" leads to ${target}, which is missing`);
  if (target.startsWith(PUBLIC)) {
    return { href: encodeURI(relativeHref(from.page, target.slice(PUBLIC.length))) + suffix };
  }
  if (!context.repositoryUrl) {
    context.warn(`${where}: "${href}" leads outside docs/, and the repository's URL is unknown`);
    return { href };
  }
  if (target === ".") return { href: context.repositoryUrl + suffix };
  return { href: repositoryFileUrl(context.repositoryUrl, target, kind === "folder") + suffix };
}

/** Rewrites the links and pictures of a rendered Markdown file for the site. */
export function rewriteLinks(html: string, from: LinkSource, context: LinkContext): string {
  return html.replace(
    /(<(?:a\s[^>]*?\bhref|img\s[^>]*?\bsrc)=")([^"]*)(")/g,
    (_match, before: string, value: string, after: string) =>
      before + escapeHtml(rewriteHref(unescapeHtml(value), from, context).href) + after,
  );
}

/**
 * The Markdown file itself, as the site serves it beside the page: links to other guides stay
 * relative, and links to files the site doesn't have lead to GitHub.
 */
export function rewriteMarkdownLinks(
  markdown: string,
  from: LinkSource,
  context: LinkContext,
): string {
  return markdown.replace(/(\]\()([^)\s]+)/g, (_match, before: string, value: string) => {
    const rewritten = rewriteHref(value, from, context);
    return before + (rewritten.page ? value : rewritten.href);
  });
}

/**
 * Links in the finished pages that lead nowhere: pages, headings, pictures, scripts and styles.
 * `basePath` is where the site is served, such as `/quaso/`; 404.html's links start with it.
 */
export function brokenOutputLinks(
  pages: Map<string, string>,
  files: Set<string>,
  basePath = "/",
): string[] {
  const errors: string[] = [];
  const root = `https://quaso.invalid${basePath}`;
  for (const [source, html] of pages) {
    for (const match of html.matchAll(/<(?:a|img|link|script)\s[^>]*?(?:href|src)="([^"]+)"/g)) {
      const href = unescapeHtml(match[1]);
      if (/^(?:[a-z][\w+.-]*:|\/\/)/i.test(href)) continue;
      const url = new URL(href, root + source);
      if (!url.href.startsWith(root)) {
        errors.push(`${source}: "${href}" leads outside the site`);
        continue;
      }
      let target: string;
      let fragment: string;
      try {
        target = decodeURIComponent(url.pathname.slice(basePath.length));
        fragment = decodeURIComponent(url.hash.slice(1));
      } catch {
        errors.push(`${source}: invalid encoded link "${href}"`);
        continue;
      }
      if (target === "" || target.endsWith("/")) target += "index.html";
      if (!files.has(target)) {
        errors.push(`${source}: "${href}" leads to missing output ${target}`);
      } else if (fragment && pages.has(target)) {
        const ids = [...pages.get(target)!.matchAll(/\bid="([^"]+)"/g)];
        const found = ids.some(([, id]) => unescapeHtml(id) === fragment);
        if (!found) errors.push(`${source}: "${href}" has no matching heading or ID`);
      }
    }
  }
  return errors;
}
