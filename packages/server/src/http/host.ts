// SPDX-License-Identifier: MIT
import { isIP } from "node:net";

const LOCAL_SUFFIXES = [".localhost", ".local", ".internal", ".lan", ".home.arpa"];

/**
 * Whether a `Host` header names something no website can own: an IP address, or a name that
 * exists only on this machine or its network, such as `localhost`, `nas` or `nas.local`.
 */
export function isLocalHost(host: string): boolean {
  const hostname = URL.parse(`http://${host}`)?.hostname;
  if (!hostname) return false;
  const isAddress = isIP(hostname) !== 0 || hostname.startsWith("[");
  const isSingleName = !hostname.includes(".");
  return isAddress || isSingleName || LOCAL_SUFFIXES.some((suffix) => hostname.endsWith(suffix));
}
