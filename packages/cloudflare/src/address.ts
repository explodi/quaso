// SPDX-License-Identifier: MIT
/** The address people use: `PUBLIC_URL`, or without one the address the request came to. */
export function publicOrigin(env: Pick<Env, "PUBLIC_URL">, url: string): string {
  const configured = env.PUBLIC_URL?.trim().replace(/\/+$/, "");
  return configured || new URL(url).origin;
}
