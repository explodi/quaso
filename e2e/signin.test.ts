// SPDX-License-Identifier: MIT
/**
 * Signing in and out in a browser: where the website goes after signing in (never to
 * another site, however `next` is spelled), and what it does when the session ends while
 * someone is working (a 401).
 */
import { assert, expect } from "vitest";

import type { SessionInfo } from "@quaso/core";
import { ANONYMOUS, type Service, SYSTEM } from "@quaso/service";
import {
  apiError,
  browserTest,
  getStrings,
  MANAGER_SESSION,
  openTab,
  press,
  SIGNED_OUT_SESSION,
  text,
  waitFor,
} from "./_setup.ts";

/** `next` values that the URL parser turns into another site's address. */
const HOSTILE = [
  "/%09/evil.example/pwned",
  "/%0A/evil.example/pwned",
  "/%0D/evil.example/pwned",
  "/.//evil.example/pwned",
  "/%5C/evil.example/pwned",
];

async function prepareEmail(service: Service) {
  // Email is configured in Settings → Email, as an administrator would.
  await service.updateSettings(SYSTEM, {
    email: { provider: "resend", from: "Quaso <quaso@example.com>", accountId: "" },
  });
  await service.setSecret(SYSTEM, { name: "email_api_key", value: "unused-browser-test-key" });
  const setup = await service.ensureSetupToken(SYSTEM, {});
  await service.completeSetup(ANONYMOUS, {
    token: setup.token!,
    email: "owner@example.com",
    password: "correct horse battery",
    displayName: "Project Owner",
    projectName: "Recovery test",
  });
  await service.signUp(ANONYMOUS, {
    email: "recovery@example.com",
    password: "previous password",
    displayName: "Recovery User",
  });
}

browserTest(
  "the header and a sign-in link in another tab keep the chosen volunteer language",
  {
    async prepare(service) {
      await prepareEmail(service);
      await service.addLanguage(SYSTEM, { tag: "fr" });
      const verification = await service.createEmailToken(SYSTEM, {
        email: "recovery@example.com",
        purpose: "verify",
      });
      assert(verification);
      await service.verifyEmail(ANONYMOUS, { token: verification.token });
    },
    intercept(request) {
      // Issue the token directly instead of contacting the mail provider.
      if (new URL(request.url).pathname === "/api/v1/auth/email-link/request") {
        return new Response(null, { status: 204 });
      }
    },
  },
  async ({ server, browser }) => {
    const signup = await openTab(browser, server, "/signup?next=%2F%3Fjoin%3Dfr");
    await signup.page.click(".header-end a");
    await waitFor(signup.page, () => location.pathname === "/signin");
    expect(await signup.page.evaluate(() => new URLSearchParams(location.search).get("next"))).toBe(
      "/?join=fr",
    );
    await signup.page.click(".auth-links button");
    await signup.page.type('main input[type="email"]', "recovery@example.com");
    await signup.page.click('main button[type="submit"]');
    await waitFor(signup.page, () =>
      document.querySelector("main")?.textContent?.includes("Check your email"),
    );

    const link = await server.service.createEmailToken(SYSTEM, {
      email: "recovery@example.com",
      purpose: "signin",
    });
    assert(link);
    const { page, problems } = await openTab(browser, server, `/signin/link?token=${link.token}`);
    await page.click("main button");
    await waitFor(page, () => document.querySelector(".volunteer-form input:checked") !== null);
    expect(await page.evaluate(() => location.search)).toBe("?join=fr");
    expect(await text(page, ".volunteer-form .check-label")).toContain("French");
    expect(await page.evaluate(() => localStorage.getItem("quaso:email-join"))).toBeNull();
    expect(signup.problems).toStrictEqual([]);
    expect(problems).toStrictEqual([]);
  },
);

browserTest(
  "an unverified email sign-in link explains recovery and the password reset works",
  { prepare: prepareEmail },
  async ({ server, browser }) => {
    const link = await server.service.createEmailToken(SYSTEM, {
      email: "recovery@example.com",
      purpose: "signin",
    });
    assert(link);
    const tab = await openTab(browser, server, `/signin/link?token=${link.token}`);
    const { page } = tab;
    await page.evaluate(() => document.querySelector<HTMLButtonElement>("main button")!.click());
    await waitFor(page, () => document.querySelector('[role="alert"] a') !== null);
    expect(await text(page, '[role="alert"]')).toContain("email address is unverified");
    expect(await text(page, '[role="alert"]')).toContain("Request a password reset");
    expect(
      await page.evaluate(() => document.querySelector('[role="alert"] a')!.getAttribute("href")),
    ).toBe("/forgot-password");
    await page.evaluate(() =>
      document.querySelector<HTMLAnchorElement>('[role="alert"] a')!.click(),
    );
    await waitFor(page, () => location.pathname === "/forgot-password");
    await waitFor(page, () => document.querySelector('main input[type="email"]') !== null);
    expect(await text(page, "main")).toContain("We'll send you a link to choose a new password.");
    // Issue the reset link directly: no mail provider is contacted by the browser test.
    const reset = await server.service.createEmailToken(SYSTEM, {
      email: "recovery@example.com",
      purpose: "reset",
    });
    assert(reset);
    await page.goto(`${server.url}/reset-password?token=${reset.token}`, {
      waitUntil: "networkidle0",
    });
    const password = "a recovered password";
    for (const index of [0, 1]) {
      await page.evaluate((i: number) => {
        document.querySelectorAll<HTMLInputElement>('input[type="password"]')[i].focus();
      }, index);
      await page.keyboard.type(password);
    }
    await press(page, "Enter");
    await waitFor(page, () =>
      document.querySelector("main")?.textContent?.includes("Password changed"),
    );
    await waitFor(
      page,
      () => document.querySelector(".user-name")?.textContent === "Recovery User",
    );
    const signedIn = await server.service.signIn(ANONYMOUS, {
      email: "recovery@example.com",
      password,
    });
    expect(signedIn.user.emailVerified).toBe(true);
    expect(
      tab.problems.filter((p) => !/status of 403 .*\/auth\/email-link\)$/.test(p)),
    ).toStrictEqual([]);
  },
);

browserTest(
  "after signing in, `next` never leads to another site",
  { seed: true, session: MANAGER_SESSION },
  async ({ server, browser }) => {
    // Signed in already: /signin offers "Continue" to `next`.
    for (const next of HOSTILE) {
      const tab = await openTab(browser, server, `/signin?next=${next}`);
      const { page } = tab;
      await waitFor(page, () => document.querySelector(".auth-card a")?.textContent === "Continue");
      const target = await page.evaluate(
        () => document.querySelector<HTMLAnchorElement>(".auth-card a")!.href,
      );
      expect(target, next).toStrictEqual(`${server.url}/`);
      await page.evaluate(() => document.querySelector<HTMLAnchorElement>(".auth-card a")!.click());
      await waitFor(
        page,
        () => location.pathname === "/" && document.querySelector("main h1") !== null,
      );
      expect(await page.evaluate(() => location.origin), next).toStrictEqual(server.url);
      expect(tab.problems, next).toStrictEqual([]);
      await page.close();
    }
  },
);

browserTest(
  "signing in with the form goes to `next` on this site only, and so do the provider links",
  {
    seed: true,
    intercept: (() => {
      let session: SessionInfo = SIGNED_OUT_SESSION;
      return async (request: Request) => {
        const path = new URL(request.url).pathname;
        if (path === "/api/v1/auth/session") {
          return Response.json(session, { headers: { "Cache-Control": "no-store" } });
        }
        // The session is faked, so the header's job poll can't reach the real server.
        if (path === "/api/v1/jobs") {
          return Response.json({ jobs: [] }, { headers: { "Cache-Control": "no-store" } });
        }
        if (path === "/api/v1/auth/signin" && request.method === "POST") {
          const body = await request.json();
          expect(body.email).toBe("mia@example.com");
          session = MANAGER_SESSION;
          return Response.json({}, { headers: { "Cache-Control": "no-store" } });
        }
        return undefined;
      };
    })(),
  },
  async ({ server, browser }) => {
    const tab = await openTab(browser, server, `/signin?next=${HOSTILE[0]}`);
    const { page } = tab;
    await waitFor(page, () => document.querySelector('input[type="password"]') !== null);
    // The GitHub link passes a harmless `next` to the server.
    expect(
      await page.evaluate(() =>
        [...document.querySelectorAll<HTMLAnchorElement>("a")]
          .find((a) => a.textContent?.includes("GitHub"))
          ?.getAttribute("href"),
      ),
    ).toBe("/auth/github?next=%2F");
    await page.evaluate(() =>
      document.querySelector<HTMLInputElement>('input[type="email"]')!.focus(),
    );
    await page.keyboard.type("mia@example.com");
    await page.evaluate(() =>
      document.querySelector<HTMLInputElement>('input[type="password"]')!.focus(),
    );
    await page.keyboard.type("correct horse battery");
    await press(page, "Enter");
    await waitFor(page, () => document.querySelector(".user-name")?.textContent === "Mia Manager");
    await waitFor(page, () => location.pathname === "/");
    expect(await page.evaluate(() => location.origin)).toStrictEqual(server.url);
    expect(tab.problems).toStrictEqual([]);
  },
);

browserTest(
  "a 401 while working: the session is fetched again, and the error offers to sign in",
  {
    seed: true,
    intercept: (() => {
      let signedIn = true;
      let sessions = 0;
      let saves = 0;
      return (request: Request) => {
        const url = new URL(request.url);
        if (url.pathname === "/api/v1/auth/session") {
          sessions++;
          return Response.json(signedIn ? MANAGER_SESSION : SIGNED_OUT_SESSION, {
            headers: { "Cache-Control": "no-store", "X-Sessions": String(sessions) },
          });
        }
        // The session is faked, so the header's job poll can't reach the real server.
        if (url.pathname === "/api/v1/jobs") {
          return Response.json({ jobs: [] }, { headers: { "Cache-Control": "no-store" } });
        }
        if (url.pathname === "/test/sessions") return Response.json({ sessions, saves });
        if (url.pathname === "/test/sign-out") {
          signedIn = false;
          return Response.json({});
        }
        if (request.method === "PUT" && url.pathname.includes("/translations/")) {
          saves++;
          return apiError(401, "unauthorized", "Sign in first.");
        }
        return undefined;
      };
    })(),
  },
  async ({ server, browser }) => {
    const { strings } = await getStrings(server, "fr", "&state=untranslated");
    const target = strings[0];
    const tab = await openTab(browser, server, `/translate/fr?id=${target.id}`);
    const { page } = tab;
    const counts = async () =>
      JSON.parse(await page.evaluate(() => fetch("/test/sessions").then((r) => r.text()))) as {
        sessions: number;
        saves: number;
      };
    await waitFor(page, () => document.querySelector(".pane-panel textarea") !== null);
    const before = await counts();

    // The server still says signed in (a cookie problem, say): the error offers to sign in,
    // coming back here afterwards, and the session was asked again.
    await page.evaluate(() =>
      document.querySelector<HTMLTextAreaElement>(".pane-panel textarea")!.focus(),
    );
    await page.keyboard.type("Bonjour");
    await press(page, "Enter", ["Control"]);
    // The save runs in the background: its string's row says it failed, and opening it says why.
    await waitFor(page, () => document.querySelector(".row-not-saved") !== null);
    await page.evaluate(() =>
      document.querySelector<HTMLElement>(".row-link:has(.row-not-saved)")!.click(),
    );
    await waitFor(
      page,
      () => document.querySelector('.pane-panel [role="alert"] a')?.textContent === "Sign in",
    );
    expect(await text(page, '.pane-panel [role="alert"]')).toContain("You need to sign in");
    const signIn = await page.evaluate(() =>
      document
        .querySelector<HTMLAnchorElement>('.pane-panel [role="alert"] a')!
        .getAttribute("href"),
    );
    const here = await page.evaluate(() => location.pathname + location.search);
    expect(new URLSearchParams(here.split("?")[1]).get("id")).toStrictEqual(String(target.id));
    expect(signIn).toStrictEqual(`/signin?next=${encodeURIComponent(here)}`);
    const after = await counts();
    expect(after.saves).toStrictEqual(before.saves + 1);
    assert(after.sessions > before.sessions, "the session wasn't fetched again");

    // Signed out meanwhile: the header says so at once, and the panel invites to sign in.
    await page.evaluate(() => fetch("/test/sign-out"));
    await page.evaluate(() =>
      document.querySelector<HTMLTextAreaElement>(".pane-panel textarea")!.focus(),
    );
    await press(page, "Enter", ["Control"]);
    await waitFor(page, () => document.querySelector(".header a.btn")?.textContent === "Sign in");
    await waitFor(page, () => document.querySelector(".pane-panel .signin-prompt") !== null);
    // The only problems are the refused saves.
    expect(
      tab.problems.filter((p) => !/status of 401 .*\/translations\/fr\)$/.test(p)),
    ).toStrictEqual([]);
  },
);

browserTest(
  "setup link: fills in the key, which leaves the address bar and the history",
  { unclaimed: true },
  async ({ server, browser }) => {
    const { page, problems } = await openTab(browser, server, "/settings");
    await waitFor(page, () => location.pathname === "/setup");
    const main = await text(page, "main");
    expect(main).toContain("Anyone who can open this address can read your source text");
    expect(main).toContain("or the key in the server's log if you set none");

    // In a tab that already shows the setup page.
    await page.goto(`${server.url}/setup#key=key-from-the-first-link`);
    await waitFor(page, () => location.href.endsWith("/setup"));
    expect(await page.$eval("main input", (input) => input.value)).toBe("key-from-the-first-link");

    // In a new visit.
    await page.goto("about:blank");
    await page.goto(`${server.url}/setup#key=key-from-the-second-link`);
    await waitFor(page, () => location.href.endsWith("/setup"));
    expect(await page.$eval("main input", (input) => input.value)).toBe("key-from-the-second-link");
    const session = await page.createCDPSession();
    const { entries } = await session.send("Page.getNavigationHistory");
    expect(entries.map((entry) => entry.url)).toStrictEqual([
      "about:blank",
      `${server.url}/setup`,
      `${server.url}/setup`,
      "about:blank",
      `${server.url}/setup`,
    ]);
    expect(problems).toStrictEqual([]);
  },
);

browserTest(
  "setup key: entered privately in the form and setup closes after completion",
  {
    unclaimed: true,
    env: { SETUP_KEY: "browser-test-setup-key" },
    async prepare(service) {
      await service.ensureSetupToken(SYSTEM, { token: "browser-test-setup-key" });
    },
  },
  async ({ server, browser }) => {
    const { page, problems } = await openTab(browser, server, "/setup?token=ignored");
    await waitFor(page, () => document.querySelector("main form") !== null);
    const inputs = await page.$$("main input");
    await inputs[0].type("browser-test-setup-key");
    await inputs[1].type("Setup project");
    await inputs[3].type("Project Owner");
    await inputs[4].type("owner@example.com");
    await inputs[5].type("correct horse battery");
    await press(page, "Enter");
    await waitFor(page, () => location.pathname === "/");
    expect((await server.service.getSession(SYSTEM, {})).setupRequired).toBe(false);
    expect((await fetch(`${server.url}/setup`)).status).toBe(404);
    expect(problems).toStrictEqual([]);
  },
);
