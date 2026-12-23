// SPDX-License-Identifier: MIT
import { expect, test } from "vitest";
import { ANONYMOUS, SYSTEM } from "@quaso/service";
import { prepareSetup } from "./setup_key.ts";
import { memoryLogger, testConfig } from "./testing/helpers.ts";
import { realService } from "./testing/real_service.ts";

const KEY = "operator-only-setup-key";
const SECRET = "instance-key-".repeat(4);

test("setup key: without SETUP_KEY the server makes one, logs it, and keeps it over restarts", async () => {
  const { service, close } = await realService();
  const log = memoryLogger();
  try {
    await prepareSetup(service, testConfig({ SETUP_KEY: "" }), SECRET, log);
    const { token } = await service.ensureSetupToken(SYSTEM, {});
    expect(log.lines[0].msg).toBe(
      `Setup required: open http://localhost:8000/setup and enter this setup key: ${token}`,
    );
    await prepareSetup(service, testConfig({ SETUP_KEY: "" }), SECRET, log);
    expect(log.lines[1].msg).toBe(log.lines[0].msg);
  } finally {
    close();
  }
});

test("setup key: a key the operator removed stops working and is never logged", async () => {
  const { service, close } = await realService();
  const log = memoryLogger();
  try {
    await prepareSetup(service, testConfig({ SETUP_KEY: KEY }), SECRET, log);
    await prepareSetup(service, testConfig({ SETUP_KEY: "" }), SECRET, log);
    expect(log.lines.length).toBe(2);
    expect(JSON.stringify(log.lines)).not.toContain(KEY);
    expect(await service.validateSetupToken(SYSTEM, { token: KEY })).toStrictEqual({ ok: false });
  } finally {
    close();
  }
});

test("setup key: uses the operator's key without logging it, and nothing after setup", async () => {
  const { service, close } = await realService();
  const log = memoryLogger();
  try {
    await prepareSetup(service, testConfig({ SETUP_KEY: KEY }), SECRET, log);
    expect(await service.validateSetupToken(SYSTEM, { token: KEY })).toStrictEqual({ ok: true });
    expect(JSON.stringify(log.lines)).not.toContain(KEY);
    await service.completeSetup(ANONYMOUS, {
      token: KEY,
      email: "owner@example.com",
      displayName: "Owner",
      password: "correct horse battery",
      projectName: "Setup test",
    });
    await prepareSetup(service, testConfig({ SETUP_KEY: "" }), SECRET, log);
    await prepareSetup(service, testConfig({ SETUP_KEY: "replacement-setup-key" }), SECRET, log);
    expect(log.lines.length).toBe(1);
    expect(
      await service.validateSetupToken(SYSTEM, { token: "replacement-setup-key" }),
    ).toStrictEqual({ ok: false });
  } finally {
    close();
  }
});
