// SPDX-License-Identifier: MIT
import type { Page } from "puppeteer";
import { expect } from "vitest";

import { ANONYMOUS, SYSTEM, type Service } from "@quaso/service";
import { browserTest, openTab, press, text, waitFor } from "./_setup.ts";

const EMAIL = "queue@example.com";
const PASSWORD = "a long queue test password";
async function prepare(service: Service) {
  const setup = await service.ensureSetupToken(SYSTEM, {});
  await service.completeSetup(ANONYMOUS, {
    token: setup.token!,
    email: EMAIL,
    password: PASSWORD,
    displayName: "Queue Owner",
    projectName: "Queue test",
  });
}

async function signIn(page: Page, email: string) {
  await page.evaluate(
    async (email, password) => {
      const response = await fetch("/api/v1/auth/signin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (!response.ok) throw new Error(`Sign-in ${response.status}`);
    },
    email,
    PASSWORD,
  );
}

browserTest(
  "translation queue stays fixed after saves, recomputes on reload and reaches Done",
  { prepare },
  async ({ server, browser }) => {
    const keys = Array.from({ length: 23 }, (_, index) => `k${String(index + 1).padStart(2, "0")}`);
    await server.api("/sources", {
      method: "POST",
      body: JSON.stringify({
        files: [
          {
            path: "queue.json",
            repoPath: "queue.json",
            content: JSON.stringify(Object.fromEntries(keys.map((key) => [key, key]))),
          },
        ],
        sourceLanguage: "en",
        languages: ["de"],
      }),
    });
    const { page, problems } = await openTab(browser, server, "/signin", (page) =>
      page.setViewport({ width: 1440, height: 1000 }),
    );
    await signIn(page, EMAIL);
    await page.goto(`${server.url}/translate/de`, { waitUntil: "networkidle0" });
    const panel = (key: string) =>
      waitFor(
        page,
        (expected: string) => document.querySelector(".panel-key code")?.textContent === expected,
        [key],
      );
    const save = async (key: string) => {
      await panel(key);
      await page.focus(".pane-panel textarea");
      await page.keyboard.type(`Deutsch ${key}`);
      await waitFor(
        page,
        (expected: string) =>
          document.querySelector<HTMLTextAreaElement>(".pane-panel textarea")?.value ===
            `Deutsch ${expected}` &&
          document.querySelector<HTMLButtonElement>(".panel-actions .btn-primary")?.disabled ===
            false,
        [key],
      );
      await press(page, "Enter", ["Control"]);
    };
    await panel("k01");
    expect(await text(page, ".queue-navigation [role=status]")).toBe("1 / 23");
    await save("k01");
    await save("k02");
    await save("k03");
    await panel("k04");
    expect(await text(page, ".queue-navigation [role=status]")).toBe("4 / 23");
    expect(await text(page, '[data-index="0"] .row-key')).toContain("k01");
    await press(page, "ArrowUp", ["Alt", "Shift"]);
    await panel("k04");
    await press(page, "ArrowDown", ["Alt", "Shift"]);
    await panel("k05");
    await press(page, "ArrowUp", ["Alt", "Shift"]);
    await panel("k04");

    // Save-and-next advances before writes finish; wait until the unload guard allows reload.
    await waitFor(page, () => dispatchEvent(new Event("beforeunload", { cancelable: true })));
    await page.reload({ waitUntil: "domcontentloaded" });
    await panel("k04");
    await waitFor(page, () =>
      document.querySelector('[data-index="0"] .row-key')?.textContent?.includes("k04"),
    );
    expect(await text(page, ".queue-navigation [role=status]")).toBe("1 / 20");
    for (const key of keys.slice(3)) await save(key);
    await waitFor(
      page,
      () => document.querySelector(".queue-navigation [role=status]")?.textContent === "Done",
    );

    await page.click(".strings-filters > summary");
    await page.select(".strings-order select", "file");
    await waitFor(page, () => new URLSearchParams(location.search).get("order") === "file");
    await page.click("#files-toggle");
    await page.click(".pane-files [data-path='queue.json'] .tree-name");
    await waitFor(page, () => new URLSearchParams(location.search).get("file") === "queue.json");
    expect(await page.evaluate(() => new URLSearchParams(location.search).get("order"))).toBe(
      "file",
    );
    await page.click(".editor-bar-end button:last-child");
    await waitFor(page, () =>
      document.querySelector("dialog[open]")?.textContent?.includes("Next string to do"),
    );
    expect(await text(page, "dialog[open]")).toContain("Previous string to do");
    expect(problems).toStrictEqual([]);
  },
);

browserTest(
  "next to do crosses a page of removed strings without changing the opening queue",
  {},
  async ({ server, browser }) => {
    const keys = Array.from(
      { length: 401 },
      (_, index) => `k${String(index + 1).padStart(3, "0")}`,
    );
    const upload = (wanted: string[]) =>
      server.api("/sources", {
        method: "POST",
        body: JSON.stringify({
          files: [
            {
              path: "many.json",
              repoPath: "many.json",
              content: JSON.stringify(Object.fromEntries(wanted.map((key) => [key, key]))),
            },
          ],
          sourceLanguage: "en",
          languages: ["de"],
        }),
      });
    await upload(keys);
    const opening = await server.api<{ ids: number[]; toDo: number }>("/strings/queue?language=de");
    const { page, problems } = await openTab(browser, server, `/translate/de?id=${opening.ids[0]}`);
    await waitFor(
      page,
      () => document.querySelector(".queue-navigation [role=status]")?.textContent === "1 / 401",
    );
    await upload([...keys.slice(0, 200), keys[400]]);
    await page.evaluate((id) => {
      const url = new URL(location.href);
      url.searchParams.set("id", String(id));
      history.pushState(null, "", url);
      dispatchEvent(new PopStateEvent("popstate"));
    }, opening.ids[199]);
    await waitFor(page, () => document.querySelector(".panel-key code")?.textContent === "k200");
    await press(page, "ArrowDown", ["Alt", "Shift"]);
    await waitFor(page, () => document.querySelector(".panel-key code")?.textContent === "k401");
    expect(await text(page, ".queue-navigation [role=status]")).toBe("401 / 401");
    await press(page, "ArrowUp", ["Alt", "Shift"]);
    await waitFor(page, () => document.querySelector(".panel-key code")?.textContent === "k200");
    expect(problems).toStrictEqual([]);
  },
);

async function prepareProofreading(service: Service) {
  await prepare(service);
  await service.upload(SYSTEM, {
    languages: ["de"],
    files: [
      {
        path: "menu.json",
        repoPath: "menu.json",
        content: '{"play":"Start a new game","save":"Save progress"}',
      },
    ],
  });
  await service.importTranslations(SYSTEM, {
    language: "de",
    as: "green",
    files: [{ path: "menu.json", content: '{"play":"Neues Spiel starten","save":"Speichern"}' }],
  });
}

browserTest(
  "on a phone a contributor can proofread, suggest a fix and revisit a pending decision",
  {
    async prepare(service) {
      await prepareProofreading(service);
      const { user } = await service.signUp(ANONYMOUS, {
        email: "reader@example.com",
        password: PASSWORD,
        displayName: "Reader",
      });
      await service.updateMember(SYSTEM, { id: user.id, role: "contributor", languages: ["de"] });
    },
  },
  async ({ server, browser }) => {
    const { page, problems } = await openTab(browser, server, "/signin", (page) =>
      page.setViewport({ width: 360, height: 740, hasTouch: true, isMobile: true }),
    );
    await signIn(page, "reader@example.com");
    await page.goto(`${server.url}/translate/de?state=green`, { waitUntil: "networkidle0" });
    const confirm = ".panel-actions .btn-primary";
    expect(await text(page, confirm)).toBe("Looks good");
    expect(await text(page, ".queue-navigation [role=status]")).toBe("1 / 2");
    expect(
      await page.$eval(confirm, (button) => button.getBoundingClientRect().bottom),
    ).toBeLessThan(740);
    await page.tap(confirm);
    await waitFor(page, () => document.querySelector(".panel-key code")?.textContent === "save");
    await waitFor(page, () => document.activeElement?.id === "panel-heading");
    await waitFor(
      page,
      () => document.querySelector(".panel-actions .btn-primary:enabled") !== null,
    );
    expect(await text(page, ".contribution-count")).toContain("1 sent");
    await page.tap("#translation-text");
    // Reserve room for the on-screen keyboard.
    await page.setViewport({ width: 360, height: 390, hasTouch: true, isMobile: true });
    await waitFor(
      page,
      () =>
        document.activeElement?.id === "translation-text" &&
        document.activeElement.getBoundingClientRect().bottom <= innerHeight,
    );
    await page.evaluate(() =>
      document.querySelector<HTMLTextAreaElement>("#translation-text")!.select(),
    );
    await page.keyboard.type("Fortschritt speichern");
    expect(await text(page, confirm)).toBe("Suggest");
    expect(
      await page.$eval(confirm, (button) => button.getBoundingClientRect().bottom),
    ).toBeLessThanOrEqual(390);
    await page.tap(confirm);
    await page.setViewport({ width: 360, height: 740, hasTouch: true, isMobile: true });
    await waitFor(page, () =>
      document
        .querySelector(".panel-hint[role=status]")
        ?.textContent?.includes("waiting for review"),
    );
    await waitFor(page, () =>
      document.querySelector(".contribution-count")?.textContent?.includes("2 sent"),
    );
    expect(await text(page, ".panel-hint[role=status]")).toContain("Fortschritt speichern");
    await page.tap(".editor-string-navigation button:first-child");
    await waitFor(page, () =>
      document.querySelector(".panel-hint[role=status]")?.textContent?.includes("Looks good"),
    );
    expect(await page.$(confirm)).toBeNull();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
    expect(problems).toStrictEqual([]);
  },
);

browserTest(
  "approving advances through green translations until the review queue is done",
  { prepare: prepareProofreading },
  async ({ server, browser }) => {
    const { page, problems } = await openTab(browser, server, "/signin", (page) =>
      page.setViewport({ width: 320, height: 640, hasTouch: true, isMobile: true }),
    );
    await signIn(page, EMAIL);
    await page.goto(`${server.url}/translate/de?state=green`, { waitUntil: "networkidle0" });
    const confirm = ".panel-actions .btn-primary";
    expect(await text(page, confirm)).toBe("Approve");
    await page.tap(confirm);
    await waitFor(page, () => document.querySelector(".panel-key code")?.textContent === "save");
    await waitFor(
      page,
      () => document.querySelector(".panel-actions .btn-primary:enabled") !== null,
    );
    expect(await text(page, ".contribution-count")).toContain("1 proofread");
    await page.tap(confirm);
    await waitFor(
      page,
      () => document.querySelector(".queue-navigation [role=status]")?.textContent === "Done",
    );
    expect(await text(page, ".contribution-count")).toContain("2 proofread");
    await waitFor(
      page,
      () => document.querySelector(".panel-actions a")?.textContent === "All languages",
    );
    expect(await page.evaluate(() => document.querySelector(".pane-panel")!.scrollWidth)).toBe(320);
    await page.tap(".panel-actions a");
    await page.waitForSelector(".leaderboard summary");
    await page.tap(".leaderboard summary");
    await page.waitForSelector(".leaderboard li", { visible: true });
    expect(await text(page, ".leaderboard bdi")).toBe("Queue Owner");
    expect(await text(page, ".leaderboard strong")).toBe("2");
    expect(await text(page, ".language-done")).toContain("All proofread");
    expect(problems).toStrictEqual([]);
  },
);
