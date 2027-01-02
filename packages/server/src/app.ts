// SPDX-License-Identifier: MIT
/** The Node host serves all API routes, including local SQLite backups. */
import { type App, type AppOptions, createHttpHandler } from "./handler.ts";
import { API_ROUTES } from "./routes/api.ts";
import { siteRoutes } from "./routes/site.ts";
import { VERSION } from "./version.ts";
import { createWebHandler } from "./static.ts";

export type { App, AppOptions };

export function createApp(options: AppOptions): App {
  const routes = siteRoutes({
    service: options.service,
    log: options.log,
    version: options.version ?? VERSION,
    publicUrl: options.config.publicUrl,
    apiRoutes: API_ROUTES,
    storage: options.storage ?? "local",
  });
  return createHttpHandler(options, API_ROUTES, {
    routes,
    web: createWebHandler(options.config.webDir),
  });
}
