// SPDX-License-Identifier: MIT
/** Managing a project: real accounts, real writes and real exports through the browser. */
import { assert, expect } from "vitest";

import type { Page } from "puppeteer";
import {
  ANONYMOUS,
  createFakeTranslator,
  type Service,
  SYSTEM,
  backupJsonStream,
  restoreBackup,
  documentSource,
} from "@quaso/service";
import { realService } from "../packages/server/src/testing/real_service.ts";
import type { BackupDocument } from "@quaso/core";
import type { ExportResult, StringsPage } from "@quaso/core";
import {
  browserTest,
  getStrings,
  openTab,
  press,
  type TestServer,
  text,
  waitFor,
} from "./_setup.ts";

const PASSWORD = "correct horse battery";
const OWNER = "owner@example.com";
const VOLUNTEER = "volunteer@example.com";

browserTest(
  "provider credentials: restore notice, masked replacement and removal",
  {
    serviceOptions: { providerFactory: () => createFakeTranslator() },
    async prepare(service) {
      const source = await realService();
      try {
        await prepare(source.service);
        await source.service.setSecret(SYSTEM, {
          name: "gemini_api_key",
          value: "original-provider-key-7132",
        });
        const document = (await new Response(
          backupJsonStream(source.service, SYSTEM),
        ).json()) as BackupDocument;
        await restoreBackup(service, documentSource(document));
      } finally {
        source.close();
      }
    },
  },
  async ({ server, browser }) => {
    const tab = await openTab(browser, server, "/signin");
    const { page } = tab;
    await signIn(page, server, OWNER);
    await page.goto(`${server.url}/settings?section=llm`, { waitUntil: "networkidle0" });
    expect(await text(page, "main")).toContain("Enter them again: Gemini API key.");
    expect(
      await page.evaluate(
        () =>
          [...document.querySelectorAll<HTMLButtonElement>("button")].find(
            (button) => button.textContent?.trim() === "Test Gemini key",
          )?.disabled,
      ),
    ).toBe(true);
    const value = "replacement-key-should-never-appear-9876";
    await fill(page, "Gemini API key", value);
    expect(
      await page.$eval('input[type="password"]', (input) => (input as HTMLInputElement).value),
    ).toStrictEqual(value);
    await click(page, "Set key");
    await waitFor(page, () =>
      document.querySelector("main")?.textContent?.includes("Set, ending in …9876."),
    );
    expect((await text(page, "main")).includes(value)).toBe(false);
    expect((await text(page, "main")).includes("Enter them again")).toBe(false);
    expect(
      await page.$eval('input[type="password"]', (input) => (input as HTMLInputElement).value),
    ).toBe("");
    await click(page, "Test Gemini key");
    await waitFor(page, () =>
      document.querySelector("main")?.textContent?.includes("Gemini key works. Available models:"),
    );
    expect(await text(page, "main")).toContain("fake");
    await fill(page, "New Gemini API key", "next-provider-credential-4567");
    await click(page, "Replace");
    await waitFor(page, () =>
      document.querySelector("main")?.textContent?.includes("Set, ending in …4567."),
    );
    expect((await text(page, "main")).includes("Gemini key works")).toBe(false);
    await fill(page, "Requests in parallel", "2");
    await fill(page, "Monthly token budget", "100000");
    await click(page, "Save AI settings");
    await waitFor(page, () => {
      const section = [...document.querySelectorAll(".management-section")].find(
        (item) => item.querySelector("h2")?.textContent === "AI translation",
      );
      return section?.querySelector('[role="status"]')?.textContent === "Saved.";
    });
    const settings = await server.service.getSettings(SYSTEM, {});
    expect(settings.settings.llm.concurrency).toBe(2);
    expect(settings.settings.llm.monthlyTokenBudget).toBe(100000);
    await click(page, "Remove key");
    await waitFor(page, () => document.querySelector("dialog[open]") !== null);
    await click(page, "Remove key", "dialog[open]");
    await waitFor(page, () => document.querySelector("main")?.textContent?.includes("Not set."));
    expect((await server.service.listSecrets(SYSTEM, {})).missingSecrets).toStrictEqual([]);
    expect(tab.problems).toStrictEqual([]);
  },
);

browserTest(
  "provider credentials: Claude alone and both services share model choices",
  {
    prepare,
    serviceOptions: {
      providerFactory: (_key, provider) => ({
        ...createFakeTranslator(),
        name: provider,
        listModels: async () =>
          provider === "anthropic" ? ["claude-haiku-5-5"] : ["gemini-flash-latest"],
      }),
    },
  },
  async ({ server, browser }) => {
    const tab = await openTab(browser, server, "/signin");
    const { page } = tab;
    await signIn(page, server, OWNER);
    await page.goto(`${server.url}/settings?section=llm`, { waitUntil: "networkidle0" });
    expect(await text(page, "main")).toContain("Google Gemini or Anthropic Claude API key");
    await fill(page, "Requests in parallel", "3");
    await fill(page, "Anthropic Claude API key", "claude-browser-test-key-8910");
    await click(page, "Set key", "#credential-anthropic_api_key");
    await waitFor(page, () =>
      document
        .querySelector("#credential-anthropic_api_key")
        ?.textContent?.includes("Set, ending in …8910."),
    );
    await waitFor(
      page,
      () =>
        document.querySelector<HTMLSelectElement>('[data-settings-path="llm.model"] select')
          ?.value === "claude-haiku-5-5",
    );
    expect(
      await page.$eval(
        '[data-settings-path="llm.concurrency"] input',
        (input) => (input as HTMLInputElement).value,
      ),
    ).toBe("3");
    expect((await text(page, "main")).includes("Translation is off")).toBe(false);
    await click(page, "Test Anthropic Claude key");
    await waitFor(page, () =>
      document
        .querySelector("#credential-anthropic_api_key")
        ?.textContent?.includes("Anthropic Claude key works."),
    );
    expect(
      await page.$$eval('[data-settings-path="llm.model"] optgroup', (groups) =>
        groups.map((group) => group.label),
      ),
    ).toStrictEqual(["Anthropic Claude"]);

    await fill(page, "Gemini API key", "gemini-browser-test-key-1234");
    await click(page, "Set key", "#credential-gemini_api_key");
    await waitFor(
      page,
      () => document.querySelectorAll('[data-settings-path="llm.model"] optgroup').length === 2,
    );
    expect(
      await page.$$eval('[data-settings-path="llm.model"] optgroup', (groups) =>
        groups.map((group) => group.label),
      ),
    ).toStrictEqual(["Google Gemini", "Anthropic Claude"]);
    await page.select('[data-settings-path="llm.suggestionModel"] select', "gemini-flash-latest");
    await click(page, "Save AI settings");
    await waitFor(page, () => {
      const section = [...document.querySelectorAll(".management-section")].find(
        (item) => item.querySelector("h2")?.textContent === "AI translation",
      );
      return section?.querySelector('[role="status"]')?.textContent === "Saved.";
    });
    const settings = await server.service.getSettings(SYSTEM, {});
    expect(settings.settings.llm.model).toBe("claude-haiku-5-5");
    expect(settings.settings.llm.suggestionModel).toBe("gemini-flash-latest");
    expect(settings.settings.llm.concurrency).toBe(3);

    await page.setViewport({ width: 320, height: 800 });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await click(page, "Remove key", "#credential-gemini_api_key");
    await waitFor(page, () => document.querySelector("dialog[open]") !== null);
    await click(page, "Remove key", "dialog[open]");
    await waitFor(page, () =>
      document
        .querySelector("main")
        ?.textContent?.includes("Some selected models need a key: gemini-flash-latest."),
    );
    expect(
      await page.$$eval('[data-settings-path="llm.model"] optgroup', (groups) =>
        groups.map((group) => group.label),
      ),
    ).toStrictEqual(["Anthropic Claude"]);
    expect(tab.problems).toStrictEqual([]);
  },
);

browserTest(
  "the editor retranslates a green string and refreshes its inline job progress",
  {
    prepare,
    serviceOptions: { provider: createFakeTranslator() },
  },
  async ({ server, browser }) => {
    await sources(server);
    await server.api("/imports", {
      method: "POST",
      body: JSON.stringify({
        language: "fr",
        as: "green",
        files: [{ path: "common.json", content: '{"play":"Ancien"}' }],
      }),
    });
    const target = (await getStrings(server, "fr")).strings[0];
    const tab = await openTab(browser, server, "/signin");
    await signIn(tab.page, server, OWNER);
    await tab.page.goto(`${server.url}/translate/fr?id=${target.id}`, {
      waitUntil: "networkidle0",
    });
    await click(tab.page, "Translate with the LLM");
    await waitFor(tab.page, () => document.querySelector(".job-card") !== null);
    await server.service.alarm();
    await waitFor(
      tab.page,
      () => document.querySelector(".job-card .status")?.textContent === "done",
    );
    await waitFor(tab.page, () => {
      const input = document.querySelector<HTMLTextAreaElement>("[data-translation-input]");
      return input && input.value !== "Ancien";
    });
    const result = (await getStrings(server, "fr")).strings[0];
    expect(result.translation?.colour).toBe("green");
    assert(result.translation?.value !== "Ancien");
    expect(tab.problems).toStrictEqual([]);
  },
);

browserTest(
  "LLM suggestions are asked for ahead: the open string and the next seven, then four more when fewer than six are ahead",
  {
    prepare,
    serviceOptions: { provider: createFakeTranslator() },
  },
  async ({ server, browser }) => {
    const english = Object.fromEntries(
      Array.from({ length: 12 }, (_, index) => [`key${index + 1}`, `Text ${index + 1}`]),
    );
    await server.api("/sources", {
      method: "POST",
      body: JSON.stringify({
        files: [{ path: "common.json", repoPath: "common.json", content: JSON.stringify(english) }],
        sourceLanguage: "en",
        languages: ["fr"],
      }),
    });
    const ids = (await getStrings(server, "fr")).strings.map((string) => string.id);
    const tab = await openTab(browser, server, "/signin");
    await signIn(tab.page, server, OWNER);
    await tab.page.evaluate(() => localStorage.setItem("quaso:llm-suggestions", "on"));
    const asked: number[][] = [];
    tab.page.on("request", (request) => {
      if (request.url().endsWith("/api/v1/llm-suggestions")) {
        asked.push(JSON.parse(request.postData() ?? "{}").ids);
      }
    });

    const openString = async (index: number) => {
      await click(tab.page, "Next", ".editor-string-navigation");
      await waitFor(
        tab.page,
        (id: number) => new URLSearchParams(location.search).get("id") === String(id),
        [ids[index]],
      );
      await waitFor(tab.page, () => document.querySelector(".llm-offer-button") !== null);
    };

    await tab.page.goto(`${server.url}/translate/fr?id=${ids[0]}`, { waitUntil: "networkidle0" });
    await waitFor(tab.page, () => document.querySelector(".llm-offer-button") !== null);
    expect(asked).toStrictEqual([ids.slice(0, 4), ids.slice(4, 8)]);

    // On the second string six answers are ahead: nothing is asked.
    await openString(1);
    await new Promise((done) => setTimeout(done, 1_200));
    expect(asked.length).toBe(2);

    // On the third string five are ahead: the next four are asked for.
    const refill = tab.page.waitForRequest((request) =>
      request.url().endsWith("/api/v1/llm-suggestions"),
    );
    await openString(2);
    await refill;
    expect(asked).toStrictEqual([ids.slice(0, 4), ids.slice(4, 8), ids.slice(8, 12)]);
    expect(tab.problems).toStrictEqual([]);
  },
);

async function prepare(service: Service) {
  const { token } = await service.ensureSetupToken(SYSTEM, {});
  await service.completeSetup(ANONYMOUS, {
    token: token!,
    email: OWNER,
    password: PASSWORD,
    displayName: "Project Owner",
    projectName: "Browser Project",
  });
  await service.updateSettings(SYSTEM, { llm: { autoTranslate: false } });
}

async function prepareContributor(service: Service) {
  await prepare(service);
  await service.addLanguage(SYSTEM, { tag: "fr" });
  const { user } = await service.signUp(ANONYMOUS, {
    email: VOLUNTEER,
    password: PASSWORD,
    displayName: "French Volunteer",
  });
  await service.updateMember(SYSTEM, { id: user.id, role: "contributor", languages: ["fr"] });
}

browserTest(
  "settings sections stay shareable across desktop navigation and the mobile chooser",
  { prepare },
  async ({ server, browser }) => {
    const { page, problems } = await openTab(browser, server, "/signin", (page) =>
      page.setViewport({ width: 1440, height: 1000 }),
    );
    await signIn(page, server, OWNER);
    await page.goto(`${server.url}/settings`, { waitUntil: "networkidle0" });
    await page.click('nav.settings-nav a[href*="section=languages"]');
    await waitFor(page, () => new URLSearchParams(location.search).get("section") === "languages");
    assert(await page.$('nav.settings-nav a[aria-current="page"][href*="section=languages"]'));
    await page.click('nav.settings-nav a[href*="section=general"]');
    await waitFor(page, () => new URLSearchParams(location.search).get("section") === "general");
    await page.evaluate(() => history.back());
    await waitFor(page, () => new URLSearchParams(location.search).get("section") === "languages");
    await page.reload({ waitUntil: "networkidle0" });
    assert(await page.$('nav.settings-nav a[aria-current="page"][href*="section=languages"]'));
    await page.setViewport({ width: 360, height: 800 });
    await page.select("label.settings-mobile-nav > select", "general");
    await waitFor(page, () => new URLSearchParams(location.search).get("section") === "general");
    await fill(page, "Project name", "Renamed project");
    await fill(page, "Welcome message", "Check the names of the towns.");
    await page.select('[data-settings-path="homePalette"] select', "sunset");
    await click(page, "Save project");
    await waitFor(
      page,
      () => document.querySelector('.settings-actions [role="status"]')?.textContent === "Saved.",
    );
    expect((await server.service.getSettings(SYSTEM, {})).settings.name).toStrictEqual(
      "Renamed project",
    );
    await page.click(".brand");
    await waitFor(page, () => document.querySelector('.dashboard[data-palette="sunset"]') !== null);
    expect(await text(page, ".invitation")).toContain("Check the names of the towns.");
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    expect(problems).toStrictEqual([]);
  },
);

async function sources(server: TestServer, value = "Play") {
  await server.api("/sources", {
    method: "POST",
    body: JSON.stringify({
      files: [
        { path: "common.json", repoPath: "common.json", content: JSON.stringify({ play: value }) },
      ],
      sourceLanguage: "en",
      languages: ["fr"],
    }),
  });
}

async function fill(page: Page, label: string, value: string) {
  await page.evaluate((name: string) => {
    const label = [...document.querySelectorAll<HTMLLabelElement>("label")].find(
      (l) => (l.querySelector(".field-label")?.textContent ?? l.textContent)?.trim() === name,
    );
    const field = label?.htmlFor
      ? document.getElementById(label.htmlFor)
      : label?.querySelector("input, textarea");
    if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) {
      throw new Error(`No field labelled ${name}`);
    }
    field.focus();
    field.select();
  }, label);
  await page.keyboard.type(value);
}

async function click(page: Page, name: string, scope = "") {
  await page.evaluate(
    (label: string, scope: string) => {
      const button = [...document.querySelectorAll<HTMLButtonElement>(`${scope} button`)].find(
        (b) => b.textContent?.trim() === label,
      );
      if (!button || button.disabled || button.getAttribute("aria-disabled") === "true") {
        throw new Error(`No enabled button ${label}`);
      }
      button.click();
    },
    name,
    scope,
  );
}

async function signIn(page: Page, server: TestServer, email: string) {
  await page.goto(`${server.url}/signin`, { waitUntil: "networkidle0" });
  await fill(page, "Email address", email);
  await fill(page, "Password", PASSWORD);
  await press(page, "Enter");
  await waitFor(page, () => document.querySelector(".user-name") !== null);
}

async function signOut(page: Page) {
  await page.evaluate(async () => {
    const response = await fetch("/api/v1/auth/signout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    if (!response.ok) throw new Error(`Signout ${response.status}`);
  });
}

async function suggestion(page: Page, server: TestServer, id: number, value: string) {
  await page.goto(`${server.url}/translate/fr?id=${id}`, { waitUntil: "networkidle0" });
  await waitFor(page, () => document.querySelector("[data-translation-input]") !== null);
  await page.evaluate(() => {
    const input = document.querySelector<HTMLTextAreaElement>("[data-translation-input]")!;
    input.focus();
    input.select();
  });
  await page.keyboard.type(value);
  await click(page, "Suggest");
  await waitFor(page, () =>
    document.querySelector(".state-badges")?.textContent?.includes("pending"),
  );
}

async function exported(server: TestServer) {
  const result = await server.api<ExportResult>("/export?languages=fr");
  return JSON.parse(result.files[0].content) as { play: string };
}

browserTest(
  "acceptance 4: a volunteer correction is exported only after review and becomes blue",
  {
    prepare: prepareContributor,
  },
  async ({ server, browser }) => {
    await sources(server);
    await server.api("/imports", {
      method: "POST",
      body: JSON.stringify({
        language: "fr",
        as: "green",
        files: [{ path: "common.json", content: '{"play":"Ancien"}' }],
      }),
    });
    const target = (await getStrings(server, "fr")).strings[0];
    const tab = await openTab(browser, server, "/signin");
    await signIn(tab.page, server, VOLUNTEER);
    await suggestion(tab.page, server, target.id, "Jouer");
    expect((await exported(server)).play).toBe("Ancien");
    await signOut(tab.page);
    await signIn(tab.page, server, OWNER);
    await tab.page.goto(`${server.url}/review`, { waitUntil: "networkidle0" });
    expect(await text(tab.page, ".review-diff")).toContain("Jouer");
    await tab.page.click(".review-comment summary");
    await fill(tab.page, "Review comment (optional)", "Merci !");
    await click(tab.page, "Approve");
    await waitFor(tab.page, () =>
      document.querySelector("main")?.textContent?.includes("No suggestions match"),
    );
    expect((await exported(server)).play).toBe("Jouer");
    await tab.page.goto(`${server.url}/translate/fr?id=${target.id}`, {
      waitUntil: "networkidle0",
    });
    await waitFor(tab.page, () => document.querySelector(".state-badges .badge-blue") !== null);
    expect((await getStrings(server, "fr")).strings[0].translation?.colour).toBe("blue");
    expect(tab.problems).toStrictEqual([]);
  },
);

browserTest(
  "acceptance 7: a source upload marks the editor outdated and keeps the old export",
  {
    prepare,
  },
  async ({ server, browser }) => {
    await sources(server);
    await server.api("/imports", {
      method: "POST",
      body: JSON.stringify({
        language: "fr",
        as: "green",
        files: [{ path: "common.json", content: '{"play":"Jouer"}' }],
      }),
    });
    const target = (await getStrings(server, "fr")).strings[0];
    // Anonymous reads are cacheable for 30 seconds; the reload below must see the change.
    const tab = await openTab(browser, server, `/translate/fr?id=${target.id}`, (page) =>
      page.setCacheEnabled(false),
    );
    await sources(server, "Start playing");
    await tab.page.goto(`${server.url}/translate/fr?id=${target.id}`, {
      waitUntil: "networkidle0",
    });
    await waitFor(tab.page, () =>
      document.querySelector(".state-badges")?.textContent?.includes("Outdated"),
    );
    expect(await text(tab.page, "main")).toContain("Jouer");
    expect((await exported(server)).play).toBe("Jouer");
    expect(tab.problems).toStrictEqual([]);
  },
);

browserTest(
  "acceptance 10: signup, volunteering for French, team approval and a pending translation",
  { prepare },
  async ({ server, browser }) => {
    await sources(server);
    const target = (await getStrings(server, "fr")).strings[0];
    const tab = await openTab(browser, server, "/signup");
    await fill(tab.page, "Display name", "New Volunteer");
    await fill(tab.page, "Email address", VOLUNTEER);
    await fill(tab.page, "Password", PASSWORD);
    await click(tab.page, "Create the account");
    await waitFor(
      tab.page,
      () => document.querySelector(".user-name")?.textContent === "New Volunteer",
    );
    await tab.page.evaluate(() =>
      document.querySelector<HTMLButtonElement>(".user-button")!.click(),
    );
    await click(tab.page, "Become a volunteer");
    await waitFor(
      tab.page,
      () => document.querySelector("dialog[open] input[type=checkbox]") !== null,
    );
    await tab.page.evaluate(() =>
      document.querySelector<HTMLInputElement>("dialog[open] input[type=checkbox]")!.click(),
    );
    await fill(tab.page, "Message", "I can help with French.");
    await click(tab.page, "Send volunteer request");
    await waitFor(tab.page, () => document.querySelector("dialog[open]") === null);
    await tab.page.evaluate(() =>
      document.querySelector<HTMLButtonElement>(".user-button")!.click(),
    );
    await waitFor(tab.page, () =>
      document.querySelector(".menu")?.textContent?.includes("Volunteer request pending"),
    );
    await signOut(tab.page);
    await signIn(tab.page, server, OWNER);
    await tab.page.goto(`${server.url}/team`, { waitUntil: "networkidle0" });
    expect(await text(tab.page, "main")).toContain("I can help with French.");
    await click(tab.page, "Approve volunteer");
    await waitFor(tab.page, () =>
      document.querySelector("main")?.textContent?.includes("No volunteer requests are waiting"),
    );
    await signOut(tab.page);
    await signIn(tab.page, server, VOLUNTEER);
    await suggestion(tab.page, server, target.id, "Jouer");
    await tab.page.goto(`${server.url}/contributions`, { waitUntil: "networkidle0" });
    expect(await text(tab.page, ".record-list")).toContain("pending");
    expect(await text(tab.page, ".record-list")).toContain("Jouer");
    expect((await getStrings(server, "fr")).strings[0].translation).toBe(null);
    expect(tab.problems).toStrictEqual([]);
  },
);

browserTest(
  "auto-translate estimates and creates a real fake-provider job, then the editor is green",
  { prepare, serviceOptions: { provider: createFakeTranslator() } },
  async ({ server, browser }) => {
    await sources(server);
    const tab = await openTab(browser, server, "/signin");
    await signIn(tab.page, server, OWNER);
    await waitFor(tab.page, () =>
      [...document.querySelectorAll<HTMLButtonElement>("button")].some(
        (button) => button.textContent?.trim() === "Auto-translate" && !button.disabled,
      ),
    );
    await click(tab.page, "Auto-translate");
    await waitFor(tab.page, () =>
      document.querySelector(".estimate")?.textContent?.includes("1 strings"),
    );
    await click(tab.page, "Start translation");
    // The dialog closes; the header shows the job until a notification says it finished.
    await waitFor(tab.page, () => document.querySelector(".job-indicator") !== null);
    await server.service.alarm();
    const completedJobs = await server.service.listJobs(SYSTEM, {});
    expect(completedJobs.jobs[0].status).toBe("done");
    await waitFor(tab.page, () =>
      document.body.textContent?.includes("Translation finished: 1 translated, 0 failed"),
    );
    const target = (await getStrings(server, "fr")).strings[0];
    expect(target.translation?.colour).toBe("green");
    await tab.page.goto(`${server.url}/translate/fr?id=${target.id}`, {
      waitUntil: "networkidle0",
    });
    await waitFor(tab.page, () => document.querySelector(".state-badges .badge-green") !== null);
    expect(tab.problems).toStrictEqual([]);
  },
);

browserTest(
  "API key creation shows the secret once and the stored list only its prefix",
  {
    prepare,
  },
  async ({ server, browser }) => {
    await sources(server);
    const tab = await openTab(browser, server, "/signin");
    await signIn(tab.page, server, OWNER);
    await tab.page.goto(`${server.url}/settings?section=keys`, { waitUntil: "networkidle0" });
    await waitFor(tab.page, () =>
      [...document.querySelectorAll("label")].some((l) => l.textContent?.includes("Key name")),
    );
    await fill(tab.page, "Key name", "Browser download key");
    await click(tab.page, "Create API key");
    await waitFor(tab.page, () =>
      document.querySelector<HTMLTextAreaElement>(".secret-value")?.value.startsWith("qso_"),
    );
    const secret = await tab.page.evaluate(
      () => document.querySelector<HTMLTextAreaElement>(".secret-value")!.value,
    );
    expect(secret).toMatch(/^qso_/);
    await click(tab.page, "Done", "dialog[open]");
    expect(
      await tab.page.evaluate(
        (s: string) =>
          document.body.textContent?.includes(s) ||
          [
            ...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea"),
          ].some((input) => input.value === s),
        secret,
      ),
    ).toBe(false);
    const response = await fetch(`${server.url}/api/v1/strings?language=fr`, {
      headers: { Authorization: `Bearer ${secret}` },
    });
    assert(response.ok);
    (await response.json()) as StringsPage;
    await tab.page.goto(`${server.url}/settings`, { waitUntil: "networkidle0" });
    expect(await tab.page.evaluate(() => document.querySelector(".secret-value") !== null)).toBe(
      false,
    );
    expect(tab.problems).toStrictEqual([]);
  },
);

browserTest(
  "saved settings, file context and length limits survive switching sections",
  {
    prepare,
  },
  async ({ server, browser }) => {
    await sources(server);
    const tab = await openTab(browser, server, "/signin");
    const { page } = tab;
    await signIn(page, server, OWNER);
    await page.goto(`${server.url}/settings`, { waitUntil: "networkidle0" });
    const section = async (value: string) => {
      await page.evaluate((value: string) => {
        document.querySelector<HTMLAnchorElement>(`a[href="/settings?section=${value}"]`)!.click();
      }, value);
      await waitFor(
        page,
        (value: string) => new URL(location.href).searchParams.get("section") === value,
        [value],
      );
    };
    const save = async (title: string) => {
      await page.evaluate((title: string) => {
        const section = [...document.querySelectorAll(".management-section")].find(
          (s) => s.querySelector("h2")?.textContent === title,
        );
        section!.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
      }, title);
      await waitFor(
        page,
        (title: string) => {
          const section = [...document.querySelectorAll(".management-section")].find(
            (s) => s.querySelector("h2")?.textContent === title,
          );
          return [...(section?.querySelectorAll('[role="status"]') ?? [])].some(
            (status) => status.textContent === "Saved.",
          );
        },
        [title],
      );
    };
    const value = (label: string) =>
      page.evaluate((label: string) => {
        const field = [...document.querySelectorAll("label")].find(
          (l) => l.querySelector(".field-label")?.textContent === label,
        );
        return field?.querySelector<HTMLInputElement | HTMLTextAreaElement>("input, textarea")
          ?.value;
      }, label);

    await fill(page, "Project name", "Saved project name");
    await save("Project details");
    await section("retention");
    await fill(page, "File history days", "0");
    await fill(page, "Backup retention days", "7");
    await save("History & retention");
    await section("llm");
    await fill(page, "Project instructions", "Use a friendly voice.");
    await save("AI translation");
    await section("general");
    expect(await value("Project name")).toBe("Saved project name");
    await section("retention");
    expect(await value("File history days")).toBe("0");
    expect(await value("Backup retention days")).toBe("7");
    await section("llm");
    expect(await value("Project instructions")).toBe("Use a friendly voice.");
    await section("files");
    const file = (await server.service.getSettings(SYSTEM, {})).files[0];
    await page.click(`[data-scope="file:${file.id}"]`);
    await page.locator("::-p-aria(Context for this file)").fill("Buttons in the main menu.");
    await click(page, "Save context");
    await waitFor(page, () =>
      document.querySelector(".context-save")?.textContent?.includes("Saved."),
    );
    await section("limits");
    await waitFor(page, () => document.querySelector('input[type="number"]') !== null);
    await fill(page, "Maximum characters for common.json › play", "12");
    await click(page, "Save", ".length-limit-form");
    await waitFor(
      page,
      () => document.querySelector(".length-limit-saved")?.textContent === "Saved",
    );
    await section("general");
    await section("files");
    await page.click(`[data-scope="file:${file.id}"]`);
    expect(await page.$eval("#context-text", (field) => (field as HTMLTextAreaElement).value)).toBe(
      "Buttons in the main menu.",
    );
    await section("limits");
    await waitFor(page, () => document.querySelector('input[type="number"]') !== null);
    expect(
      await page.$eval('input[type="number"]', (field) => (field as HTMLInputElement).value),
    ).toBe("12");
    expect(tab.problems).toStrictEqual([]);
  },
);

browserTest(
  "settings URLs support browser history and placeholder exceptions remain editable on mobile",
  { prepare },
  async ({ server, browser }) => {
    const tab = await openTab(browser, server, "/signin", (page) =>
      page.setViewport({ width: 1280, height: 900 }),
    );
    const { page } = tab;
    await signIn(page, server, OWNER);
    await page.goto(`${server.url}/settings`, { waitUntil: "networkidle0" });
    await page.click('a[href="/settings?section=placeholders"]');
    await waitFor(
      page,
      () => document.querySelector("main h2")?.textContent === "Placeholder rules",
    );
    expect(new URL(page.url()).searchParams.get("section")).toBe("placeholders");
    await page.click('a[href="/settings?section=llm"]');
    await waitFor(page, () => document.querySelector("main h1")?.textContent === "AI translation");
    await page.goBack();
    await waitFor(
      page,
      () => document.querySelector("main h2")?.textContent === "Placeholder rules",
    );
    expect(new URL(page.url()).searchParams.get("section")).toBe("placeholders");
    await page.reload({ waitUntil: "networkidle0" });
    expect(await text(page, "main h2")).toBe("Placeholder rules");

    await page.setViewport({ width: 320, height: 760 });
    await page.select(".settings-mobile-nav select", "general");
    await waitFor(page, () => document.querySelector("main h2")?.textContent === "Project details");
    expect(new URL(page.url()).searchParams.get("section")).toBe("general");
    await page.select(".settings-mobile-nav select", "placeholders");
    await waitFor(
      page,
      () => document.querySelector("main h2")?.textContent === "Placeholder rules",
    );
    await click(page, "Add language exception");
    await fill(page, "Placeholder", "{{article}}");
    // Type the separator naturally: normalizing after each keystroke used to swallow it.
    await fill(page, "Languages", "es, fr");
    const languages = () =>
      page.evaluate(() => {
        const field = [...document.querySelectorAll("label")].find(
          (label) => label.querySelector(".field-label")?.textContent === "Languages",
        );
        return field?.querySelector("input")?.value;
      });
    expect(await languages()).toBe("es, fr");
    await click(page, "Save placeholder rules");
    await waitFor(
      page,
      () => document.querySelector('main [role="status"]')?.textContent === "Saved.",
    );
    expect((await server.service.getSettings(SYSTEM, {})).settings.syntax.optional).toStrictEqual([
      { placeholder: "{{article}}", languages: ["es", "fr"] },
    ]);
    await click(page, "Add language exception");
    expect(await page.$('main [role="status"]')).toBe(null);
    await page.reload({ waitUntil: "networkidle0" });
    expect(await text(page, "main h2")).toBe("Placeholder rules");
    expect(await languages()).toBe("es, fr");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    expect(overflow).toBe(false);
    expect(tab.problems).toStrictEqual([]);
  },
);

browserTest(
  "invalid advanced settings reopen their section and focus the field before saving",
  { prepare },
  async ({ server, browser }) => {
    const tab = await openTab(browser, server, "/signin");
    const { page } = tab;
    await signIn(page, server, OWNER);
    await page.goto(`${server.url}/settings?section=llm`, { waitUntil: "networkidle0" });
    await page.click(".settings-advanced > summary");
    await fill(page, "Strings per batch", "0");
    await page.click(".settings-advanced > summary");
    expect(await page.$(".settings-advanced[open]")).toBe(null);
    await click(page, "Save AI settings");
    await waitFor(page, () => {
      const advanced = document.querySelector<HTMLDetailsElement>(".settings-advanced");
      const field = advanced?.querySelector('[data-settings-path="llm.batchSize"] input');
      return advanced?.open && document.activeElement === field;
    });
    expect(await page.$('.settings-actions [role="status"]')).toBe(null);
    await fill(page, "Strings per batch", "10");
    await click(page, "Save AI settings");
    await waitFor(
      page,
      () => document.querySelector('.settings-actions [role="status"]')?.textContent === "Saved.",
    );
    expect((await server.service.getSettings(SYSTEM, {})).settings.llm.batchSize).toBe(10);
    expect(tab.problems).toStrictEqual([]);
  },
);

browserTest(
  "management pages fit 320 px and the auto-translate dialog returns keyboard focus",
  {
    prepare,
    serviceOptions: { provider: createFakeTranslator() },
  },
  async ({ server, browser }) => {
    await sources(server);
    const tab = await openTab(browser, server, "/signin", (page) =>
      page.setViewport({ width: 320, height: 760 }),
    );
    await signIn(tab.page, server, OWNER);
    for (const path of [
      "/review",
      "/contributions",
      "/team",
      "/settings",
      "/jobs",
      "/usage",
      "/account",
      "/admin",
    ]) {
      await tab.page.goto(`${server.url}${path}`, { waitUntil: "networkidle0" });
      const overflow = await tab.page.evaluate(() => ({
        width: document.documentElement.scrollWidth,
        viewport: innerWidth,
      }));
      assert(
        overflow.width <= overflow.viewport + 1,
        `${path} overflows: ${JSON.stringify(overflow)}`,
      );
      assert(!(await text(tab.page, "main")).includes("Something went wrong"), path);
    }
    await tab.page.goto(`${server.url}/`, { waitUntil: "networkidle0" });
    await tab.page.evaluate(() =>
      [...document.querySelectorAll<HTMLButtonElement>("button")]
        .find((button) => button.textContent?.trim() === "Auto-translate")!
        .focus(),
    );
    await press(tab.page, "Enter");
    await waitFor(tab.page, () => document.querySelector("dialog[open]") !== null);
    await press(tab.page, "Escape");
    await waitFor(tab.page, () => document.querySelector("dialog[open]") === null);
    expect(await tab.page.evaluate(() => document.activeElement?.textContent?.trim())).toBe(
      "Auto-translate",
    );
    expect(tab.problems).toStrictEqual([]);
  },
);

browserTest(
  "bulk review reports QA failures per item while approving valid proposals",
  { prepare },
  async ({ server, browser }) => {
    await server.api("/sources", {
      method: "POST",
      body: JSON.stringify({
        files: [
          {
            path: "common.json",
            repoPath: "common.json",
            content: '{"play":"Play","quit":"Quit"}',
          },
        ],
        languages: ["fr"],
      }),
    });
    const strings = (await getStrings(server, "fr")).strings;
    for (const string of strings) {
      await server.service.suggest(SYSTEM, {
        id: string.id,
        language: "fr",
        kind: "translation",
        value: string.key === "play" ? "Jouer" : "Quitter",
        baseRevision: 0,
      });
    }
    await server.api("/sources", {
      method: "POST",
      body: JSON.stringify({
        files: [
          {
            path: "common.json",
            repoPath: "common.json",
            content: '{"play":"Play","quit":"Quit {{game}}"}',
          },
        ],
        languages: ["fr"],
      }),
    });
    const tab = await openTab(browser, server, "/signin");
    await signIn(tab.page, server, OWNER);
    await tab.page.goto(`${server.url}/review`, { waitUntil: "networkidle0" });
    await tab.page.evaluate(() =>
      document
        .querySelector<HTMLInputElement>("main .management-section input[type=checkbox]")!
        .click(),
    );
    await click(tab.page, "Approve selected (2)");
    await waitFor(tab.page, () =>
      document.querySelector("main [role=alert]")?.textContent?.includes("qa_failed"),
    );
    expect(await text(tab.page, "main [role=alert]")).toContain("game");
    const result = await getStrings(server, "fr");
    expect(result.strings.find((s) => s.key === "play")?.translation?.colour).toBe("blue");
    expect(result.strings.find((s) => s.key === "quit")?.translation).toBe(null);
    expect(tab.problems).toStrictEqual([]);
  },
);

browserTest(
  "upload rename suggestions can be applied from Activity and appear in editor history",
  {
    prepare,
  },
  async ({ server, browser }) => {
    await sources(server);
    await server.api("/imports", {
      method: "POST",
      body: JSON.stringify({
        language: "fr",
        as: "green",
        files: [{ path: "common.json", content: '{"play":"Jouer"}' }],
      }),
    });
    await server.api("/sources", {
      method: "POST",
      body: JSON.stringify({
        files: [{ path: "common.json", repoPath: "common.json", content: '{"start":"Play"}' }],
        languages: ["fr"],
      }),
    });
    const tab = await openTab(browser, server, "/signin");
    await signIn(tab.page, server, OWNER);
    await tab.page.goto(`${server.url}/activity`, { waitUntil: "networkidle0" });
    await click(tab.page, "Apply rename");
    await waitFor(tab.page, () => document.querySelector("dialog[open]") !== null);
    expect(await text(tab.page, "dialog[open]")).toContain("Translations and history");
    await click(tab.page, "Apply rename", "dialog[open]");
    await waitFor(tab.page, () =>
      document.querySelector("main")?.textContent?.includes("Rename applied."),
    );
    const target = (await getStrings(server, "fr")).strings[0];
    expect([target.key, target.translation?.value]).toStrictEqual(["start", "Jouer"]);
    await tab.page.goto(`${server.url}/translate/fr?id=${target.id}`, {
      waitUntil: "networkidle0",
    });
    await click(tab.page, "History");
    await waitFor(tab.page, () =>
      document.querySelector(".history")?.textContent?.includes("Renamed from play"),
    );
    expect(tab.problems).toStrictEqual([]);
  },
);

browserTest(
  "email settings save, send a test and hide stale success after editing",
  {
    serviceOptions: { emailFetch: async () => Response.json({ id: "test-message" }) },
    async prepare(service) {
      await prepare(service);
      await service.setSecret(SYSTEM, { name: "email_api_key", value: "test-email-key-1234" });
    },
  },
  async ({ server, browser }) => {
    const tab = await openTab(browser, server, "/signin");
    const { page } = tab;
    await signIn(page, server, OWNER);
    await page.goto(`${server.url}/settings?section=email`, { waitUntil: "networkidle0" });
    await page.evaluate(() => {
      const section = [...document.querySelectorAll(".management-section")].find(
        (section) => section.querySelector("h2")?.textContent === "Email delivery",
      )!;
      const select = section.querySelector("select")!;
      select.value = "resend";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await fill(page, "Sender address", "Quaso <quaso@example.com>");
    await page.evaluate(() => {
      const section = [...document.querySelectorAll(".management-section")].find(
        (section) => section.querySelector("h2")?.textContent === "Email delivery",
      )!;
      section.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    });
    await waitFor(page, () => document.querySelector("main")!.textContent!.includes("Saved."));
    await fill(page, "Test recipient", "reader@example.com");
    await page.evaluate(() =>
      [...document.querySelectorAll("button")]
        .find((button) => button.textContent === "Send test email")!
        .click(),
    );
    await waitFor(page, () =>
      document.querySelector("main")!.textContent!.includes("Test message accepted."),
    );
    expect((await server.service.getSettings(SYSTEM, {})).settings.email).toStrictEqual({
      provider: "resend",
      from: "Quaso <quaso@example.com>",
      accountId: "",
    });
    await fill(page, "Sender address", "other@example.com");
    expect((await text(page, "main")).includes("Test message accepted.")).toBe(false);
    await page.reload({ waitUntil: "networkidle0" });
    expect(
      await page.evaluate(() =>
        [...document.querySelectorAll("input")].some(
          (input) => input.value === "Quaso <quaso@example.com>",
        ),
      ),
    ).toBe(true);
    expect(tab.problems).toStrictEqual([]);
  },
);

browserTest(
  "a player picks a language on a phone and keeps it through sign-up and volunteering",
  { prepare },
  async ({ server, browser }) => {
    await sources(server);
    const { page, problems } = await openTab(browser, server, "/", (page) =>
      page.setViewport({ width: 320, height: 740, hasTouch: true, isMobile: true }),
    );
    await page.tap(".join-team");
    await page.select("dialog select", "fr");
    await page.tap('dialog a[href^="/signup"]');
    await waitFor(page, () => location.pathname === "/signup");
    await fill(page, "Display name", "Luc");
    await fill(page, "Email address", VOLUNTEER);
    await fill(page, "Password", PASSWORD);
    await click(page, "Create the account");
    await waitFor(page, () => document.querySelector(".volunteer-form input:checked") !== null);
    expect(await text(page, ".volunteer-form")).toContain("French");
    await fill(page, "Message", "I can help with French.");
    await page.tap(".volunteer-form button[type=submit]");
    await waitFor(page, () => document.querySelector(".invitation [role=status]") !== null);
    expect(await text(page, ".invitation")).toContain("Your volunteer request is pending");
    expect(await page.$(".join-team")).toBeNull();
    expect(await page.evaluate(() => location.search)).toBe("");
    expect(problems).toEqual([]);
  },
);
