// SPDX-License-Identifier: MIT
import type { Sql, Statement } from "./ports.ts";
import type { QaRow } from "./translations.ts";
import { RevisionConflict } from "./write.ts";

/** String ids per page: a large project's translations are more than one database answer holds. */
export const QA_PAGE_STRINGS = 500;

/**
 * Every translation of the project with what its quality checks need, for a change that can
 * alter any of their results. The rows come in pages of string ids, each checked against
 * `revision`, the caller's own read: a page that finds the project changed throws
 * `RevisionConflict`, so the write starts again instead of deciding on two moments at once.
 */
export async function readEveryQaRow(
  sql: Sql,
  revision: number,
  pageStrings = QA_PAGE_STRINGS,
): Promise<QaRow[]> {
  const [strings] = await sql.read([
    { sql: "SELECT id FROM strings WHERE kind IN ('text', 'plural', 'ordinal') ORDER BY id" },
  ]);
  const ids = strings.map((row) => Number(row.id));
  const rows: QaRow[] = [];
  for (let offset = 0; offset < ids.length; offset += pageStrings) {
    const [moment, page] = await sql.read([
      {
        sql: "SELECT COALESCE((SELECT CAST(value AS INTEGER) FROM meta WHERE key = 'revision'), 0) AS revision",
      },
      qaRowsOf(ids.slice(offset, offset + pageStrings)),
    ]);
    const isSameMoment = Number(moment[0].revision) === revision;
    if (!isSameMoment) throw new RevisionConflict();
    for (const row of page) rows.push(row as QaRow);
  }
  return rows;
}

function qaRowsOf(stringIds: number[]): Statement {
  return {
    sql: `SELECT t.string_id, t.language, t.value, t.qa_errors, t.qa_warnings, s.kind, s.source, s.max_length, s.arguments
      FROM translations t JOIN strings s ON s.id = t.string_id
      WHERE t.string_id IN (SELECT value FROM json_each(?)) ORDER BY t.string_id, t.language`,
    params: [JSON.stringify(stringIds)],
  };
}
