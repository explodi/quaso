// SPDX-License-Identifier: MIT
/**
 * Preloaded into the built CLI (`node --import`), it answers the Gemini API's requests without
 * a network: every translation is the source text after a `~`. LLM_STUB says how it behaves:
 * `ok`, `bad-key`, or a signal such as `SIGINT`, sent to this process at the second translation,
 * which then gets no answer. The signal comes twice, as under `npx`, which passes on a Ctrl-C
 * that the terminal has sent already.
 */
import process from "node:process";

const mode = process.env.LLM_STUB;
let translations = 0;

globalThis.fetch = async (url, init) => {
  if (!String(url).startsWith("https://generativelanguage.googleapis.com/")) {
    throw new TypeError(`The stub refuses ${url}`);
  }
  if (mode === "bad-key") return refusedKey();
  const { contents } = JSON.parse(init.body);
  const prompt = contents.flatMap(({ parts }) => parts.map(({ text }) => text)).join("\n");
  const strings = prompt
    .split("\n")
    .filter((line) => line.startsWith('{"id":'))
    .map((line) => JSON.parse(line));
  if (strings.length === 0) return answer("The strings of a game menu.");
  translations++;
  if (mode.startsWith("SIG") && translations === 2) {
    process.kill(process.pid, mode);
    setImmediate(() => process.kill(process.pid, mode));
    return new Promise(() => {});
  }
  return answer(
    JSON.stringify({
      translations: strings.map(({ id, english }) => ({ id, text: `~${english}` })),
    }),
  );
};

function refusedKey() {
  const details = [
    { "@type": "type.googleapis.com/google.rpc.ErrorInfo", reason: "API_KEY_INVALID" },
  ];
  const error = { code: 400, message: "API key not valid.", status: "INVALID_ARGUMENT", details };
  return Response.json({ error }, { status: 400 });
}

function answer(text) {
  return Response.json({
    candidates: [{ content: { parts: [{ text }] }, finishReason: "STOP" }],
    usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 50 },
  });
}
