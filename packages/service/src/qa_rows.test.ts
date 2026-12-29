// SPDX-License-Identifier: MIT
import { expect, test } from "vitest";
import { openAsyncSqlite } from "./adapters/node_async_sqlite.ts";
import { MIGRATIONS } from "./migrations.ts";
import { readEveryQaRow } from "./qa_rows.ts";
import { RevisionConflict } from "./write.ts";

function database() {
  const opened = openAsyncSqlite(":memory:");
  opened.db.exec(MIGRATIONS.map((migration) => migration.sql).join("\n"));
  opened.db.exec(`
    INSERT INTO meta VALUES ('revision', '7');
    INSERT INTO languages VALUES ('de', '', NULL, 100), ('fr', '', NULL, 100);
    INSERT INTO files (id, path, repo_path, format, active, created_at, updated_at)
      VALUES (1, 'menu.json', 'menu.json', '{}', 1, 100, 100);
    INSERT INTO strings (id, file_id, key, key_path, display_key, kind, source,
      source_hash, search_text, position, created_at, updated_at)
      VALUES (1, 1, '["play"]', '["play"]', 'play', 'text', '"Play"', 'hash', 'play', 0, 100, 100),
             (2, 1, '["quit"]', '["quit"]', 'quit', 'text', '"Quit"', 'hash2', 'quit', 1, 100, 100);
    INSERT INTO translations (string_id, language, value, colour, source_hash,
      author_type, revision, search_text, created_at, updated_at)
      VALUES (1, 'de', '"Spielen"', 'green', 'hash', 'llm', 6, 'spielen', 100, 100),
             (1, 'fr', '"Jouer"', 'green', 'hash', 'llm', 6, 'jouer', 100, 100),
             (2, 'de', '"Beenden"', 'blue', 'hash2', 'user', 6, 'beenden', 100, 100);
  `);
  return { ...opened, [Symbol.dispose]: opened.close };
}

test("every translation is read, one page per string when a page holds one", async () => {
  using opened = database();
  let reads = 0;
  const sql = {
    ...opened.sql,
    read: (statements: Parameters<typeof opened.sql.read>[0]) => {
      reads++;
      return opened.sql.read(statements);
    },
  };
  const rows = await readEveryQaRow(sql, 7, 1);
  expect(reads).toBe(3);
  expect(rows.map((row) => [row.string_id, row.language, row.value, row.source])).toStrictEqual([
    [1, "de", '"Spielen"', '"Play"'],
    [1, "fr", '"Jouer"', '"Play"'],
    [2, "de", '"Beenden"', '"Quit"'],
  ]);
});

test("a page read after the project changed is refused", async () => {
  using opened = database();
  opened.db.exec("UPDATE meta SET value = '8' WHERE key = 'revision'");
  await expect(readEveryQaRow(opened.sql, 7)).rejects.toThrow(RevisionConflict);
});
