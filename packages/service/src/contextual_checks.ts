// SPDX-License-Identifier: MIT
/** File-wide warnings refresh after source or translation writes without changing human text. */
import {
  checkDuplicateTranslations,
  checkTranslationConsistency,
  type CheckResult,
  type EntryKind,
  type TextValue,
} from "@quaso/core";
import { chunks, fromJson } from "./db.ts";
import {
  silentLogger,
  type Logger,
  type Sql,
  type SqlRow,
  type Statement,
  type SyncSql,
} from "./ports.ts";
import { RevisionConflict } from "./write.ts";

const COLUMNS = `t.string_id, t.language, t.value, t.revision, t.extra_checks,
  s.file_id, f.path, s.display_key, s.kind, s.source, s.source_hash, s.description`;
const TRANSLATABLE = `s.active = 1 AND f.active = 1 AND s.kind IN ('text', 'plural', 'ordinal')`;

const SNAPSHOT = `SELECT ${COLUMNS} FROM translations t
  JOIN strings s ON s.id = t.string_id JOIN files f ON f.id = s.file_id
  WHERE ${TRANSLATABLE}`;

/** Both checks compare translations of one language, so no answer needs more than a language. */
const LANGUAGE_SNAPSHOT = `${SNAPSHOT} AND t.language = ?`;
const LANGUAGES: Statement = {
  sql: "SELECT DISTINCT language FROM translations ORDER BY language",
};

/**
 * The translations of one language whose checks a change can affect: every one in a changed
 * string's file (duplicates compare within those), and every one with the same English
 * (consistency compares those). `by_file` and `by_source` say which group is whole.
 * CROSS JOIN fixes the loop order: without statistics the planner scans every string instead.
 */
const CHANGED_SCOPE = `WITH scope (string_id, by_file, by_source) AS (
    SELECT s.id, 1, 0 FROM json_each(?) j CROSS JOIN strings s ON s.file_id = j.value
    UNION ALL
    SELECT s.id, 0, 1 FROM json_each(?) j CROSS JOIN strings s ON s.source_hash = j.value
  )
  SELECT ${COLUMNS}, MAX(scope.by_file) AS by_file, MAX(scope.by_source) AS by_source
  FROM scope CROSS JOIN translations t ON t.string_id = scope.string_id AND t.language = ?
  JOIN strings s ON s.id = t.string_id JOIN files f ON f.id = s.file_id
  WHERE ${TRANSLATABLE}
  GROUP BY t.string_id`;

/** The changed strings of a language beyond which the whole language is read instead. */
const MAX_SCOPED_CHANGES = 1_000;
/** The changes waiting for a check beyond which every language is checked instead. */
const MAX_PENDING_CHANGES = 10_000;
const PENDING_CHANGES = `SELECT DISTINCT h.language, s.file_id, s.source_hash FROM history h
  JOIN strings s ON s.id = h.string_id WHERE h.id > ? AND h.language IS NOT NULL LIMIT ?`;

const REVISION: Statement = {
  sql: "SELECT CAST(value AS INTEGER) AS revision FROM meta WHERE key = 'revision'",
};
/** The `meta` key of the newest history row whose change the stored checks reflect. */
export const CHECKS_CHECKPOINT = "checks_history";
const LATEST_HISTORY: Statement = { sql: "SELECT COALESCE(MAX(id), 0) AS id FROM history" };

/**
 * Raise this number when a file-wide check changes what it reports: every translation is then
 * checked again at the next start.
 */
export const CHECKS_RULES = 1;
/**
 * The `meta` key of the last full pass: the rules number it ran with. A write that needs a full
 * pass stores a mark of its own there, in its own commit. A pass that fails, or that a later
 * such write overtakes, leaves the mark, and the next start repeats the pass.
 */
export const FULL_PASS_META = "checks_full_pass";
const FULL_PASS: Statement = {
  sql: "SELECT value FROM meta WHERE key = ?",
  params: [FULL_PASS_META],
};

const SOURCE_WRITE = /(?:INSERT(?: OR \w+)? INTO|UPDATE|DELETE FROM)\s+(?:strings|files)\b/i;
/** A file's context is for translators and the LLM: no check reads it. */
const FILE_CONTEXT_WRITE = /UPDATE\s+files\s+SET\s+(?:generated_context|context)\b/i;
/** A rename moves translations to another string, and its history names no language. */
const TRANSLATION_MOVE = /UPDATE\s+translations\s+SET\s+string_id\b/i;
const TRANSLATION_WRITE = /(?:INSERT(?: OR \w+)? INTO|UPDATE|DELETE FROM)\s+translations\b/i;

/** As many warning updates as one commit carries. */
const UPDATES_PER_COMMIT = 500;

/**
 * Rows of a full snapshot recheck both file-wide checks; rows of a changed scope recheck only
 * those whose group the scope holds whole, and keep the other as stored.
 */
function updates(unordered: SqlRow[]): Statement[] {
  // A warning names the first peer in string order, whatever order the database answers in.
  const rows = [...unordered].sort((a, b) => Number(a.string_id) - Number(b.string_id));
  const entries = rows.map((row) => ({
    id: Number(row.string_id),
    fileId: Number(row.file_id),
    file: String(row.path),
    language: String(row.language),
    key: String(row.display_key),
    kind: row.kind as EntryKind,
    source: fromJson<TextValue>(row.source),
    translation: fromJson<TextValue>(row.value),
  }));
  const duplicates = checkDuplicateTranslations(entries);
  const consistency = checkTranslationConsistency(entries);
  const statements: Statement[] = [];
  for (const row of rows) {
    const key = JSON.stringify([Number(row.string_id), row.language]);
    const stored = fromJson<CheckResult[]>(row.extra_checks);
    const recheckDuplicates = row.by_file === undefined || Number(row.by_file) === 1;
    const recheckConsistency = row.by_source === undefined || Number(row.by_source) === 1;
    const other = stored.filter((check) => {
      const fileCheck = check.check === "duplicate_translation" || check.check === "consistency";
      const staleMeaning =
        check.check === "meaning" &&
        (check.sourceHash !== row.source_hash ||
          (check.sourceDescription ?? "") !== row.description);
      return !fileCheck && !staleMeaning;
    });
    const storedDuplicates = stored.filter((check) => check.check === "duplicate_translation");
    const storedConsistency = stored.filter((check) => check.check === "consistency");
    const checks = JSON.stringify([
      ...other,
      ...(recheckDuplicates ? (duplicates.get(key) ?? []) : storedDuplicates),
      ...(recheckConsistency ? (consistency.get(key) ?? []) : storedConsistency),
    ]);
    if (checks === row.extra_checks) continue;
    statements.push({
      sql: `UPDATE translations SET extra_checks = ? WHERE string_id = ? AND language = ? AND revision = ?
        AND EXISTS (SELECT 1 FROM strings WHERE id = ? AND source_hash = ?)`,
      params: [checks, row.string_id, row.language, row.revision, row.string_id, row.source_hash],
    });
  }
  return statements;
}

/**
 * Reads one page and stores the warnings that differ. Changed warnings raise the revision, so a
 * value cached under the revision is never stale. A commit from elsewhere between the read and
 * the write makes the page stale: it is read again.
 */
async function checkPage(sql: Sql, page: Statement): Promise<void> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const [revision, rows] = await sql.read([REVISION, page]);
    let current = Number(revision[0]?.revision ?? 0);
    try {
      for (const statements of chunks(updates(rows), UPDATES_PER_COMMIT))
        current = await sql.commit(current, statements);
      return;
    } catch (error) {
      if (!(error instanceof RevisionConflict)) throw error;
    }
  }
  throw new Error("The project kept changing while its warnings were checked.");
}

function storedMeta(key: string, value: string): Statement {
  return {
    sql: "INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
    params: [key, value],
  };
}

export function refreshContextualChecksSync(sql: SyncSql): void {
  for (const statement of updates(sql.query(SNAPSHOT)))
    sql.run(statement.sql, ...(statement.params ?? []));
}

/**
 * Checks every translation again, one language at a time: after a write that can change any
 * group, after a restore, and at a start that finds no full pass by this version's rules.
 * The pass is recorded only while the mark it began with is still there: a write that came
 * during the pass needs one of its own.
 */
export async function refreshContextualChecks(sql: Sql): Promise<void> {
  const [latest, languages, mark] = await sql.read([LATEST_HISTORY, LANGUAGES, FULL_PASS]);
  for (const row of languages)
    await checkPage(sql, { sql: LANGUAGE_SNAPSHOT, params: [row.language] });
  const recorded: Statement = {
    sql: `INSERT INTO meta (key, value) SELECT ?, ?
      WHERE COALESCE((SELECT value FROM meta WHERE key = ?), '') = ?
      ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
    params: [FULL_PASS_META, String(CHECKS_RULES), FULL_PASS_META, mark[0]?.value ?? ""],
  };
  await sql.migrate([storedMeta(CHECKS_CHECKPOINT, String(latest[0].id)), recorded]);
}

/** One page per changed language: its changed files and English, or all of it if much changed. */
function changedPages(changes: SqlRow[]): Statement[] {
  const scopes = new Map<string, { files: Set<number>; sources: Set<string> }>();
  for (const change of changes) {
    const language = String(change.language);
    const scope = scopes.get(language) ?? { files: new Set(), sources: new Set() };
    scope.files.add(Number(change.file_id));
    scope.sources.add(String(change.source_hash));
    scopes.set(language, scope);
  }
  return [...scopes].map(([language, scope]) => {
    if (scope.sources.size > MAX_SCOPED_CHANGES)
      return { sql: LANGUAGE_SNAPSHOT, params: [language] };
    const files = JSON.stringify([...scope.files]);
    const sources = JSON.stringify([...scope.sources]);
    return { sql: CHANGED_SCOPE, params: [files, sources, language] };
  });
}

/**
 * Checks again only the translations that changes since the checkpoint can affect: a saved
 * translation reads its file and the peers of its English, not the whole project. Every
 * translation change but a rename writes history with its language in the same commit, which
 * is what makes that list whole. The checkpoint moves after the last page, so a run that fails
 * is repeated by the next one.
 */
export async function refreshChangedChecks(sql: Sql): Promise<void> {
  const [stored] = await sql.read([
    {
      sql: "SELECT CAST(value AS INTEGER) AS id FROM meta WHERE key = ?",
      params: [CHECKS_CHECKPOINT],
    },
  ]);
  if (stored.length === 0) return refreshContextualChecks(sql);
  const since = Number(stored[0].id);
  const [latest, changes] = await sql.read([
    LATEST_HISTORY,
    { sql: PENDING_CHANGES, params: [since, MAX_PENDING_CHANGES + 1] },
  ]);
  const history = Number(latest[0].id);
  if (history === since) return;
  if (changes.length > MAX_PENDING_CHANGES) return refreshContextualChecks(sql);
  for (const page of changedPages(changes)) await checkPage(sql, page);
  await sql.migrate([storedMeta(CHECKS_CHECKPOINT, String(history))]);
}

/** At start: a full pass if none is recorded by this version's rules, else what is behind. */
export async function refreshChecksAtStart(sql: Sql): Promise<void> {
  const [mark] = await sql.read([FULL_PASS]);
  const whole = mark[0]?.value === String(CHECKS_RULES);
  if (whole) await refreshChangedChecks(sql);
  else await refreshContextualChecks(sql);
}

/** Whether a write can change any group of any language, so that only a full pass is right. */
function needsFullPass(statement: Statement): boolean {
  const writesSource = SOURCE_WRITE.test(statement.sql) && !FILE_CONTEXT_WRITE.test(statement.sql);
  return writesSource || TRANSLATION_MOVE.test(statement.sql);
}

/**
 * Source writes and renames check every translation again; other translation writes only what
 * they can affect. The write is committed by then, so a check that fails is logged and never
 * fails the write.
 */
export function withContextualChecks(sql: Sql, logger: Logger = silentLogger): Sql {
  return {
    ...sql,
    async commit(revision, statements) {
      const fullPass = statements.some(needsFullPass);
      const changes = statements.some((statement) => TRANSLATION_WRITE.test(statement.sql));
      // The mark is the revision this commit makes, so no other commit writes the same one.
      const owed = storedMeta(FULL_PASS_META, `owed since revision ${revision + 1}`);
      const next = await sql.commit(revision, fullPass ? [...statements, owed] : statements);
      try {
        if (fullPass) await refreshContextualChecks(sql);
        else if (changes) await refreshChangedChecks(sql);
      } catch (error) {
        logger.error("Couldn't refresh the file-wide warnings after a write", { error });
      }
      return next;
    },
  };
}
