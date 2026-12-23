// SPDX-License-Identifier: MIT
/**
 * An operator updates two numbers: the npm package's, which is this Worker, and the image's, which
 * is the server. A difference doesn't stop the service: it is logged each time the server is about
 * to sleep, and the website's Administration page shows it under "Recent errors".
 */
import { type AdminInfo, VERSION } from "@quaso/core";

/** What to do when the server isn't this Worker's version, or null. */
export function versionProblem(server: unknown): string | null {
  if (server === undefined || server === VERSION) return null;
  return (
    `The Worker is Quaso ${VERSION}, but the server is Quaso ${server}. A busy server is replaced ` +
    "when its jobs finish. If this stays, give the npm package and the image in wrangler.jsonc " +
    "the same version, and deploy again."
  );
}

/** The server's answer for the Administration page, with a version problem as its newest error. */
export async function addVersionProblem(response: Response): Promise<Response> {
  const info = (await response.clone().json()) as AdminInfo;
  const message = versionProblem(info.version);
  if (message === null) return response;
  const headers = new Headers(response.headers);
  headers.delete("Content-Length");
  const recentErrors = [{ at: Date.now(), message }, ...info.recentErrors];
  return Response.json({ ...info, recentErrors }, { headers });
}
