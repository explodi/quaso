// SPDX-License-Identifier: MIT
/** Renders whole pages to static HTML with react-dom/server, for build.ts. */
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DocPage, type DocPageProps } from "./DocPage.tsx";
import { Landing } from "./Landing.tsx";
import { Document, Shell, type SiteInfo } from "./Layout.tsx";
import { NotFound } from "./NotFound.tsx";
import { GFM_CSS, HOME, SITE_CSS } from "./paths.ts";

const TITLE = "Quaso: ship every language today, proofread tomorrow";

const DESCRIPTION =
  "Open-source game translation for i18next and ICU MessageFormat. Run it from the command " +
  "line with Gemini or Claude, or host it for your team to proofread.";

const DOCS_DESCRIPTION =
  "Documentation for Quaso, the open-source tool that translates games with an LLM.";

function toHtml(element: ReactElement): string {
  return `<!doctype html>\n${renderToStaticMarkup(element)}\n`;
}

/** The landing page, at index.html. */
export function renderLanding(site: SiteInfo): string {
  return toHtml(
    <Document
      page={HOME}
      title={TITLE}
      description={DESCRIPTION}
      site={site}
      stylesheets={[SITE_CSS]}
    >
      <Shell page={HOME} section="home" site={site}>
        <Landing page={HOME} site={site} />
      </Shell>
    </Document>,
  );
}

export interface DocOptions extends DocPageProps {
  title: string;
  description?: string;
  site: SiteInfo;
}

/** A documentation page. */
export function renderDoc({ title, description, site, ...props }: DocOptions): string {
  return toHtml(
    <Document
      page={props.page}
      title={title.includes("Quaso") ? title : `${title} · Quaso`}
      description={description ?? DOCS_DESCRIPTION}
      site={site}
      stylesheets={[SITE_CSS, GFM_CSS]}
      markdown={props.markdown}
    >
      <Shell page={props.page} section="docs" site={site}>
        <DocPage {...props} />
      </Shell>
    </Document>,
  );
}

/**
 * The page for missing addresses, at 404.html. GitHub Pages serves it at any address, so its
 * links start with `basePath`, the path of the site's root, such as `/quaso/`.
 */
export function renderNotFound(basePath: string, site: SiteInfo): string {
  const page = "404.html";
  const html = toHtml(
    <Document
      page={page}
      title="Page not found · Quaso"
      description={DESCRIPTION}
      site={site}
      stylesheets={[SITE_CSS]}
      unlisted
    >
      <Shell page={page} section="none" site={site}>
        <NotFound page={page} />
      </Shell>
    </Document>,
  );
  return html.replace(
    /\b(href|src)="(?!#|[a-z][\w+.-]*:)(?:\.\/)?([^"]*)"/g,
    (_link, attribute: string, path: string) => `${attribute}="${basePath}${path}"`,
  );
}
