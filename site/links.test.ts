// SPDX-License-Identifier: MIT
import { expect, test } from "vitest";
import {
  brokenOutputLinks,
  type LinkContext,
  type PathKind,
  rewriteHref,
  rewriteMarkdownLinks,
} from "./links.ts";

const FILES: Record<string, PathKind> = {
  docs: "folder",
  "docs/README.md": "file",
  "docs/cli.md": "file",
  "docs/contributing": "folder",
  "docs/images/upload.png": "file",
  "site/public/screenshots/editor.webp": "file",
  "CONTRIBUTING.md": "file",
  examples: "folder",
};

function context(warnings: string[], repositoryUrl?: string): LinkContext {
  return {
    repositoryUrl,
    kind: (path) => FILES[path],
    warn: (message) => warnings.push(message),
  };
}

test("rewriteHref points Markdown links in docs/ to pages", () => {
  const warnings: string[] = [];
  const from = {
    source: "contributing/architecture.md",
    page: "docs/contributing/architecture.html",
  };
  const ctx = context(warnings, "https://github.com/org/quaso");
  expect(rewriteHref("../cli.md#upload", from, ctx)).toStrictEqual({
    href: "../cli.html#upload",
    page: "docs/cli.html",
  });
  expect(rewriteHref("../README.md", from, ctx)).toStrictEqual({
    href: "../",
    page: "docs/index.html",
  });
  expect(rewriteHref("/docs/cli.md", from, ctx)).toStrictEqual({
    href: "../cli.html",
    page: "docs/cli.html",
  });
  expect(rewriteHref("../images/upload.png", from, ctx)).toStrictEqual({
    href: "../images/upload.png",
  });
  expect(warnings).toStrictEqual([]);
});

test("rewriteHref points links outside docs/ to GitHub", () => {
  const warnings: string[] = [];
  const from = { source: "README.md", page: "docs/index.html" };
  const ctx = context(warnings, "https://github.com/org/quaso");
  expect(rewriteHref("../CONTRIBUTING.md#tests", from, ctx)).toStrictEqual({
    href: "https://github.com/org/quaso/blob/main/CONTRIBUTING.md#tests",
  });
  expect(rewriteHref("../examples/", from, ctx)).toStrictEqual({
    href: "https://github.com/org/quaso/tree/main/examples",
  });
  expect(warnings).toStrictEqual([]);
});

test("rewriteHref shows the site's own pictures", () => {
  const warnings: string[] = [];
  const from = { source: "contributing/testing.md", page: "docs/contributing/testing.html" };
  const picture = "../../site/public/screenshots/editor.webp";
  expect(rewriteHref(picture, from, context(warnings))).toStrictEqual({
    href: "../../screenshots/editor.webp",
  });
  expect(warnings).toStrictEqual([]);
});

test("rewriteMarkdownLinks keeps links between guides, and completes the others", () => {
  const from = { source: "README.md", page: "docs/index.html" };
  const markdown = "[CLI](cli.md#upload), [rules](../CONTRIBUTING.md), [site](https://example.com)";
  const ctx = context([], "https://github.com/org/quaso");
  expect(rewriteMarkdownLinks(markdown, from, ctx)).toBe(
    "[CLI](cli.md#upload), [rules](https://github.com/org/quaso/blob/main/CONTRIBUTING.md), [site](https://example.com)",
  );
});

test("rewriteHref keeps absolute links and fragments, and warns about missing files", () => {
  const warnings: string[] = [];
  const from = { source: "README.md", page: "docs/index.html" };
  const ctx = context(warnings);
  for (const href of ["https://example.com/a.md", "mailto:a@example.com", "#usage", "//cdn/x.md"]) {
    expect(rewriteHref(href, from, ctx)).toStrictEqual({ href });
  }
  expect(rewriteHref("missing.md", from, ctx)).toStrictEqual({
    href: "missing.html",
    page: "docs/missing.html",
  });
  expect(rewriteHref("../CONTRIBUTING.md", from, ctx)).toStrictEqual({
    href: "../CONTRIBUTING.md",
  });
  expect(warnings.length).toBe(2);
});

test("rendered site checks page links, fragments and screenshots", () => {
  const pages = new Map([
    ["index.html", '<a href="docs/">Docs</a><img src="screenshots/editor.png" alt="Editor">'],
    ["docs/index.html", '<h1 id="docs">Docs</h1><a href="#docs">Top</a><a href="../">Home</a>'],
  ]);
  const files = new Set([...pages.keys(), "screenshots/editor.png"]);
  expect(brokenOutputLinks(pages, files)).toStrictEqual([]);
  pages.set(
    "docs/bad.html",
    '<a href="absent.html">Missing</a><a href="./#unknown">Bad anchor</a><img src="absent.png"><link rel="stylesheet" href="absent.css">',
  );
  files.add("docs/bad.html");
  expect(brokenOutputLinks(pages, files).length).toBe(4);
});

test("brokenOutputLinks follows links that start with the site's path", () => {
  const pages = new Map([["404.html", '<a href="/quaso/">Home</a><script src="/quaso/site.js">']]);
  const files = new Set(["404.html", "index.html", "site.js"]);
  expect(brokenOutputLinks(pages, files, "/quaso/")).toStrictEqual([]);
  pages.set("bad.html", '<a href="/docs/">Docs</a><script src="absent.js">');
  expect(brokenOutputLinks(pages, files, "/quaso/")).toStrictEqual([
    'bad.html: "/docs/" leads outside the site',
    'bad.html: "absent.js" leads to missing output absent.js',
  ]);
});
