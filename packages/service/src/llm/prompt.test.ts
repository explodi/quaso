// SPDX-License-Identifier: MIT
import { assert, expect, test } from "vitest";
import { DEFAULT_SYNTAX, PROMPT_PLACEHOLDERS } from "@quaso/core";
import { DEFAULT_PROMPT_TEMPLATE } from "../settings.ts";
import {
  argumentRules,
  DEFAULT_SYSTEM,
  expectedOutputTokens,
  ICU_RULES,
  maskString,
  type PromptContext,
  type PromptString,
  renderPrompt,
  renderTemplate,
  responseSchemaFor,
} from "./prompt.ts";

function context(extra: Partial<PromptContext> = {}): PromptContext {
  return {
    sourceLanguage: "en",
    targetLanguage: "pl",
    syntax: DEFAULT_SYNTAX,
    projectName: "Quaso Quest",
    projectDescription: "A cozy puzzle adventure with a little lantern.",
    projectInstructions: "",
    languageInstructions: "",
    fileName: "common.json",
    fileContext: "",
    otherLanguages: [],
    identicalStrings: [],
    neighbours: [],
    references: new Map(),
    glossary: "",
    customInstruction: "",
    ...extra,
  };
}

const COINS: PromptString = {
  id: 12,
  key: "coins",
  kind: "plural",
  english: { one: "{{count}} coin", other: "{{count}} coins" },
  description: "",
  maxLength: null,
};

const AGAIN: PromptString = {
  id: 13,
  key: "main.playAgain",
  kind: "text",
  english: "$t(common:play) again",
  description: "The button after a game over",
  maxLength: 20,
};

/** The lines of `%strings%`, parsed. */
function stringLines(prompt: string): Record<string, unknown>[] {
  return prompt
    .split("\n")
    .filter((line) => line.startsWith('{"id":"s'))
    .map((line) => JSON.parse(line));
}

test("prompt: the default template uses every placeholder and splits at the marker", () => {
  for (const placeholder of PROMPT_PLACEHOLDERS) {
    assert(DEFAULT_PROMPT_TEMPLATE.includes(placeholder), placeholder);
  }
  const rendered = renderPrompt(DEFAULT_PROMPT_TEMPLATE, [COINS], context());
  expect(rendered.system).toContain("from English (en) into Polish (pl)");
  expect(rendered.system).toContain(`Keep every placeholder listed in a string's "placeholders"`);
  expect(rendered.system.includes("%%"), "notes are never sent").toBeFalsy();
  expect(rendered.system.includes("---STRINGS---")).toBeFalsy();
  expect(rendered.prompt).toContain("The strings come from the file common.json.");
  expect(rendered.prompt.includes("---STRINGS---")).toBeFalsy();
  // Stable parts first: the strings aren't in the system instruction.
  expect(rendered.system.includes('"id":"s12"')).toBeFalsy();
});

test("prompt: a Polish plural string with its forms and example numbers", () => {
  const rendered = renderPrompt(DEFAULT_PROMPT_TEMPLATE, [COINS], context());
  const [line] = stringLines(rendered.prompt);
  expect(line).toStrictEqual({
    id: "s12",
    key: "coins",
    english: { one: "{{count}} coin", other: "{{count}} coins" },
    forms: {
      one: "1",
      few: "2–4, 22–24, 32–34, …",
      many: "0, 5–21, 25–31, …",
      other: "1.5",
    },
    placeholders: ["{{count}}"],
  });
  expect(rendered.system).toContain("one (1); few (2–4, 22–24, 32–34, …)");
  expect(rendered.batch.strings[0].forms).toStrictEqual(["one", "few", "many", "other"]);
  expect(rendered.batch.targetLanguage).toBe("pl");
});

test("prompt: references are masked, with what they stand for, within the limit", () => {
  const references = new Map([["$t(common:play)", { english: "Play", translation: "Graj" }]]);
  const rendered = renderPrompt(DEFAULT_PROMPT_TEMPLATE, [AGAIN], context({ references }));
  const [line] = stringLines(rendered.prompt);
  expect(line.english).toBe("⟦1⟧ again");
  expect(line.references).toStrictEqual({ "⟦1⟧": '"Graj" (English (en): "Play")' });
  expect(line.description).toBe("The button after a game over");
  // The limit counts the reference as stored: 20 − (15 − 3) = 8 for what the model writes.
  expect(line.maxLength).toBe(8);
  expect(rendered.masked.get("s13")?.references).toStrictEqual(["$t(common:play)"]);
  expect(rendered.batch.strings[0].english).toBe("⟦1⟧ again");
});

test("prompt: an untranslated reference names the actual source language", () => {
  const rendered = renderPrompt(
    DEFAULT_PROMPT_TEMPLATE,
    [{ ...AGAIN, english: "$t(common:play) à nouveau" }],
    context({
      sourceLanguage: "fr",
      targetLanguage: "uk",
      references: new Map([["$t(common:play)", { english: "Jouer", translation: null }]]),
    }),
  );
  const [line] = stringLines(rendered.prompt);
  expect(line.english).toBe("⟦1⟧ à nouveau");
  expect(line.references).toStrictEqual({
    "⟦1⟧": '"Jouer" (in French (fr); its translation is inserted)',
  });
  expect(rendered.batch.sourceLanguage).toBe("fr");
  expect(rendered.batch.targetLanguage).toBe("uk");
});

test("prompt: French source, Ukrainian target and German/Spanish references keep their own languages", () => {
  const rendered = renderPrompt(
    DEFAULT_PROMPT_TEMPLATE,
    [{ ...AGAIN, english: "$t(common:play) à nouveau" }],
    context({
      sourceLanguage: "fr",
      targetLanguage: "uk",
      references: new Map([["$t(common:play)", { english: "Jouer", translation: "Грати" }]]),
      otherLanguages: [
        { id: 13, language: "de", value: "Noch einmal spielen", proofread: true },
        { id: 13, language: "es", value: "Jugar de nuevo", proofread: true },
      ],
    }),
  );
  const line = stringLines(rendered.prompt).find((item) => item.key === AGAIN.key);
  expect(line?.english).toBe("⟦1⟧ à nouveau");
  expect(line?.references).toStrictEqual({
    "⟦1⟧": '"Грати" (French (fr): "Jouer")',
  });
  expect(rendered.masked.get("s13")?.references).toStrictEqual(["$t(common:play)"]);
  expect(rendered.system).toContain("from French (fr) into Ukrainian (uk)");
  expect(rendered.system).toContain(
    "follow the source when they disagree, even if a reference is proofread",
  );
  expect(rendered.system).toContain(
    "Do not copy their mistakes or switch the output language from Ukrainian (uk)",
  );
  expect(rendered.prompt).toContain(
    '{"id":"s13","language":"de","translation":"Noch einmal spielen","proofread":true}',
  );
  expect(rendered.prompt).toContain(
    '{"id":"s13","language":"es","translation":"Jugar de nuevo","proofread":true}',
  );
});

test("prompt: a German project uses German labels without changing the Ukrainian target", () => {
  const rendered = renderPrompt(
    DEFAULT_PROMPT_TEMPLATE,
    [{ ...AGAIN, english: "Noch einmal $t(common:play)" }],
    context({
      sourceLanguage: "de",
      targetLanguage: "uk",
      references: new Map([["$t(common:play)", { english: "Spielen", translation: null }]]),
    }),
  );
  expect(rendered.system).toContain("from German (de) into Ukrainian (uk)");
  expect(stringLines(rendered.prompt)[0].references).toStrictEqual({
    "⟦1⟧": '"Spielen" (in German (de); its translation is inserted)',
  });
  expect(rendered.batch.sourceLanguage).toBe("de");
  expect(rendered.batch.targetLanguage).toBe("uk");
});

test("prompt: plural forms share one numbering of references", () => {
  const masked = maskString(
    {
      kind: "plural",
      english: { one: "$t(a) and $t(b)", other: "$t(b) and $t(a), {{count}}" },
      maxLength: null,
    },
    "de",
    DEFAULT_SYNTAX,
  );
  expect(masked.english).toStrictEqual({ one: "⟦2⟧ and ⟦1⟧", other: "⟦1⟧ and ⟦2⟧, {{count}}" });
  expect(masked.references).toStrictEqual(["$t(b)", "$t(a)"]);
  expect(masked.forms).toStrictEqual(["one", "other"]);
});

test("prompt: neighbours, other languages, identical strings and the custom instruction", () => {
  const rendered = renderPrompt(
    DEFAULT_PROMPT_TEMPLATE,
    [COINS],
    context({
      neighbours: [{ key: "saved", english: "Game saved.", translation: "Gra zapisana." }],
      otherLanguages: [
        {
          id: 12,
          language: "de",
          value: { one: "{{count}} Münze" },
          proofread: true,
        },
      ],
      identicalStrings: [{ english: "Back", translation: "Wróć" }],
      fileContext: "The game's shared words.",
      customInstruction: "Use the informal you.",
      projectInstructions: "Keep the name Quaso Quest.",
      languageInstructions: "Address the player informally.",
    }),
  );
  expect(rendered.prompt).toContain(
    '{"key":"saved","english":"Game saved.","translation":"Gra zapisana."}',
  );
  expect(rendered.prompt).toContain(
    '{"id":"s12","language":"de","translation":{"one":"{{count}} Münze"},"proofread":true}',
  );
  expect(rendered.prompt).toContain('{"english":"Back","translation":"Wróć"}');
  expect(rendered.prompt).toContain("About this file:\nThe game's shared words.");
  assert(rendered.prompt.endsWith("Use the informal you."), rendered.prompt);
  expect(rendered.system).toContain("Instructions for the project:\nKeep the name Quaso Quest.");
  expect(rendered.system).toContain(
    "Instructions for Polish (pl):\nAddress the player informally.",
  );
});

test("prompt: empty optional sections vanish, headings and all", () => {
  const rendered = renderPrompt(
    DEFAULT_PROMPT_TEMPLATE,
    [COINS],
    context({ projectDescription: "" }),
  );
  const all = `${rendered.system}\n${rendered.prompt}`;
  for (const heading of [
    "About Quaso Quest",
    "Instructions for the project",
    "Instructions for Polish",
    "About this file",
    "Glossary",
    "other languages",
    "elsewhere in the project",
    "The strings around them",
    "An instruction for this run",
  ]) {
    expect(all.includes(heading), heading).toBeFalsy();
  }
  expect(all.includes("%"), all).toBeFalsy();
  expect(/\n\n\n/.test(all), "no empty paragraphs").toBeFalsy();
});

test("prompt: outdated translations and refused answers are shown, masked", () => {
  const rendered = renderPrompt(
    DEFAULT_PROMPT_TEMPLATE,
    [
      {
        ...AGAIN,
        outdated: "$t(common:play) jeszcze",
        refused: { answer: "⟦1⟧ ponownie!!", reasons: ["At most 8 characters; this has 14."] },
      },
    ],
    context(),
  );
  const [line] = stringLines(rendered.prompt);
  expect(line.outdatedTranslation).toBe("⟦1⟧ jeszcze");
  expect(line.refused).toStrictEqual({
    answer: "⟦1⟧ ponownie!!",
    reasons: ["At most 8 characters; this has 14."],
  });
});

test("prompt: templates without the marker, notes, unknown and repeated placeholders", () => {
  const values = {
    strings: "S",
    fileName: "a.json",
    customInstruction: "",
    projectName: "%fileName%",
  };
  expect(
    renderTemplate(
      "%% a note\nFile %fileName%, %fileName%.\n\n%customInstruction%\n\n%strings% 100%",
      values,
    ),
  ).toStrictEqual({ system: DEFAULT_SYSTEM, prompt: "File a.json, a.json.\n\nS 100%" });
  // A value is inserted once: a placeholder inside it stays as it is.
  expect(renderTemplate("%projectName%", values).prompt).toBe("%fileName%");
  expect(renderTemplate("Rules\n---STRINGS---\n%strings%", values)).toStrictEqual({
    system: "Rules",
    prompt: "S",
  });
  // The strings always go, even in a paragraph with an empty placeholder.
  expect(renderTemplate("%customInstruction%\nThe strings:\n%strings%", values).prompt).toBe(
    "The strings:\nS",
  );
});

test("prompt: the output estimate grows with the forms", () => {
  const text = renderPrompt(DEFAULT_PROMPT_TEMPLATE, [AGAIN], context());
  const plural = renderPrompt(DEFAULT_PROMPT_TEMPLATE, [COINS], context());
  assert(expectedOutputTokens(text) > 0);
  assert(expectedOutputTokens(plural) > expectedOutputTokens(text));
});

test("prompt: a string lists the app's own placeholders beside i18next's", () => {
  const syntax = { prefix: "{{", suffix: "}}", extra: [{ prefix: "{", suffix: "}" }] };
  const hiring: PromptString = {
    id: 14,
    key: "jobs.title",
    kind: "text",
    english: "{companyName} has {{count}} jobs at {companyName}",
    description: "",
    maxLength: null,
  };
  const rendered = renderPrompt(DEFAULT_PROMPT_TEMPLATE, [hiring], context({ syntax }));
  const [line] = stringLines(rendered.prompt);
  expect(line.placeholders).toStrictEqual(["{companyName}", "{{count}}"]);
});

test("prompt: a string lists the placeholders the target language may leave out", () => {
  const syntax = {
    prefix: "{{",
    suffix: "}}",
    extra: [{ prefix: "{", suffix: "}" }],
    optional: [{ placeholder: "{article}", languages: ["pl"] }],
  };
  const seeking: PromptString = {
    id: 15,
    key: "jobs.seeking",
    kind: "text",
    english: "Looking for work as {article} {profession}",
    description: "",
    maxLength: null,
  };
  const polish = renderPrompt(DEFAULT_PROMPT_TEMPLATE, [seeking], context({ syntax }));
  expect(stringLines(polish.prompt)[0].optionalPlaceholders).toStrictEqual(["{article}"]);
  const german = renderPrompt(
    DEFAULT_PROMPT_TEMPLATE,
    [seeking],
    context({ syntax, targetLanguage: "de" }),
  );
  expect(stringLines(german.prompt)[0].optionalPlaceholders).toBe(undefined);
});

/** The `required` of the answer's `forms`, for a batch's strings. */
function requiredForms(strings: Parameters<typeof responseSchemaFor>[0]): unknown {
  const schema = responseSchemaFor(strings) as {
    properties: { translations: { items: { properties: { forms: { required?: unknown } } } } };
  };
  return schema.properties.translations.items.properties.forms.required;
}

test("prompt: the answer's schema requires the plural forms every plural string needs", () => {
  const cardinal = { id: "s1", kind: "plural" as const, english: { one: "a", other: "b" } };
  const ordinal = { id: "s2", kind: "ordinal" as const, english: { one: "a", other: "b" } };
  const text = { id: "s3", kind: "text" as const, english: "c" };
  expect(requiredForms([{ ...cardinal, forms: ["one", "many", "other"] }, text])).toStrictEqual([
    "one",
    "many",
    "other",
  ]);
  expect(
    requiredForms([
      { ...cardinal, forms: ["one", "many", "other"] },
      { ...ordinal, forms: ["one", "other"] },
    ]),
  ).toStrictEqual(["one", "other"]);
});

test("prompt: without a plural string, the answer's schema takes only a text", () => {
  const icuPlural = {
    id: "s1",
    kind: "text" as const,
    english: "{count, plural, one {# coin} other {# coins}}",
  };
  const schema = responseSchemaFor([icuPlural]) as {
    properties: { translations: { items: { properties: object; required: string[] } } };
  };
  const item = schema.properties.translations.items;
  expect(item.properties).toHaveProperty("text");
  expect(item.properties).not.toHaveProperty("forms");
  expect(item.required).toStrictEqual(["id", "text"]);
});

test("prompt: ICU projects get the ICU rules; others don't", () => {
  const icu = renderPrompt(
    DEFAULT_PROMPT_TEMPLATE,
    [COINS],
    context({ syntax: { ...DEFAULT_SYNTAX, icu: true } }),
  );
  expect(icu.system).toContain(ICU_RULES);
  const plain = renderPrompt(DEFAULT_PROMPT_TEMPLATE, [COINS], context());
  expect(plain.system.includes(ICU_RULES)).toBeFalsy();
});

const ICU_SYNTAX = { ...DEFAULT_SYNTAX, icu: true };

const JOINED: PromptString = {
  id: 14,
  key: "posts.joined",
  kind: "text",
  english: "Excited to join {company}!",
  description: "",
  maxLength: null,
  arguments: [
    {
      name: "authorGender",
      cases: ["female", "male"],
      description: "The gender of the person who wrote the post. other: nonbinary, or not known.",
    },
  ],
};

const AUTHOR_GENDER_DEFINITION =
  'The arguments, one JSON object per line:\n{"name":"authorGender","cases":["female","male","other"],"description":"The gender of the person who wrote the post. other: nonbinary, or not known."}';

test("prompt: a string's line names its arguments", () => {
  const rendered = renderPrompt(
    DEFAULT_PROMPT_TEMPLATE,
    [JOINED],
    context({ targetLanguage: "es", syntax: ICU_SYNTAX }),
  );
  expect(stringLines(rendered.prompt)[0].arguments).toStrictEqual(["authorGender"]);
});

test("prompt: an argument is described with its rules, with the other case", () => {
  const rendered = renderPrompt(
    DEFAULT_PROMPT_TEMPLATE,
    [JOINED],
    context({ targetLanguage: "es", syntax: ICU_SYNTAX }),
  );
  expect(rendered.system).toContain(`${argumentRules("es")}\n\n${AUTHOR_GENDER_DEFINITION}\n`);
});

test("prompt: an argument several strings receive is described once", () => {
  const rendered = renderPrompt(
    DEFAULT_PROMPT_TEMPLATE,
    [JOINED, { ...JOINED, id: 15, key: "posts.left" }],
    context({ targetLanguage: "es", syntax: ICU_SYNTAX }),
  );
  expect(rendered.system.split(AUTHOR_GENDER_DEFINITION).length).toBe(2);
  expect(rendered.prompt.includes("The gender of the person who wrote the post")).toBe(false);
});

test("prompt: a batch with arguments gets the rules for them", () => {
  const rendered = renderPrompt(
    DEFAULT_PROMPT_TEMPLATE,
    [JOINED],
    context({ targetLanguage: "es", syntax: ICU_SYNTAX }),
  );
  expect(rendered.system).toContain(argumentRules("es"));
});

test("prompt: ICU argument rules preserve declared cases for a non-English source", () => {
  const rendered = renderPrompt(
    DEFAULT_PROMPT_TEMPLATE,
    [{ ...JOINED, english: "Heureux de rejoindre {company} !" }],
    context({ sourceLanguage: "fr", targetLanguage: "uk", syntax: ICU_SYNTAX }),
  );
  expect(rendered.system).not.toMatch(/\bEnglish\b/);
  expect(rendered.system).toContain("Where Ukrainian makes words agree");
  expect(rendered.system).toContain("with only the listed cases and always other");
  expect(rendered.system).toContain("do not rephrase a sentence to avoid the agreement");
  expect(stringLines(rendered.prompt)[0]).toStrictEqual({
    id: "s14",
    key: "posts.joined",
    english: "Heureux de rejoindre {company} !",
    placeholders: ["{company}"],
    arguments: ["authorGender"],
  });
});

test("prompt: a batch without arguments doesn't get their rules", () => {
  const rendered = renderPrompt(
    DEFAULT_PROMPT_TEMPLATE,
    [COINS],
    context({ targetLanguage: "es", syntax: ICU_SYNTAX }),
  );
  expect(rendered.system.includes(argumentRules("es"))).toBeFalsy();
});

test("prompt: without ICU MessageFormat, arguments are neither listed nor explained", () => {
  const rendered = renderPrompt(
    DEFAULT_PROMPT_TEMPLATE,
    [JOINED],
    context({ targetLanguage: "es" }),
  );
  expect(stringLines(rendered.prompt)[0].arguments).toBe(undefined);
  expect(rendered.system.includes(argumentRules("es"))).toBeFalsy();
  expect(rendered.system.includes("The arguments, one JSON object per line:")).toBe(false);
});

test("prompt: a mayor's declared pronouns reach translation even when English has no select", () => {
  const mayor: PromptString = {
    id: 15,
    key: "newspaper.mayor",
    kind: "text",
    english: "The mayor welcomed {name}.",
    description: "A newspaper refers to the player, who chooses their pronouns.",
    maxLength: null,
    arguments: [
      {
        name: "gender",
        cases: ["female", "male"],
        description:
          "female: she/her; male: he/him; other: they/them, with natural ungendered wording.",
      },
    ],
  };
  const rendered = renderPrompt(
    DEFAULT_PROMPT_TEMPLATE,
    [mayor],
    context({ targetLanguage: "es", syntax: ICU_SYNTAX, projectName: "Quaso Quest" }),
  );

  expect(stringLines(rendered.prompt)[0]).toStrictEqual({
    id: "s15",
    key: "newspaper.mayor",
    english: "The mayor welcomed {name}.",
    description: "A newspaper refers to the player, who chooses their pronouns.",
    placeholders: ["{name}"],
    arguments: ["gender"],
  });
  expect(rendered.system).toContain(
    '{"name":"gender","cases":["female","male","other"],"description":"female: she/her; male: he/him; other: they/them, with natural ungendered wording."}',
  );
  expect(rendered.system).toContain(
    "Where Spanish makes words agree with one of them, write a select block",
  );
  expect(rendered.system).toContain(
    "Put the whole phrase or sentence that changes inside each case",
  );
  expect(rendered.system).toContain("In each named case except other");
  expect(rendered.system).toContain(
    "word it so that it assumes no gender, rephrasing around the words that would agree if needed",
  );
  expect(rendered.system).toContain(
    "a neutral paraphrase does not assign that gender to the person",
  );
  expect(rendered.system).toContain("la persona en la alcaldía");
});

test("prompt: nested gender and count instructions keep runtime hashes numeric", () => {
  const rendered = renderPrompt(
    DEFAULT_PROMPT_TEMPLATE,
    [
      {
        ...JOINED,
        english:
          "{count, plural, one {The mayor opened # park.} other {The mayor opened # parks.}}",
      },
    ],
    context({ targetLanguage: "de", syntax: ICU_SYNTAX }),
  );

  expect(rendered.system).toContain("inside an intervening select block it becomes a literal hash");
  expect(rendered.system).toContain(
    "put the select outside the plural, with a complete plural block inside each select case",
  );
  expect(rendered.system).toContain("# renders a numeral in digits, not words");
  expect(rendered.system).toContain("including many, must be grammatical with that numeral");
  expect(rendered.system).toContain("# does not stand for the word million or millón");
});
