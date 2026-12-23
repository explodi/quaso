// SPDX-License-Identifier: MIT
/**
 * Turns a Markdown file of docs/ into a page's HTML. Everything happens at build time: code
 * colours, tabs, callouts and heading links are plain HTML and CSS in the finished page.
 */
import { highlightText, type ShjLanguage } from "@speed-highlight/core";
import { Marked, type Tokens } from "marked";
import { gfmHeadingId } from "marked-gfm-heading-id";
import { type LinkContext, type LinkSource, rewriteLinks, unescapeHtml } from "./links.ts";

export interface Heading {
  id: string;
  text: string;
  level: number;
}

/** A page's text from one heading to the next, for the search index. */
export interface Section {
  /** The heading's ID and text; both are empty for the text under the title. */
  id: string;
  heading: string;
  text: string;
}

export interface RenderedDoc {
  html: string;
  title: string;
  /** The first paragraph, shortened, for search engines and link previews. */
  description?: string;
  /** The second and third level headings, for "On this page". */
  headings: Heading[];
  sections: Section[];
}

/** Our code fences' languages, by the name of their highlighter. Others stay plain. */
const HIGHLIGHTERS: Record<string, ShjLanguage> = {
  sh: "bash",
  dotenv: "bash",
  powershell: "bash",
  json: "json",
  yaml: "yaml",
  js: "js",
  ts: "ts",
  tsx: "ts",
  sql: "sql",
  dockerfile: "docker",
  toml: "toml",
};

async function highlightCode(token: { type: string }): Promise<void> {
  if (token.type !== "code") return;
  const code = token as Tokens.Code;
  const highlighter = HIGHLIGHTERS[code.lang ?? ""];
  if (!highlighter) return;
  code.text = await highlightText(code.text, highlighter, false);
  code.escaped = true;
}

const marked = new Marked(gfmHeadingId(), { async: true, walkTokens: highlightCode });

/** Render one document at a time: the heading IDs' counter is shared by all of them. */
export async function renderDocument(
  markdown: string,
  from: LinkSource,
  context: LinkContext,
): Promise<RenderedDoc> {
  const plain = await marked.parse(markdown);
  const body = rewriteLinks(renderTabs(renderCallouts(plain)), from, context);
  return {
    html: linkHeadings(frameWideContent(body)),
    title: headingsOf(body, "1")[0]?.text ?? titleFromName(from.source),
    description: firstParagraph(body),
    headings: headingsOf(body, "[23]"),
    sections: sectionsOf(plain),
  };
}

/**
 * Turns each region of rendered Markdown between `<!-- tabs -->` and `<!-- /tabs -->` into
 * tabs: one per heading at the level of the region's first heading, named by the heading.
 * On GitHub, where comments are invisible, the region reads as one subsection per tab.
 *
 * The tabs are radio buttons, each followed by its label and its panel, so they work
 * without JavaScript: CSS shows the panel after the checked button.
 */
export function renderTabs(html: string): string {
  let group = 0;
  return html.replace(/<!-- tabs -->([\s\S]*?)<!-- \/tabs -->/g, (_region, content: string) => {
    group++;
    const level = /<h([1-6])\b/.exec(content)?.[1];
    const [before, ...sections] = content.split(new RegExp(`(?=<h${level}\\b)`));
    if (level === undefined || before.trim() !== "") {
      throw new Error("A tabs region must start with a heading for its first tab.");
    }
    const tabs = sections.map((section, index) => {
      const [, attributes, title, panel] = new RegExp(
        `^<h${level}([^>]*)>([\\s\\S]*?)</h${level}>([\\s\\S]*)$`,
      ).exec(section)!;
      const headingId = /\bid="([^"]*)"/.exec(attributes)?.[1];
      const input = `tabs-${group}-${index + 1}`;
      return (
        `<input type="radio" class="doc-tab-input" name="tabs-${group}" id="${input}"` +
        `${index === 0 ? " checked" : ""}>` +
        `<label class="tab doc-tab" for="${input}">${title}</label>` +
        `<div class="doc-tab-panel"${headingId ? ` id="${headingId}"` : ""}>${panel}</div>`
      );
    });
    return `<div class="doc-tabs">${tabs.join("")}</div>`;
  });
}

const CALLOUTS: Record<string, string> = {
  NOTE: "Note",
  TIP: "Tip",
  IMPORTANT: "Important",
  WARNING: "Warning",
  CAUTION: "Caution",
};

/** GitHub's alerts: a quote that starts with `[!NOTE]`, `[!WARNING]` and so on. */
function renderCallouts(html: string): string {
  return html.replace(
    /<blockquote>\s*<p>\[!([A-Z]+)\]\s*([\s\S]*?)<\/blockquote>/g,
    (quote, kind: string, content: string) => {
      const title = CALLOUTS[kind];
      if (!title) return quote;
      return (
        `<div class="callout callout-${kind.toLowerCase()}" role="note">` +
        `<p class="callout-title">${title}</p><p>${content}</div>`
      );
    },
  );
}

/** Frames for what can be wider than the page: tables scroll, and code gets a copy button. */
function frameWideContent(html: string): string {
  return html
    .replace(/<table>[\s\S]*?<\/table>/g, (table) => `<div class="table-scroll">${table}</div>`)
    .replace(/<pre>[\s\S]*?<\/pre>/g, (pre) => `<div class="code-block">${pre}</div>`);
}

function linkHeadings(html: string): string {
  return html.replace(
    /<h([2-4]) id="([^"]*)">([\s\S]*?)<\/h\1>/g,
    (_heading, level: string, id: string, title: string) =>
      `<h${level} id="${id}">${title}` +
      `<a class="heading-anchor" href="#${id}" aria-label="Link to this section">#</a></h${level}>`,
  );
}

/** The headings at the levels that `levels`, part of a regular expression, matches. */
function headingsOf(html: string, levels: string): Heading[] {
  const found = html.matchAll(new RegExp(`<h(${levels}) id="([^"]*)">([\\s\\S]*?)</h\\1>`, "g"));
  return [...found].map(([, level, id, title]) => ({
    id: unescapeHtml(id),
    text: textOf(title),
    level: Number(level),
  }));
}

/** The page's text, cut at every heading a reader can link to. */
function sectionsOf(html: string): Section[] {
  const parts = html.split(/(?=<h[2-4] id=")/);
  return parts.map((part) => {
    const heading = /^<h([2-4]) id="([^"]*)">([\s\S]*?)<\/h\1>/.exec(part);
    if (!heading) {
      const intro = part.replace(/<h1[^>]*>[\s\S]*?<\/h1>/, "");
      return { id: "", heading: "", text: textOf(intro) };
    }
    return {
      id: unescapeHtml(heading[2]),
      heading: textOf(heading[3]),
      text: textOf(part.slice(heading[0].length)),
    };
  });
}

/** Text as people read it. Blocks and table cells are separated, so their words don't join. */
function textOf(html: string): string {
  const spaced = html.replace(/<!--[\s\S]*?-->/g, "").replace(/<\/(?:p|li|td|th|pre)>/g, " ");
  return unescapeHtml(spaced.replace(/<[^>]*>/g, ""))
    .replace(/\s+/g, " ")
    .trim();
}

function firstParagraph(html: string): string | undefined {
  const text = textOf(/<p>([\s\S]*?)<\/p>/.exec(html)?.[1] ?? "");
  if (text === "") return undefined;
  return text.length <= 160 ? text : `${text.slice(0, 157).replace(/\s+\S*$/, "")}…`;
}

function titleFromName(source: string): string {
  const name = source.replace(/^.*\//, "").replace(/\.md$/i, "").replace(/[-_]+/g, " ");
  if (name === "README") return "Documentation";
  return name.charAt(0).toUpperCase() + name.slice(1);
}
