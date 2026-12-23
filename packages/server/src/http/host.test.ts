// SPDX-License-Identifier: MIT
import { expect, test } from "vitest";
import { isLocalHost } from "./host.ts";

test("isLocalHost: addresses and names of the local network", () => {
  expect(isLocalHost("192.168.1.10:8000")).toBe(true);
  expect(isLocalHost("[fd00::10]:8000")).toBe(true);
  expect(isLocalHost("localhost:8000")).toBe(true);
  expect(isLocalHost("nas")).toBe(true);
  expect(isLocalHost("nas.local:8000")).toBe(true);
  expect(isLocalHost("host.docker.internal:8000")).toBe(true);
});

test("isLocalHost: names a website can own, and nonsense", () => {
  expect(isLocalHost("evil.example")).toBe(false);
  expect(isLocalHost("evil.example:8000")).toBe(false);
  expect(isLocalHost("192.168.1.10.evil.example")).toBe(false);
  expect(isLocalHost("evil.example.")).toBe(false);
  expect(isLocalHost("notlocal.example")).toBe(false);
  expect(isLocalHost("")).toBe(false);
});
