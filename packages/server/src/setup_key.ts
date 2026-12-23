// SPDX-License-Identifier: MIT
import { type Logger, type ServiceApi, SYSTEM } from "@quaso/service";
import type { Config } from "./config.ts";
import { Signer } from "./sessions.ts";

/**
 * While there is no administrator, makes sure setup has a key: the operator's `SETUP_KEY`,
 * or one the server makes and logs. An operator's own key is never logged.
 */
export async function prepareSetup(
  service: ServiceApi,
  config: Config,
  secretKey: string,
  log: Logger,
) {
  const operatorKey = config.setupKey;
  // Derived rather than stored: it stays the same over restarts, and replaces a SETUP_KEY
  // the operator has removed, which the log must not show.
  const ownKey = await new Signer(secretKey, "setup").sign("setup key");
  const { token } = await service.ensureSetupToken(SYSTEM, { token: operatorKey ?? ownKey });
  if (token === null) return;
  const page = `${config.publicUrl}/setup`;
  if (operatorKey) log.info(`Setup required: open ${page} and enter your SETUP_KEY.`);
  else log.warn(`Setup required: open ${page} and enter this setup key: ${token}`);
}
