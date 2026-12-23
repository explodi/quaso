// SPDX-License-Identifier: MIT
import { A, H1 } from "@quaso/design-system";
/** The page GitHub Pages shows for an address that has no page. */
import { DOCS_HOME, HOME, relativeHref } from "./paths.ts";

export function NotFound({ page }: { page: string }) {
  return (
    <section className="section not-found" aria-labelledby="not-found-title">
      <div className="container">
        <img
          src={relativeHref(page, "art/quaso-wave.svg")}
          width="240"
          height="192"
          alt="Quaso the croissant cat, waving"
        />
        <div>
          <H1 id="not-found-title">This page wandered off.</H1>
          <p>It may have moved. Search the documentation, or start from one of these pages:</p>
          <ul>
            <li>
              <A href={relativeHref(page, DOCS_HOME)}>The documentation</A>
            </li>
            <li>
              <A href={relativeHref(page, HOME)}>Quaso’s home page</A>
            </li>
          </ul>
        </div>
      </div>
    </section>
  );
}
