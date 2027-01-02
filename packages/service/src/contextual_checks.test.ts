// SPDX-License-Identifier: MIT
import { expect, test } from "vitest";
import { openAsyncSqlite } from "./adapters/node_async_sqlite.ts";
import { SYSTEM } from "./api.ts";
import { refreshContextualChecks, withContextualChecks } from "./contextual_checks.ts";
import type { Sql, SqlRow, Statement } from "./ports.ts";
import { createAsyncService } from "./service_async.ts";
import { RevisionConflict } from "./write.ts";
import { openNodeSqlite } from "./adapters/node_sqlite.ts";
import { migrate } from "./migrate.ts";
import { MIGRATION_1 } from "./migrations/001_initial.ts";
import { DATABASE_VERSION } from "./migrations.ts";

test("duplicate warnings flag both keys, stay nonblocking and disappear after correction", async () => {
  const opened = openAsyncSqlite(":memory:");
  try {
    const service = createAsyncService({
      sql: opened.sql,
      scheduler: { schedule() {}, cancel() {} },
      secretKey: "test",
    });
    await service.start();
    await service.upload(SYSTEM, {
      files: [
        {
          path: "buildings.json",
          repoPath: "buildings.json",
          content: '{"barn":"Storage Barn","loft":"Hay Loft"}',
        },
      ],
      languages: ["de"],
    });
    await service.importTranslations(SYSTEM, {
      language: "de",
      as: "blue",
      files: [{ path: "buildings.json", content: '{"barn":"Scheune","loft":"scheune"}' }],
    });
    const qa = await service.listStrings(SYSTEM, { language: "de", state: "qa" });
    expect(qa.total).toBe(2);
    const barn = qa.strings[0];
    const detail = await service.getString(SYSTEM, { id: barn.id, language: "de" });
    expect(detail.checks[0].check).toBe("duplicate_translation");
    expect(detail.checks[0].severity).toBe("warning");
    expect(detail.checks[0].message).toContain("loft");
    expect(detail.checks[0].message).toContain("Hay Loft");
    expect((await service.getStatus(SYSTEM, {})).languages[0].qa).toBe(2);
    await service.importTranslations(SYSTEM, {
      language: "de",
      as: "blue",
      overwrite: true,
      files: [{ path: "buildings.json", content: '{"loft":"Heuboden"}' }],
    });
    expect((await service.listStrings(SYSTEM, { language: "de", state: "qa" })).total).toBe(0);
    expect((await service.getString(SYSTEM, { id: barn.id, language: "de" })).checks).toStrictEqual(
      [],
    );
  } finally {
    opened.close();
  }
});

test("progress read between a commit and its check refresh isn't served after the refresh", async () => {
  const opened = openAsyncSqlite(":memory:");
  try {
    const service = createAsyncService({
      sql: opened.sql,
      scheduler: { schedule() {}, cancel() {} },
      secretKey: "test",
    });
    await service.start();
    await service.upload(SYSTEM, {
      files: [
        {
          path: "buildings.json",
          repoPath: "buildings.json",
          content: '{"barn":"Storage Barn","loft":"Hay Loft"}',
        },
      ],
      languages: ["de"],
    });
    await service.importTranslations(SYSTEM, {
      language: "de",
      as: "blue",
      files: [{ path: "buildings.json", content: '{"barn":"Scheune","loft":"Heuboden"}' }],
    });
    const [[{ revision }]] = await opened.sql.read([
      { sql: "SELECT CAST(value AS INTEGER) AS revision FROM meta WHERE key = 'revision'" },
    ]);
    // A commit that bypasses the service's check refresh, as if the read below came in between.
    await opened.sql.commit(Number(revision), [
      {
        sql: `UPDATE translations SET value = '"scheune"' WHERE language = 'de'
          AND string_id = (SELECT id FROM strings WHERE display_key = 'loft')`,
      },
    ]);
    expect((await service.getStatus(SYSTEM, {})).languages[0].qa).toBe(0);
    await refreshContextualChecks(opened.sql);
    expect((await service.getStatus(SYSTEM, {})).languages[0].qa).toBe(2);
  } finally {
    opened.close();
  }
});

async function twoFileProject(sql: Sql) {
  const service = createAsyncService({
    sql,
    scheduler: { schedule() {}, cancel() {} },
    secretKey: "test",
  });
  await service.start();
  await service.upload(SYSTEM, {
    files: [
      {
        path: "menu.json",
        repoPath: "menu.json",
        content: '{"open":"Open","start":"Start","quit":"Quit"}',
      },
      { path: "dialog.json", repoPath: "dialog.json", content: '{"open":"Open","close":"Close"}' },
    ],
    languages: ["de", "fr"],
  });
  await service.importTranslations(SYSTEM, {
    language: "de",
    as: "blue",
    files: [
      { path: "menu.json", content: '{"open":"Öffnen","start":"Beginnen","quit":"Beenden"}' },
      { path: "dialog.json", content: '{"open":"Aufmachen","close":"Schließen"}' },
    ],
  });
  await service.importTranslations(SYSTEM, {
    language: "fr",
    as: "blue",
    files: [{ path: "dialog.json", content: '{"open":"Ouvrir","close":"ouvrir"}' }],
  });
  return service;
}

const MENU = {
  path: "menu.json",
  repoPath: "menu.json",
  content: '{"open":"Open","start":"Start","quit":"Quit"}',
};

const EXTRA_CHECKS: Statement = {
  sql: "SELECT string_id, language, extra_checks FROM translations ORDER BY string_id, language",
};

/** The checks as stored, and as a full refresh then stores them. */
async function storedAndFull(sql: Sql) {
  const [stored] = await sql.read([EXTRA_CHECKS]);
  await refreshContextualChecks(sql);
  const [full] = await sql.read([EXTRA_CHECKS]);
  return { stored, full };
}

/** Which translations have warnings, as "string language". */
function warned(rows: SqlRow[]) {
  return rows
    .filter((row) => row.extra_checks !== "[]")
    .map((row) => `${row.string_id} ${row.language}`);
}

test("checks refreshed after each translation save equal a full refresh's", async () => {
  const opened = openAsyncSqlite(":memory:");
  try {
    const service = await twoFileProject(opened.sql);
    const afterImports = await storedAndFull(opened.sql);
    expect(afterImports.stored).toStrictEqual(afterImports.full);
    // menu › open and dialog › open differ in German; both French values are "ouvrir".
    expect(warned(afterImports.full)).toStrictEqual(["1 de", "4 de", "4 fr", "5 fr"]);

    await service.importTranslations(SYSTEM, {
      language: "de",
      as: "blue",
      overwrite: true,
      files: [{ path: "menu.json", content: '{"quit":"beginnen"}' }],
    });
    const afterDuplicate = await storedAndFull(opened.sql);
    expect(afterDuplicate.stored).toStrictEqual(afterDuplicate.full);
    expect(warned(afterDuplicate.full)).toStrictEqual([
      "1 de",
      "2 de",
      "3 de",
      "4 de",
      "4 fr",
      "5 fr",
    ]);

    await service.importTranslations(SYSTEM, {
      language: "de",
      as: "blue",
      overwrite: true,
      files: [{ path: "dialog.json", content: '{"open":"Öffnen"}' }],
    });
    const afterAgreeing = await storedAndFull(opened.sql);
    expect(afterAgreeing.stored).toStrictEqual(afterAgreeing.full);
    expect(warned(afterAgreeing.full)).toStrictEqual(["2 de", "3 de", "4 fr", "5 fr"]);
  } finally {
    opened.close();
  }
});

test("a translation save reads the translations it can affect, not the whole project", async () => {
  const opened = openAsyncSqlite(":memory:");
  const reads: string[] = [];
  const recording: Sql = {
    ...opened.sql,
    read(statements) {
      reads.push(...statements.map((statement) => statement.sql));
      return opened.sql.read(statements);
    },
  };
  try {
    const service = await twoFileProject(recording);
    reads.length = 0;
    await service.importTranslations(SYSTEM, {
      language: "de",
      as: "blue",
      overwrite: true,
      files: [{ path: "menu.json", content: '{"quit":"beginnen"}' }],
    });
    const scoped = reads.filter((sql) => sql.includes("WITH scope"));
    const whole = reads.filter(
      (sql) => sql.includes("extra_checks") && !sql.includes("WITH scope"),
    );
    expect([scoped.length, whole.length]).toStrictEqual([1, 0]);
  } finally {
    opened.close();
  }
});

/** A `Sql` that notes the statements it reads. */
function recordingReads(sql: Sql) {
  const reads: Statement[] = [];
  const recording: Sql = {
    ...sql,
    read(statements) {
      reads.push(...statements);
      return sql.read(statements);
    },
  };
  return { recording, reads };
}
const readsWarnings = (statement: Statement) => statement.sql.includes("extra_checks");
const readsScope = (statement: Statement) => statement.sql.includes("WITH scope");
const NO_TIMER = { schedule() {}, cancel() {} };

/** A JSON file of `count` strings, each with its own text. */
function fileOf(count: number, word: string) {
  const entries = Array.from({ length: count }, (_, index) => [`key${index}`, `${word} ${index}`]);
  return JSON.stringify(Object.fromEntries(entries));
}

test("a translation save lists each changed file once, however many strings changed", async () => {
  const opened = openAsyncSqlite(":memory:");
  const { recording, reads } = recordingReads(opened.sql);
  try {
    const service = await twoFileProject(recording);
    reads.length = 0;
    await service.importTranslations(SYSTEM, {
      language: "de",
      as: "blue",
      overwrite: true,
      files: [{ path: "menu.json", content: '{"open":"Auf","start":"Los","quit":"Ende"}' }],
    });
    expect(reads.filter(readsScope).map((statement) => statement.params?.[0])).toStrictEqual([
      "[1]",
    ]);
  } finally {
    opened.close();
  }
});

test("a language with many changed strings is read whole, in one answer", async () => {
  const opened = openAsyncSqlite(":memory:");
  const { recording, reads } = recordingReads(opened.sql);
  try {
    const service = createAsyncService({ sql: recording, scheduler: NO_TIMER, secretKey: "test" });
    await service.start();
    await service.upload(SYSTEM, {
      files: [{ path: "big.json", repoPath: "big.json", content: fileOf(1001, "Text") }],
      languages: ["de"],
    });
    reads.length = 0;
    await service.importTranslations(SYSTEM, {
      language: "de",
      as: "blue",
      files: [{ path: "big.json", content: fileOf(1001, "Wort") }],
    });
    const warnings = reads.filter(readsWarnings);
    expect([warnings.length, warnings.filter(readsScope).length]).toStrictEqual([1, 0]);
    expect(warnings[0].params).toStrictEqual(["de"]);
  } finally {
    opened.close();
  }
});

test("a check that fails after a commit doesn't fail the write, and the next write repeats it", async () => {
  const opened = openAsyncSqlite(":memory:");
  let offline = false;
  const failing: Sql = {
    ...opened.sql,
    async read(statements) {
      if (offline && statements.some(readsScope)) throw new Error("offline");
      return opened.sql.read(statements);
    },
  };
  try {
    const service = await twoFileProject(failing);
    offline = true;
    const imported = await service.importTranslations(SYSTEM, {
      language: "de",
      as: "blue",
      overwrite: true,
      files: [{ path: "menu.json", content: '{"quit":"beginnen"}' }],
    });
    expect(imported.imported).toBe(1);
    const [behind] = await opened.sql.read([EXTRA_CHECKS]);
    expect(warned(behind)).toStrictEqual(["1 de", "4 de", "4 fr", "5 fr"]);

    offline = false;
    await service.importTranslations(SYSTEM, {
      language: "fr",
      as: "blue",
      files: [{ path: "menu.json", content: '{"open":"Ouvrir"}' }],
    });
    const caughtUp = await storedAndFull(opened.sql);
    expect(caughtUp.stored).toStrictEqual(caughtUp.full);
    expect(warned(caughtUp.full)).toStrictEqual(["1 de", "2 de", "3 de", "4 de", "4 fr", "5 fr"]);
  } finally {
    opened.close();
  }
});

test("a write of a file's context checks no translation again", async () => {
  const opened = openAsyncSqlite(":memory:");
  const { recording, reads } = recordingReads(opened.sql);
  try {
    await twoFileProject(opened.sql);
    const [[{ revision }]] = await opened.sql.read([
      { sql: "SELECT CAST(value AS INTEGER) AS revision FROM meta WHERE key = 'revision'" },
    ]);
    await withContextualChecks(recording).commit(Number(revision), [
      { sql: "UPDATE files SET generated_context = ? WHERE id = ?", params: ["The main menu.", 1] },
    ]);
    expect(reads.filter(readsWarnings)).toStrictEqual([]);
  } finally {
    opened.close();
  }
});

test("a server starts although its warnings can't be checked", async () => {
  const opened = openAsyncSqlite(":memory:");
  const failing: Sql = {
    ...opened.sql,
    async read(statements) {
      const checksWarnings = statements.some(
        (statement) => readsWarnings(statement) || statement.params?.[0] === "checks_full_pass",
      );
      if (checksWarnings) throw new Error("offline");
      return opened.sql.read(statements);
    },
  };
  try {
    const service = createAsyncService({ sql: failing, scheduler: NO_TIMER, secretKey: "test" });
    expect((await service.start()).created).toBe(true);
  } finally {
    opened.close();
  }
});

test("a restart checks nothing again while the stored warnings are up to date", async () => {
  const opened = openAsyncSqlite(":memory:");
  const { recording, reads } = recordingReads(opened.sql);
  try {
    await twoFileProject(opened.sql);
    await createAsyncService({ sql: recording, scheduler: NO_TIMER, secretKey: "test" }).start();
    expect(reads.filter(readsWarnings)).toStrictEqual([]);
  } finally {
    opened.close();
  }
});

test("a database new to this version's rules is checked again at start, a language at a time", async () => {
  const opened = openAsyncSqlite(":memory:");
  const { recording, reads } = recordingReads(opened.sql);
  try {
    await twoFileProject(opened.sql);
    await opened.sql.migrate([
      { sql: "DELETE FROM meta WHERE key = 'checks_full_pass'" },
      { sql: "UPDATE translations SET extra_checks = '[]'" },
    ]);
    await createAsyncService({ sql: recording, scheduler: NO_TIMER, secretKey: "test" }).start();
    expect(reads.filter(readsWarnings).map((statement) => statement.params)).toStrictEqual([
      ["de"],
      ["fr"],
    ]);
    const [stored] = await opened.sql.read([EXTRA_CHECKS]);
    expect(warned(stored)).toStrictEqual(["1 de", "4 de", "4 fr", "5 fr"]);
  } finally {
    opened.close();
  }
});

test("an upload whose check fails at its first read is checked again at the next start", async () => {
  const opened = openAsyncSqlite(":memory:");
  let offline = false;
  const failing: Sql = {
    ...opened.sql,
    async read(statements) {
      const startsFullPass = statements.some((statement) =>
        statement.sql.includes("DISTINCT language"),
      );
      if (offline && startsFullPass) throw new Error("offline");
      return opened.sql.read(statements);
    },
  };
  try {
    const service = await twoFileProject(failing);
    offline = true;
    // Without dialog › close, the French dialog › open has no duplicate left.
    await service.upload(SYSTEM, {
      files: [MENU, { path: "dialog.json", repoPath: "dialog.json", content: '{"open":"Open"}' }],
    });
    const [behind] = await opened.sql.read([EXTRA_CHECKS]);
    expect(warned(behind)).toContain("4 fr");

    await createAsyncService({ sql: opened.sql, scheduler: NO_TIMER, secretKey: "test" }).start();
    const [repaired] = await opened.sql.read([EXTRA_CHECKS]);
    expect(warned(repaired)).not.toContain("4 fr");
  } finally {
    opened.close();
  }
});

test("a full pass that a source write overtakes is not recorded", async () => {
  const opened = openAsyncSqlite(":memory:");
  const FULL_PASS = { sql: "SELECT value FROM meta WHERE key = 'checks_full_pass'" };
  let overtake = true;
  const overtaken: Sql = {
    ...opened.sql,
    async read(statements) {
      const rows = await opened.sql.read(statements);
      if (overtake && statements.some(readsWarnings)) {
        overtake = false;
        await opened.sql.migrate([
          {
            sql: "UPDATE meta SET value = 'owed since revision 99' WHERE key = 'checks_full_pass'",
          },
        ]);
      }
      return rows;
    },
  };
  try {
    await twoFileProject(opened.sql);
    expect(await opened.sql.read([FULL_PASS])).toStrictEqual([[{ value: "1" }]]);
    await refreshContextualChecks(overtaken);
    expect(await opened.sql.read([FULL_PASS])).toStrictEqual([
      [{ value: "owed since revision 99" }],
    ]);
  } finally {
    opened.close();
  }
});

test("warnings that another write overtakes are read and stored again", async () => {
  const opened = openAsyncSqlite(":memory:");
  let overtake = true;
  const contended: Sql = {
    ...opened.sql,
    async commit(revision, statements) {
      const storesWarnings = statements.some((statement) =>
        statement.sql.includes("SET extra_checks"),
      );
      if (overtake && storesWarnings) {
        overtake = false;
        throw new RevisionConflict();
      }
      return opened.sql.commit(revision, statements);
    },
  };
  try {
    await twoFileProject(opened.sql);
    await opened.sql.migrate([{ sql: "UPDATE translations SET extra_checks = '[]'" }]);
    await refreshContextualChecks(contended);
    const [stored] = await opened.sql.read([EXTRA_CHECKS]);
    expect(warned(stored)).toStrictEqual(["1 de", "4 de", "4 fr", "5 fr"]);
  } finally {
    opened.close();
  }
});

test("a renamed key's translations are checked again", async () => {
  const opened = openAsyncSqlite(":memory:");
  try {
    const service = await twoFileProject(opened.sql);
    await service.upload(SYSTEM, {
      files: [
        MENU,
        { path: "dialog.json", repoPath: "dialog.json", content: '{"open":"Open","shut":"Close"}' },
      ],
    });
    await service.renameKey(SYSTEM, { file: "dialog.json", from: "close", to: "shut" });
    const renamed = await storedAndFull(opened.sql);
    expect(renamed.stored).toStrictEqual(renamed.full);
    // The French "ouvrir" of dialog › close now belongs to dialog › shut, the sixth string.
    expect(warned(renamed.full)).toStrictEqual(["1 de", "4 de", "4 fr", "6 fr"]);
  } finally {
    opened.close();
  }
});

test("contextual-check migration keeps existing translations, history, roles and settings", async () => {
  const opened = openNodeSqlite(":memory:");
  try {
    await migrate(opened.sql, { migrations: [MIGRATION_1] });
    opened.sql.script(`
      INSERT INTO files (id, path, repo_path, format, created_at, updated_at) VALUES (1, 'a.json', 'a.json', '{}', 1, 1);
      INSERT INTO strings (id, file_id, key, key_path, display_key, kind, source, source_hash, search_text, position, created_at, updated_at) VALUES (1, 1, 'a', '["a"]', 'a', 'text', '"Source"', 'source', 'source', 1, 1, 1);
      INSERT INTO translations (string_id, language, value, colour, source_hash, author_type, revision, search_text, created_at, updated_at) VALUES (1, 'de', '"Kept"', 'blue', 'source', 'user', 3, 'kept', 1, 1);
      INSERT INTO users (id, display_name, role, created_at) VALUES (1, 'Owner', 'administrator', 1);
      INSERT INTO settings (id, data) VALUES (1, '{"name":"Kept project"}');
      INSERT INTO history (string_id, event, after_value, actor_type, created_at) VALUES (1, 'translation_saved', '"Kept"', 'user', 1);
    `);
    await migrate(opened.sql);
    expect(opened.sql.query("SELECT value, colour, extra_checks FROM translations")).toStrictEqual([
      { value: '"Kept"', colour: "blue", extra_checks: "[]" },
    ]);
    expect(opened.sql.query("SELECT after_value FROM history")).toStrictEqual([
      { after_value: '"Kept"' },
    ]);
    expect(opened.sql.query("SELECT role FROM users")).toStrictEqual([{ role: "administrator" }]);
    expect(opened.sql.query("SELECT data FROM settings")).toStrictEqual([
      { data: '{"name":"Kept project"}' },
    ]);
    expect(opened.sql.query("SELECT value FROM meta WHERE key = 'schema_version'")).toStrictEqual([
      { value: String(DATABASE_VERSION) },
    ]);
  } finally {
    opened.close();
  }
});
