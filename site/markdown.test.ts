// SPDX-License-Identifier: MIT
import { expect, test } from "vitest";
import type { LinkContext } from "./links.ts";
import { renderDocument, renderTabs } from "./markdown.ts";

const FROM = { source: "guide.md", page: "docs/guide.html" };
const CONTEXT: LinkContext = { kind: () => "file", warn: () => {} };

test("renderDocument reads the title, description, headings and sections", async () => {
  const markdown = `# The *guide*

Translate \`game.json\` & ship.

## Install

Run it.

### On Windows

Use PowerShell.

#### Details

Small print.
`;
  const doc = await renderDocument(markdown, FROM, CONTEXT);
  expect(doc.title).toBe("The guide");
  expect(doc.description).toBe("Translate game.json & ship.");
  expect(doc.headings).toStrictEqual([
    { id: "install", text: "Install", level: 2 },
    { id: "on-windows", text: "On Windows", level: 3 },
  ]);
  expect(doc.sections).toStrictEqual([
    { id: "", heading: "", text: "Translate game.json & ship." },
    { id: "install", heading: "Install", text: "Run it." },
    { id: "on-windows", heading: "On Windows", text: "Use PowerShell." },
    { id: "details", heading: "Details", text: "Small print." },
  ]);
});

test("renderDocument links each heading to itself", async () => {
  const doc = await renderDocument("# Guide\n\n## Install\n", FROM, CONTEXT);
  expect(doc.html).toContain(
    '<h2 id="install">Install<a class="heading-anchor" href="#install" aria-label="Link to this section">#</a></h2>',
  );
});

test("renderDocument colours code, and escapes it", async () => {
  const doc = await renderDocument('```json\n{ "a": "<b>" }\n```\n', FROM, CONTEXT);
  expect(doc.html).toContain('<div class="code-block"><pre><code class="language-json">');
  expect(doc.html).toContain("shj-syn-");
  expect(doc.html).toContain("&lt;b&gt;");
  expect(doc.html).not.toContain("<b>");
});

test("renderDocument leaves code in an unknown language plain", async () => {
  const doc = await renderDocument("```text\nWrote <3> files\n```\n", FROM, CONTEXT);
  expect(doc.html).toContain('<code class="language-text">Wrote &lt;3&gt; files');
});

test("renderDocument turns GitHub's alerts into callouts, and keeps other quotes", async () => {
  const markdown = "> [!WARNING]\n> Anyone can read it.\n\nThen:\n\n> A quote.\n";
  const doc = await renderDocument(markdown, FROM, CONTEXT);
  expect(doc.html).toContain(
    '<div class="callout callout-warning" role="note"><p class="callout-title">Warning</p><p>Anyone can read it.</p>',
  );
  expect(doc.html).toContain("<blockquote>\n<p>A quote.</p>");
});

test("renderDocument lets wide tables scroll", async () => {
  const doc = await renderDocument("| A |\n| - |\n| 1 |\n", FROM, CONTEXT);
  expect(doc.html).toContain('<div class="table-scroll"><table>');
});

test("renderTabs makes a tab of each heading in a tabs region", () => {
  const html =
    "<p>Pick one:</p>\n<!-- tabs -->\n" +
    '<h3 id="docker-compose">Docker Compose</h3>\n<p>On a VM.</p>\n' +
    '<h3 id="cloudflare">Cloudflare</h3>\n<p>On Workers.</p>\n<h4 id="details">Details</h4>\n' +
    "<!-- /tabs -->\n<p>Then sign in.</p>";
  expect(renderTabs(html)).toStrictEqual(
    "<p>Pick one:</p>\n" +
      '<div class="doc-tabs">' +
      '<input type="radio" class="doc-tab-input" name="tabs-1" id="tabs-1-1" checked>' +
      '<label class="tab doc-tab" for="tabs-1-1">Docker Compose</label>' +
      '<div class="doc-tab-panel" id="docker-compose">\n<p>On a VM.</p>\n</div>' +
      '<input type="radio" class="doc-tab-input" name="tabs-1" id="tabs-1-2">' +
      '<label class="tab doc-tab" for="tabs-1-2">Cloudflare</label>' +
      '<div class="doc-tab-panel" id="cloudflare">\n<p>On Workers.</p>\n<h4 id="details">Details</h4>\n</div>' +
      "</div>\n<p>Then sign in.</p>",
  );
});

test("renderTabs numbers the regions of a page, and refuses text before the first tab", () => {
  const region = "<!-- tabs -->\n<h3>One</h3>\n<p>1</p>\n<!-- /tabs -->\n";
  const twice = renderTabs(region + region);
  expect(twice).toContain('name="tabs-1"');
  expect(twice).toContain('name="tabs-2"');
  expect(() => renderTabs("<!-- tabs -->\n<p>Stray</p>\n<h3>One</h3>\n<!-- /tabs -->")).toThrow();
});
