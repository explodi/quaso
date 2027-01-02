// SPDX-License-Identifier: MIT
import type { Migration } from "../migrations.ts";
import type { Statement } from "../ports.ts";

// The public project page counts human reviews without scanning every import and LLM draft.
export const PROOFREADER_STATEMENTS: Statement[] = [
  {
    sql: `CREATE INDEX history_proofreaders ON history (actor_id, string_id, language)
      WHERE actor_type = 'user' AND event IN ('translation_approved', 'translation_saved')
        AND before_colour IS NOT NULL AND after_colour = 'blue'`,
  },
  {
    sql: `CREATE INDEX suggestions_proofreaders ON suggestions (status, author_id, string_id, language)
      WHERE author_type = 'user' AND status = 'approved' AND kind IN ('approval', 'correction')`,
  },
];

export const MIGRATION_10: Migration = {
  version: 10,
  name: "Proofreader indexes",
  sql: PROOFREADER_STATEMENTS.map((statement) => statement.sql).join(";\n") + ";",
};
