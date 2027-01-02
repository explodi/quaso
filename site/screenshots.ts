// SPDX-License-Identifier: MIT
/**
 * Takes the website's pictures of the real app and the example game, offline and without an
 * LLM key: `node site/screenshots.ts`. The text in them is sample data (screenshot_fixture.ts).
 * Install the game first: `npm ci --prefix examples/demo-game`.
 */
import { mkdir } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { TextValue } from "@quaso/core";
import type { Page } from "puppeteer";
import { createServer } from "vite";
import { ensureWebsiteBuilt, openBrowser, waitFor, WEB_DIST } from "../e2e/_setup.ts";
import { type App, createApp } from "../packages/server/src/app.ts";
import { serve } from "../packages/server/src/http/serve.ts";
import { memoryLogger, testConfig } from "../packages/server/src/testing/helpers.ts";
import { realService } from "../packages/server/src/testing/real_service.ts";
import { screenshotProvider, seedScreenshotProject, translator } from "./screenshot_fixture.ts";

const OUT = fileURLToPath(new URL("./public/screenshots/", import.meta.url));
const GAME = fileURLToPath(new URL("../examples/demo-game/", import.meta.url));

interface View {
  name: string;
  path: string;
  /** Text the page shows once it has loaded. */
  ready: string;
  theme?: "dark";
  height?: number;
  width?: number;
  viewer?: "visitor" | "contributor";
}

await ensureWebsiteBuilt();
await mkdir(OUT, { recursive: true });
const translations = new Map<string, TextValue>();
const real = await realService({
  dev: true,
  provider: screenshotProvider(translations),
});
let app: App;
const server = await serve({ hostname: "127.0.0.1", port: 0 }, (request) => app(request));
const url = `http://127.0.0.1:${server.port}`;
const browser = await openBrowser();
try {
  const project = await seedScreenshotProject(real.service, GAME, translations);
  app = createApp({
    config: testConfig({ QUASO_DEV: "1", PUBLIC_URL: url, WEB_DIR: WEB_DIST }),
    service: real.service,
    log: memoryLogger(),
  });
  const editor = `/translate/en?file=game.json&id=${project.body}`;
  const views: View[] = [
    { name: "dashboard", path: "/", ready: "Top proofreaders", viewer: "visitor" },
    {
      name: "proofread-mobile",
      path: `/translate/en?state=green&id=${project.body}`,
      ready: "Looks good",
      width: 390,
      height: 844,
      viewer: "contributor",
    },
    { name: "editor-en", path: editor, ready: "Collect {total} pats of butter" },
    { name: "editor-dark", path: editor, ready: "Collect {total} pats of butter", theme: "dark" },
    {
      name: "editor-gender",
      path: `/translate/en?file=game.json&id=${project.thanks}`,
      ready: "Thank you, Madam Mayor!",
      height: 1280,
    },
    { name: "review", path: "/review", ready: "One more slice!" },
    { name: "glossary", path: "/glossary", ready: "pats of butter" },
    { name: "team", path: "/team", ready: "Alex" },
    { name: "jobs", path: "/jobs", ready: "Job #1" },
    { name: "settings-ai", path: "/settings?section=llm", ready: "AI translation" },
  ];
  for (const view of views) await captureView(view);
  await captureGame(new Map(project.gameFiles.map((file) => [file.path, file.content])));
} finally {
  await browser.close();
  await server.shutdown();
  real.close();
}

/** Opens a page in its own profile, runs `capture`, and fails on any error in the page. */
async function withPage(height: number, capture: (page: Page) => Promise<void>) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({ width: 1440, height, deviceScaleFactor: 1 });
  const problems: string[] = [];
  page.on("pageerror", (event) => problems.push(String(event)));
  await capture(page);
  if (problems.length > 0) throw new Error(problems.join("\n"));
  await context.close();
}

async function captureView({ name, path, ready, theme, height, width, viewer }: View) {
  await withPage(height ?? 960, async (page) => {
    await page.evaluateOnNewDocument(
      (value) => localStorage.setItem("quaso.theme", value),
      theme ?? "light",
    );
    if (width) await page.setViewport({ width, height: height ?? 960 });
    if (viewer === "contributor") {
      await page.goto(url);
      await page.evaluate(async (credentials) => {
        const response = await fetch("/api/v1/auth/signin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(credentials),
        });
        if (!response.ok) throw new Error(`Sign-in failed (${response.status})`);
      }, translator);
    } else if (viewer !== "visitor") {
      await page.goto(`${url}/auth/dev-login`, { waitUntil: "networkidle0" });
    }
    await page.goto(url + path, { waitUntil: "networkidle0" });
    await waitFor(
      page,
      (text: string) => {
        const inputs = [...document.querySelectorAll("textarea")].map((input) => input.value);
        return [document.querySelector("main")?.textContent, ...inputs].join(" ").includes(text);
      },
      [ready],
    );
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: join(OUT, `${name}.webp`), type: "webp", quality: 92 });
    console.log(`Captured ${name}.webp`);
  });
}

/** The real game, built from the files that Quaso exports, without changing the game's own. */
async function captureGame(english: Map<string, string>) {
  const locale = join(GAME, "src/locales/en/");
  const game = await createServer({
    configFile: false,
    root: GAME,
    logLevel: "error",
    server: { host: "127.0.0.1", port: 0 },
    plugins: [
      {
        name: "quaso-screenshot-translations",
        enforce: "pre",
        load(id) {
          const path = id.split("?")[0];
          return path.startsWith(locale) ? english.get(path.slice(locale.length)) : undefined;
        },
      },
    ],
  });
  await game.listen();
  const { port } = game.httpServer!.address() as AddressInfo;
  try {
    await withPage(1100, async (page) => {
      await page.goto(`http://127.0.0.1:${port}/?lang=en`, { waitUntil: "networkidle0" });
      await page.locator("#confirm-character").click();
      await waitFor(page, () =>
        document.getElementById("start")?.textContent?.includes("Let's go!"),
      );
      await page.evaluate(() => document.fonts.ready);
      const shell = await page.waitForSelector(".game-shell");
      await shell!.screenshot({ path: join(OUT, "quaso-quest.png") });
      console.log("Captured quaso-quest.png");
    });
  } finally {
    await game.close();
  }
}
