// SPDX-License-Identifier: MIT
/**
 * The sample project in the website's screenshots: Quaso Quest, with English text written for
 * the pictures. The game's own English files stay empty, because its walkthrough fills them.
 */
import { type TextValue } from "@quaso/core";
import {
  type Actor,
  ANONYMOUS,
  type Service,
  SYSTEM,
  type TranslationProvider,
} from "@quaso/service";
import { readProjectFiles } from "../packages/server/src/dev_seed.ts";
import english from "./fixtures/quaso_quest_english.json" with { type: "json" };

export const translator = {
  email: "alex@example.com",
  password: crypto.randomUUID() + crypto.randomUUID(),
};

/** Answers a real translation job from `translations` (source text to English), offline. */
export function screenshotProvider(translations: Map<string, TextValue>): TranslationProvider {
  return {
    name: "fake",
    translate(request) {
      const answer = {
        translations: request.batch!.strings.map((string) => {
          const text = translations.get(JSON.stringify(string.english));
          if (text === undefined) throw new Error(`No sample translation for ${string.id}`);
          return { id: string.id, text };
        }),
      };
      return Promise.resolve({
        answer,
        usage: {
          inputTokens: Math.ceil((request.system.length + request.prompt.length) / 4),
          outputTokens: Math.ceil(JSON.stringify(answer).length / 4),
          thinkingTokens: 0,
        },
        durationMs: 0,
        model: request.model,
      });
    },
    generateText() {
      return Promise.resolve({
        text: "A playful meadow adventure: collect butter, dodge bees and meet Biscotte at the picnic.",
        usage: { inputTokens: 0, outputTokens: 0, thinkingTokens: 0 },
      });
    },
    listModels: () => Promise.resolve([]),
  };
}

export interface ScreenshotProject {
  admin: Actor;
  /** The featured strings' IDs, by key. */
  body: number;
  thanks: number;
  /** The game's English files, as `quaso download` writes them. */
  gameFiles: { path: string; content: string }[];
}

/** Fills an empty instance through the service: files, people, comments, terms and one job. */
export async function seedScreenshotProject(
  service: Service,
  gameDirectory: string,
  translations: Map<string, TextValue>,
): Promise<ScreenshotProject> {
  await service.updateSettings(SYSTEM, {
    name: "Quaso Quest",
    description:
      "A cat. A croissant. A very buttery adventure. Help bring Quaso Quest to more players.",
    syntax: { prefix: "{{", suffix: "}}", icu: true },
    llm: {
      autoTranslate: false,
      context: { fileContext: false },
      monthlyTokenBudget: 500_000,
      projectInstructions:
        "Keep the playful, warm tone. Quaso and Biscotte are character names. Preserve all placeholders.",
    },
  });
  const { config, sources, translations: committed } = await readProjectFiles(gameDirectory);
  await service.upload(SYSTEM, {
    files: sources,
    sourceLanguage: config.sourceLanguage,
    languages: config.languages,
    limits: config.limits,
    arguments: config.arguments,
  });
  const developer = await service.ensureDevAccount(SYSTEM, {});
  const admin: Actor = { type: "user", userId: developer.id };

  const importAs = async (language: string, as: "green" | "blue", path: string, text: string) => {
    const files = [{ path, content: text }];
    const imported = await service.importTranslations(admin, {
      language,
      files,
      as,
      keepIdentical: true,
    });
    if (imported.refused.length > 0) {
      throw new Error(`Sample translations were refused: ${JSON.stringify(imported.refused)}`);
    }
  };
  await importAs("en", "blue", "common.json", JSON.stringify(english["common.json"]));
  await importAs("en", "green", "game.json", JSON.stringify(english["game.json"]));
  for (const { path, content } of committed.get("es")!) await importAs("es", "blue", path, content);

  const strings = await service.listStrings(ANONYMOUS, { language: "en", limit: 500 });
  if (strings.nextCursor) throw new Error("The sample project no longer fits in one page");
  const featured = (key: string) => {
    const string = strings.strings.find((entry) => entry.file === "game.json" && entry.key === key);
    if (!string) throw new Error(`Quaso Quest no longer has the string ${key}`);
    return string.id;
  };
  const body = featured("welcome.body");
  const contributor = await seedPeople(service, admin, body, featured);
  await seedGlossary(service, admin);

  const green = strings.strings.filter((string) => string.translation?.colour === "green");
  for (const string of green) {
    translations.set(JSON.stringify(string.source), string.translation!.value);
  }
  await service.setSecret(admin, { name: "gemini_api_key", value: "offline-screenshot-key-DEMO" });
  const { job } = await service.createJob(admin, {
    languages: ["en"],
    strings: green.map((string) => string.id),
    retranslate: true,
  });
  await service.alarm();
  const finished = await service.getJob(admin, { id: job!.id });
  if (finished.status !== "done" || finished.progress.translated !== green.length) {
    throw new Error(`The sample translation job failed: ${JSON.stringify(finished)}`);
  }
  await service.updateSettings(admin, { llm: { autoTranslate: true } });

  const current = await service.listStrings(contributor, { language: "en", limit: 500 });
  const approvals = [];
  for (const key of ["chapter", "place", "world"]) {
    const line = current.strings.find((entry) => entry.id === featured(key))!;
    const suggestion = await service.suggest(contributor, {
      id: line.id,
      language: "en",
      kind: "approval",
      baseRevision: line.translation!.revision,
    });
    approvals.push(suggestion.id);
  }
  await service.reviewSuggestions(admin, { ids: approvals, action: "approve" });

  const exported = await service.exportFiles(admin, { languages: ["en"] });
  return { admin, body, thanks: featured("biscotte.thanks"), gameFiles: exported.files };
}

/** A community translator with suggestions for review, and a conversation about one string. */
async function seedPeople(
  service: Service,
  admin: Actor,
  body: number,
  featured: (key: string) => number,
) {
  const alex = await service.signUp(ANONYMOUS, {
    ...translator,
    displayName: "Alex",
  });
  await service.signOut(SYSTEM, { sessionId: alex.sessionId });
  const contributor: Actor = { type: "user", userId: alex.user.id };
  await service.requestVolunteer(contributor, {
    languages: ["en"],
    message: "I'd love to help translate Quaso Quest into English.",
  });
  await service.reviewVolunteer(admin, {
    userId: alex.user.id,
    approve: true,
    languages: ["en"],
  });
  const suggest = (key: string, value: string) =>
    service.suggest(contributor, {
      id: featured(key),
      language: "en",
      kind: "translation",
      value,
      baseRevision: 0,
    });
  await suggest("win.again", "One more slice!");
  await suggest("win.kicker", "MISSION DELICIOUSLY ACCOMPLISHED");
  await suggest("lose.retry", "Let's try again!");
  await service.addComment(contributor, {
    stringId: body,
    language: "en",
    body: "Use “pats of butter” for the pickups. Keep {total} and {seconds} exactly as written.",
  });
  await service.addComment(admin, {
    stringId: body,
    language: "en",
    body: "Agreed! Biscotte is the dog waiting at the picnic; keep his name in every language.",
  });
  return contributor;
}

async function seedGlossary(service: Service, admin: Actor) {
  await service.createGlossaryTerm(admin, {
    term: "Biscotte",
    kind: "keep",
    note: "The dog at the picnic. Keep this character's name in every language.",
  });
  await service.createGlossaryTerm(admin, {
    term: "Quaso",
    kind: "keep",
    note: "Our croissant-cat hero's name.",
  });
  await service.createGlossaryTerm(admin, {
    term: "noisettes de beurre",
    language: "en",
    kind: "translate",
    translation: "pats of butter",
    note: "The butter that players collect, not real hazelnuts.",
  });
}
