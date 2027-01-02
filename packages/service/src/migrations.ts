// SPDX-License-Identifier: MIT
import { MIGRATION_1, INITIAL_STATEMENTS } from "./migrations/001_initial.ts";
import { MIGRATION_2, CONTEXTUAL_CHECK_STATEMENTS } from "./migrations/002_contextual_checks.ts";
import { MIGRATION_3, MEMORY_STATEMENTS } from "./migrations/003_translation_memory.ts";
import { MIGRATION_4, SOURCE_WARNING_STATEMENTS } from "./migrations/004_source_warnings.ts";
import { MIGRATION_5, QUALITY_JOB_STATEMENTS } from "./migrations/005_quality_jobs.ts";
import { MIGRATION_6, FOLDER_CONTEXT_STATEMENTS } from "./migrations/006_folder_context.ts";
import { MIGRATION_7, DECLARED_ARGUMENT_STATEMENTS } from "./migrations/007_declared_arguments.ts";
import {
  MIGRATION_8,
  PROOFREAD_TRANSLATION_STATEMENTS,
} from "./migrations/008_proofread_translations.ts";
import { MIGRATION_9, CONTEXT_FILE_STATEMENTS } from "./migrations/009_context_files.ts";
import { MIGRATION_10, PROOFREADER_STATEMENTS } from "./migrations/010_proofreaders.ts";
import type { Statement } from "./ports.ts";

/** A schema change is a new migration at the end: databases have already run the others. */
export interface Migration {
  version: number;
  name: string;
  sql: string;
}

/** Every migration, in version order: one file each in `migrations/`. */
export const MIGRATIONS: readonly Migration[] = [
  MIGRATION_1,
  MIGRATION_2,
  MIGRATION_3,
  MIGRATION_4,
  MIGRATION_5,
  MIGRATION_6,
  MIGRATION_7,
  MIGRATION_8,
  MIGRATION_9,
  MIGRATION_10,
];

/** The database schema version after every migration. */
export const DATABASE_VERSION: number = MIGRATIONS[MIGRATIONS.length - 1].version;

export interface BatchMigration {
  version: number;
  name: string;
  statements: Statement[];
}

export const BATCH_MIGRATIONS: readonly BatchMigration[] = [
  {
    version: MIGRATION_1.version,
    name: MIGRATION_1.name,
    statements: INITIAL_STATEMENTS,
  },
  { version: MIGRATION_2.version, name: MIGRATION_2.name, statements: CONTEXTUAL_CHECK_STATEMENTS },
  { version: MIGRATION_3.version, name: MIGRATION_3.name, statements: MEMORY_STATEMENTS },
  { version: MIGRATION_4.version, name: MIGRATION_4.name, statements: SOURCE_WARNING_STATEMENTS },
  { version: MIGRATION_5.version, name: MIGRATION_5.name, statements: QUALITY_JOB_STATEMENTS },
  { version: MIGRATION_6.version, name: MIGRATION_6.name, statements: FOLDER_CONTEXT_STATEMENTS },
  {
    version: MIGRATION_7.version,
    name: MIGRATION_7.name,
    statements: DECLARED_ARGUMENT_STATEMENTS,
  },
  {
    version: MIGRATION_8.version,
    name: MIGRATION_8.name,
    statements: PROOFREAD_TRANSLATION_STATEMENTS,
  },
  { version: MIGRATION_9.version, name: MIGRATION_9.name, statements: CONTEXT_FILE_STATEMENTS },
  { version: MIGRATION_10.version, name: MIGRATION_10.name, statements: PROOFREADER_STATEMENTS },
];
