// SPDX-License-Identifier: MIT
import { assert, expect, test } from "vitest";
import { llmsText, navigationGroups, redirectPages, searchIndex } from "./build.ts";
import { docPagePath, relativeHref, siteUrlOf } from "./src/paths.ts";
import { type DocOptions, renderDoc, renderLanding, renderNotFound } from "./src/prerender.tsx";

test("docPagePath maps Markdown files in docs/ to pages", () => {
  expect(docPagePath("README.md")).toBe("docs/index.html");
  expect(docPagePath("cli.md")).toBe("docs/cli.html");
  expect(docPagePath("contributing/architecture.md")).toStrictEqual(
    "docs/contributing/architecture.html",
  );
  expect(docPagePath("contributing/README.md")).toBe("docs/contributing/index.html");
});

test("relativeHref links pages relatively, and index pages as folders", () => {
  expect(relativeHref("index.html", "index.html")).toBe("./");
  expect(relativeHref("index.html", "docs/index.html")).toBe("docs/");
  expect(relativeHref("docs/index.html", "index.html")).toBe("../");
  expect(relativeHref("docs/index.html", "docs/index.html")).toBe("./");
  expect(relativeHref("docs/index.html", "assets/site.css")).toBe("../assets/site.css");
  expect(relativeHref("docs/contributing/architecture.html", "docs/cli.html")).toStrictEqual(
    "../cli.html",
  );
  expect(relativeHref("docs/cli.html", "docs/contributing/architecture.html")).toStrictEqual(
    "contributing/architecture.html",
  );
});

test("siteUrlOf gives a page's public address, when the site has one", () => {
  const site = "https://org.github.io/quaso";
  expect(siteUrlOf(site, "index.html")).toBe("https://org.github.io/quaso/");
  expect(siteUrlOf(site, "docs/index.html")).toBe("https://org.github.io/quaso/docs/");
  expect(siteUrlOf(site, "docs/cli.html")).toBe("https://org.github.io/quaso/docs/cli.html");
  expect(siteUrlOf(undefined, "docs/cli.html")).toBe(undefined);
});

const SITE = {
  version: "1.0.120",
  siteUrl: "https://org.github.io/quaso",
  repositoryUrl: "https://github.com/org/quaso",
};

const DOC: DocOptions = {
  page: "docs/contributing/testing.html",
  title: "Testing",
  description: "How we test.",
  html: '<h1 id="testing">Testing</h1>',
  headings: [
    { id: "unit", text: "Unit tests", level: 2 },
    { id: "browser", text: "Browser tests", level: 2 },
  ],
  navigation: [
    { title: "Get started", links: [{ page: "docs/index.html", title: "Quick start" }] },
    {
      title: "Contribute",
      collapsed: true,
      links: [
        { page: "docs/contributing/testing.html", title: "Testing" },
        { page: "docs/releasing.html", title: "Releases" },
      ],
    },
  ],
  markdown: "docs/contributing/testing.md",
  editUrl: "https://github.com/org/quaso/edit/main/docs/contributing/testing.md",
  site: SITE,
};

test("a guide has its text, its place among the guides, and links to its source", () => {
  const html = renderDoc(DOC);
  expect(html).toContain("<title>Testing · Quaso</title>");
  expect(html).toContain('<h1 id="testing">Testing</h1>');
  expect(html).toContain('href="#browser"');
  expect(html).toContain('rel="prev" href="../"');
  expect(html).toContain('rel="next" href="../releasing.html"');
  expect(html).toContain('href="testing.md"');
  expect(html).toContain(`href="${DOC.editUrl}"`);
  expect(html).toContain("Quaso 1.0.120");
});

test("a guide loads one script, and shared styles from a nested folder", () => {
  const html = renderDoc(DOC);
  expect(html.match(/<script/g)).toStrictEqual(["<script"]);
  expect(html).toContain('<script type="module" src="../../assets/site.js"></script>');
  expect(html).toContain('href="../../assets/site.css"');
  expect(html).toContain('href="../../assets/gfm.css"');
  expect(html).toContain('class="skip-link" href="#site-content"');
  expect(html).toContain('id="site-content" tabindex="-1"');
});

test("link previews need the site's address", () => {
  const listed = renderDoc(DOC);
  expect(listed).toContain(
    '<link rel="canonical" href="https://org.github.io/quaso/docs/contributing/testing.html"/>',
  );
  expect(listed).toContain(
    '<meta property="og:image" content="https://org.github.io/quaso/social-card.png"/>',
  );
  const local = renderDoc({ ...DOC, site: { version: "1.0.0" } });
  expect(local).not.toContain("canonical");
  expect(local).not.toContain("og:image");
});

test("the landing page starts with the command line, and says that a server is public", () => {
  const html = renderLanding(SITE);
  expect(html).toContain("npm install --save-dev @quaso-i18n/cli");
  expect(html).toContain("npx quaso init --languages de,fr,ja");
  expect(html).toContain("npx wrangler deploy");
  expect(html).toContain("A server is public.");
  expect(html).toContain('href="docs/quickstart.html"');
});

test("the page for missing addresses works at any address of the site", () => {
  const html = renderNotFound("/quaso/", SITE);
  expect(html).toContain('href="/quaso/docs/"');
  expect(html).toContain('src="/quaso/assets/site.js"');
  expect(html).toContain('href="#site-content"');
  expect(html).toContain('<meta name="robots" content="noindex"/>');
  expect(html).not.toContain("canonical");
});

test("navigationGroups titles the sidebar's pages", () => {
  const docs = [
    { source: "README.md", title: "Quick start" },
    { source: "contributing/testing.md", title: "Testing" },
  ];
  const groups = [
    { title: "Get started", sources: ["README.md"] },
    { title: "Contribute", collapsed: true, sources: ["contributing/testing.md"] },
  ];
  expect(navigationGroups(groups, docs)).toStrictEqual([
    {
      title: "Get started",
      collapsed: undefined,
      links: [{ page: "docs/index.html", title: "Quick start" }],
    },
    {
      title: "Contribute",
      collapsed: true,
      links: [{ page: "docs/contributing/testing.html", title: "Testing" }],
    },
  ]);
});

test("navigationGroups refuses pages missing from the sidebar, and entries without a page", async () => {
  const docs = [
    { source: "README.md", title: "Quick start" },
    { source: "cli.md", title: "The CLI" },
  ];
  const groups = [{ title: "Get started", sources: ["README.md", "README.md", "gone.md"] }];
  const error = await Promise.try(() => navigationGroups(groups, docs)).catch(
    (error: unknown) => error,
  );
  assert(error instanceof Error);
  expect(error.message).toContain("navigation.ts lists docs/gone.md, which is missing");
  expect(error.message).toContain("navigation.ts lists docs/README.md more than once");
  expect(error.message).toContain("docs/cli.md is missing from navigation.ts");
});

const GUIDES = [
  { source: "quickstart.md", title: "Quick <start>" },
  { source: "backups.md", title: "Backups" },
];

test("redirectPages leads old addresses to the new ones", () => {
  const moved = { "old/start.md": "quickstart.md", "operations.md": "backups.md#restore" };
  const pages = redirectPages(moved, GUIDES, "https://org.github.io/quaso");
  expect([...pages.keys()]).toStrictEqual(["docs/old/start.html", "docs/operations.html"]);
  const start = pages.get("docs/old/start.html");
  expect(start).toContain('location.replace("../quickstart.html" + location.hash)');
  expect(start).toContain('content="0; url=../quickstart.html"');
  expect(start).toContain('<a href="../quickstart.html">Quick &lt;start></a>');
  expect(start).toContain(
    '<link rel="canonical" href="https://org.github.io/quaso/docs/quickstart.html">',
  );
  expect(pages.get("docs/operations.html")).toContain('location.replace("backups.html#restore")');
});

test("redirectPages refuses a missing target, and an old guide that still exists", () => {
  expect(() => redirectPages({ "old.md": "gone.md" }, GUIDES)).toThrow(
    "docs/old.md moved to docs/gone.md, which is missing",
  );
  expect(() => redirectPages({ "backups.md": "quickstart.md" }, GUIDES)).toThrow(
    "docs/backups.md is in MOVED, but still exists",
  );
});

test("searchIndex has the sections, without lists of links, and marks contributors' guides", () => {
  const docs = [
    {
      source: "cli.md",
      page: "docs/cli.html",
      title: "CLI",
      sections: [
        { id: "", heading: "", text: "Intro." },
        { id: "upload", heading: "Upload", text: "Sends files." },
        { id: "see-also", heading: "See also", text: "Translate in CI" },
      ],
    },
    {
      source: "testing.md",
      page: "docs/testing.html",
      title: "Testing",
      sections: [{ id: "", heading: "", text: "Tests." }],
    },
  ];
  const groups = [
    { title: "Reference", sources: ["cli.md"] },
    { title: "Contribute", collapsed: true, sources: ["testing.md"] },
  ];
  expect(searchIndex(docs, groups)).toStrictEqual([
    { href: "docs/cli.html", page: "CLI", heading: "", text: "Intro." },
    { href: "docs/cli.html#upload", page: "CLI", heading: "Upload", text: "Sends files." },
    { href: "docs/testing.html", page: "Testing", heading: "", text: "Tests.", secondary: true },
  ]);
});

test("llmsText lists each guide's Markdown, in the sidebar's order", () => {
  const docs = [
    { source: "cli.md", markdownPath: "docs/cli.md", title: "CLI", description: "Commands." },
    { source: "README.md", markdownPath: "docs/README.md", title: "Start" },
  ];
  const groups = [{ title: "Guides", sources: ["README.md", "cli.md"] }];
  expect(llmsText(docs, "https://org.github.io/quaso", groups)).toContain(
    "## Guides\n\n" +
      "- [Start](https://org.github.io/quaso/docs/README.md)\n" +
      "- [CLI](https://org.github.io/quaso/docs/cli.md): Commands.\n",
  );
  expect(llmsText(docs, undefined, groups)).toContain("- [Start](docs/README.md)\n");
});
