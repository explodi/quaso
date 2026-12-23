// SPDX-License-Identifier: MIT
import { A, Details, Summary } from "@quaso/design-system";
/** A documentation page: Markdown from docs/, rendered to HTML, between its two lists of links. */
import type { Heading } from "../markdown.ts";
import { relativeHref } from "./paths.ts";

export interface DocLink {
  /** The page's output path, such as `docs/cli.html`. */
  page: string;
  title: string;
}

export interface DocGroup {
  title: string;
  links: DocLink[];
  /** Closed until the reader opens it, unless it holds the current page. */
  collapsed?: boolean;
}

export interface DocPageProps {
  /** This page's output path. */
  page: string;
  /** The rendered Markdown: HTML rendered from repository Markdown. */
  html: string;
  headings: Heading[];
  /** Every documentation page, in the sidebar's groups and order. */
  navigation: DocGroup[];
  /** The page as Markdown, as an output path. */
  markdown: string;
  /** Where GitHub edits the Markdown file, if the repository is known. */
  editUrl?: string;
}

export function DocPage(props: DocPageProps) {
  const { page, html, headings, navigation, markdown, editUrl } = props;
  const guides = <GuideList page={page} navigation={navigation} />;
  const contents = <Contents headings={headings} />;
  return (
    <div className="container docs-layout">
      <nav className="docs-nav" aria-label="Documentation">
        {guides}
      </nav>
      <div className="docs-content">
        {/* Phones and narrow windows have the same two lists here, closed. */}
        <Details className="docs-menu docs-menu-guides">
          <Summary>All guides</Summary>
          <nav aria-label="All guides">{guides}</nav>
        </Details>
        {headings.length > 1 && (
          <Details className="docs-menu docs-menu-contents">
            <Summary>On this page</Summary>
            <nav aria-label="Sections of this page">{contents}</nav>
          </Details>
        )}
        <article className="markdown-body" dangerouslySetInnerHTML={{ __html: html }} />
        <Pager page={page} navigation={navigation} />
        <ul className="docs-source">
          {editUrl && (
            <li>
              <A href={editUrl}>Edit this page on GitHub</A>
            </li>
          )}
          <li>
            <A href={relativeHref(page, markdown)}>View as Markdown</A>
          </li>
        </ul>
      </div>
      {headings.length > 1 && (
        <nav className="docs-toc" aria-labelledby="docs-toc-title">
          <p id="docs-toc-title" className="docs-list-title">
            On this page
          </p>
          {contents}
        </nav>
      )}
    </div>
  );
}

function GuideList({ page, navigation }: { page: string; navigation: DocGroup[] }) {
  return navigation.map((group) => {
    const isOpen = !group.collapsed || group.links.some((link) => link.page === page);
    return (
      <Details key={group.title} className="docs-nav-group" open={isOpen}>
        <Summary className="docs-list-title">{group.title}</Summary>
        <ul className="docs-list">
          {group.links.map((link) => (
            <li key={link.page}>
              <A
                href={relativeHref(page, link.page)}
                aria-current={link.page === page ? "page" : undefined}
              >
                {link.title}
              </A>
            </li>
          ))}
        </ul>
      </Details>
    );
  });
}

function Contents({ headings }: { headings: Heading[] }) {
  return (
    <ul className="docs-list">
      {headings.map(({ id, text, level }) => (
        <li key={id} className={level > 2 ? "docs-list-nested" : undefined}>
          <A href={`#${id}`}>{text}</A>
        </li>
      ))}
    </ul>
  );
}

function Pager({ page, navigation }: { page: string; navigation: DocGroup[] }) {
  const pages = navigation.flatMap((group) => group.links);
  const at = pages.findIndex((link) => link.page === page);
  const previous = pages[at - 1];
  const next = pages[at + 1];
  return (
    <nav className="docs-pager" aria-label="Previous and next guide">
      {previous && (
        <A className="docs-previous" rel="prev" href={relativeHref(page, previous.page)}>
          <span className="docs-pager-label">Previous</span>
          {previous.title}
        </A>
      )}
      {next && (
        <A className="docs-next" rel="next" href={relativeHref(page, next.page)}>
          <span className="docs-pager-label">Next</span>
          {next.title}
        </A>
      )}
    </nav>
  );
}
