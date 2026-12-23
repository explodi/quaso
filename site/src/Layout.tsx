// SPDX-License-Identifier: MIT
import { A, Button, Kbd, SearchIcon, Wordmark } from "@quaso/design-system";
/**
 * The frame around every page: the HTML document (pre-rendering only) and the header,
 * navigation and footer (pre-rendering and the development server).
 */
import type { ReactNode } from "react";
import {
  DOCS_HOME,
  HOME,
  LLMS_TXT,
  relativeHref,
  repositoryFileUrl,
  SITE_JS,
  siteUrlOf,
  SOCIAL_CARD,
} from "./paths.ts";

/** What the build knows about where it publishes the site. A fork gets its own values. */
export interface SiteInfo {
  /** The site's public address, such as `https://<org>.github.io/quaso`, if it is known. */
  siteUrl?: string;
  /** The repository on GitHub, such as `https://github.com/<org>/quaso`, if it is known. */
  repositoryUrl?: string;
  /** Quaso's version, such as `1.0.120`. */
  version?: string;
}

export interface DocumentProps {
  /** The page's output path, such as `docs/cli.html`; links are relative to it. */
  page: string;
  title: string;
  description: string;
  site: SiteInfo;
  /** Style sheets, as output paths such as `assets/site.css`. */
  stylesheets: string[];
  /** The same page as Markdown, as an output path. */
  markdown?: string;
  /** For pages without an address of their own, such as 404.html. */
  unlisted?: boolean;
  children: ReactNode;
}

/** The complete document for the static site, using the system color preference. */
export function Document({
  page,
  title,
  description,
  site,
  stylesheets,
  markdown,
  unlisted,
  children,
}: DocumentProps) {
  const address = unlisted ? undefined : siteUrlOf(site.siteUrl, page);
  const card = siteUrlOf(site.siteUrl, SOCIAL_CARD);
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{title}</title>
        <meta name="description" content={description} />
        <meta name="color-scheme" content="light dark" />
        {unlisted && <meta name="robots" content="noindex" />}
        {address && <link rel="canonical" href={address} />}
        {address && <meta property="og:url" content={address} />}
        <meta property="og:site_name" content="Quaso" />
        <meta property="og:type" content={page === HOME ? "website" : "article"} />
        <meta property="og:title" content={title} />
        <meta property="og:description" content={description} />
        {card && (
          <>
            <meta property="og:image" content={card} />
            <meta property="og:image:width" content="1200" />
            <meta property="og:image:height" content="630" />
            <meta
              property="og:image:alt"
              content="Quaso’s croissant cat with a suitcase of flags. Ship every language today. Proofread tomorrow."
            />
            <meta name="twitter:card" content="summary_large_image" />
          </>
        )}
        <link rel="icon" type="image/svg+xml" href={relativeHref(page, "assets/quaso-cat.svg")} />
        <link rel="apple-touch-icon" href={relativeHref(page, "apple-touch-icon.png")} />
        <link
          rel="preload"
          as="font"
          type="font/ttf"
          crossOrigin="anonymous"
          href={relativeHref(page, "assets/jersey-25.ttf")}
        />
        {stylesheets.map((sheet) => (
          <link key={sheet} rel="stylesheet" href={relativeHref(page, sheet)} />
        ))}
        {markdown && (
          <link rel="alternate" type="text/markdown" href={relativeHref(page, markdown)} />
        )}
        <script type="module" src={relativeHref(page, SITE_JS)} />
      </head>
      <body>{children}</body>
    </html>
  );
}

export interface ShellProps {
  /** The page's output path, such as `docs/cli.html`; links are relative to it. */
  page: string;
  /** The part of the site the page belongs to, highlighted in the navigation. */
  section: "home" | "docs" | "none";
  site: SiteInfo;
  children: ReactNode;
}

/** The skip link, header, main content and footer: the body of every page. */
export function Shell({ page, section, site, children }: ShellProps) {
  const { repositoryUrl, version } = site;
  const current = (target: string, inSection: boolean) =>
    page === target ? "page" : inSection ? "true" : undefined;
  return (
    <>
      <A className="skip-link" href="#site-content">
        Skip to content
      </A>
      <header className={section === "docs" ? "site-header site-header-wide" : "site-header"}>
        <div className="container site-header-inner">
          <A className="site-brand" href={relativeHref(page, HOME)} aria-label="Quaso home">
            <Wordmark />
          </A>
          {section !== "home" && (
            <Button className="search-open" icon={<SearchIcon />}>
              <span className="search-open-label">Search</span>
              <Kbd aria-hidden="true">/</Kbd>
            </Button>
          )}
          <nav aria-label="Main">
            <ul className="site-nav">
              {section === "home" ? (
                <>
                  <li>
                    <A href="#ways-to-run">Ways to run it</A>
                  </li>
                  <li>
                    <A href="#how-it-works">How it works</A>
                  </li>
                </>
              ) : (
                <li>
                  <A href={relativeHref(page, HOME)}>Home</A>
                </li>
              )}
              <li>
                <A
                  href={relativeHref(page, DOCS_HOME)}
                  aria-current={current(DOCS_HOME, section === "docs")}
                >
                  Docs
                </A>
              </li>
              {repositoryUrl && (
                <li>
                  <A href={repositoryUrl}>
                    GitHub <span aria-hidden="true">↗</span>
                  </A>
                </li>
              )}
            </ul>
          </nav>
        </div>
      </header>
      <main id="site-content" tabIndex={-1}>
        {children}
      </main>
      <footer className="site-footer">
        <div className="container">
          <ul className="footer-links">
            <li>
              <A href={relativeHref(page, DOCS_HOME)}>Docs</A>
            </li>
            {repositoryUrl && (
              <>
                <li>
                  <A href={repositoryUrl}>GitHub</A>
                </li>
                <li>
                  <A href={repositoryFileUrl(repositoryUrl, "LICENSE")}>MIT licence</A>
                </li>
                <li>
                  <A href={repositoryFileUrl(repositoryUrl, "CHANGELOG.md")}>
                    {version ? `Quaso ${version}` : "Changelog"}
                  </A>
                </li>
              </>
            )}
            <li>
              <A href={relativeHref(page, LLMS_TXT)}>llms.txt</A>
            </li>
          </ul>
          <span className="footer-note">Made with care. And a little butter.</span>
        </div>
      </footer>
    </>
  );
}
