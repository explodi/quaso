// SPDX-License-Identifier: MIT
/**
 * Takes the picture beside shared links to the site, and the icon that phones show for it, from
 * social_card.html: `node site/social_card.ts`. Run it after a change to that file or the brand.
 */
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { openBrowser } from "../e2e/_setup.ts";

const pathOf = (file: string) => fileURLToPath(new URL(file, import.meta.url));

// The brand's pattern is a mask, which browsers refuse to load from a file: address.
const server = await createServer({
  configFile: false,
  root: pathOf("../"),
  server: { host: "127.0.0.1", port: 0 },
});
await server.listen();
const browser = await openBrowser();
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1200, height: 630 });
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }]);
  await page.goto(`${server.resolvedUrls!.local[0]}site/social_card.html`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: pathOf("./public/social-card.png") as `${string}.png`,
  });
  await page.addStyleTag({
    content: "body > * { display: none } #icon { display: grid !important }",
  });
  const icon = await page.$("#icon");
  await icon!.screenshot({ path: pathOf("./public/apple-touch-icon.png") as `${string}.png` });
} finally {
  await browser.close();
  await server.close();
}
