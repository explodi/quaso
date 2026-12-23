// SPDX-License-Identifier: MIT
import { expect, test } from "vitest";
import { search, type SearchEntry } from "./search.ts";

const UPLOAD: SearchEntry = {
  href: "docs/cli.html#upload",
  page: "CLI",
  heading: "Upload",
  text: "Sends the source files.",
};
const EXIT_CODES: SearchEntry = {
  href: "docs/cli.html#exit-codes",
  page: "CLI",
  heading: "Exit codes",
  text: "An upload with failed strings returns 6.",
};
const TESTING: SearchEntry = {
  href: "docs/contributing/testing.html",
  page: "Upload tests",
  heading: "",
  text: "How to test an upload.",
  secondary: true,
};
const ENTRIES = [TESTING, EXIT_CODES, UPLOAD];

const found = (query: string) => search(ENTRIES, query).map((result) => result.href);

test("headings rank above text, and contributors' pages come last", () => {
  expect(found("upload")).toStrictEqual([UPLOAD.href, EXIT_CODES.href, TESTING.href]);
});

test("words are found at their start, and sections with more of them come first", () => {
  expect(found("EXIT upl")).toStrictEqual([EXIT_CODES.href, UPLOAD.href, TESTING.href]);
  expect(found("codes missing")).toStrictEqual([EXIT_CODES.href]);
  expect(found("load")).toStrictEqual([]);
});

test("a question finds its subject, in the singular or the plural", () => {
  expect(found("What is an exit code?")).toStrictEqual([EXIT_CODES.href]);
  expect(found("how do I upload")).toStrictEqual(found("uploads"));
  expect(found("what is it")).toStrictEqual([]);
});

test("a rare word tells more than a common one", () => {
  const files = ["a", "b", "c"].map((name) => ({ ...UPLOAD, href: name, heading: "Files" }));
  const quota = { ...UPLOAD, href: "quota", heading: "Quota", text: "" };
  expect(search([...files, quota], "file quota")[0].href).toBe("quota");
});

test("empty queries and punctuation find nothing", () => {
  expect(found("  ")).toStrictEqual([]);
  expect(found("c++ (")).toStrictEqual([]);
});

test("the excerpt marks the words found", () => {
  expect(search([UPLOAD], "source")[0].excerpt).toStrictEqual([
    { text: "Sends the ", match: false },
    { text: "source", match: true },
    { text: " files.", match: false },
  ]);
});

test("a long text is cut between words, around the first word found", () => {
  const text = `${"before ".repeat(20)}needle ${"after ".repeat(40)}`;
  const [result] = search([{ ...UPLOAD, text }], "needle");
  expect(result.excerpt[0].text).toMatch(/^…before (before )+$/);
  expect(result.excerpt[1]).toStrictEqual({ text: "needle", match: true });
  expect(result.excerpt[2].text).toMatch(/ after…$/);
});
