# Architecture

This page explains how Quaso is built, for people who want to change it. A Quaso server holds one game: one
application, one database and one HTTP API. For several games, run one server for each.

```text
 CLI (Node.js)                 Browsers
       │  API key                  │  session cookie
       ▼                           ▼
┌──────────────────────────────────────────────┐
│ server: website files and HTTP API           │
└──────────────────────┬───────────────────────┘
                       │ direct call
                       ▼
┌──────────────────────────────────────────────┐
│ service: the logic and the data, in SQLite   │
│   on one computer: a SQLite file and folders │
│   on Cloudflare: D1 and R2                   │
└──────────────────────┬───────────────────────┘
                       ▼
             Gemini or Anthropic API
```

Without a server, the CLI contains the service too. `quaso translate` runs the same code on a database in
memory, and writes the result to your files.

## Packages

- **Core** (`packages/core`) reads and writes files, and holds the plural rules and quality checks. The
  service, the website and the CLI all use it, so they follow the same rules.
- **Service** (`packages/service`) holds the logic and the data: files, strings, translations, history, jobs,
  people and API keys. It checks permissions next to the data.
- **Server** (`packages/server`) serves the website and the API. It signs people in, checks requests and calls
  the service. It uses only what Node.js includes, such as `node:http` and `node:sqlite`.
- **Website** (`packages/web`) is a React application. It talks only to the HTTP API, so a script can do
  everything that it does.
- **Design system** (`packages/design-system`) holds the shared React components. See
  [Design system](design-system.md).
- **CLI** (`packages/cli`) reads and writes the files of a repository. It never runs Git.
- **Cloudflare** (`packages/cloudflare`) runs the server on Cloudflare. See [Cloudflare](cloudflare.md).

## Storage

The same service code runs in two places:

| Where                 | Server                                 | Database                          | Files and backups |
| --------------------- | -------------------------------------- | --------------------------------- | ----------------- |
| Your computer or a VM | Docker, or `npm run dev`               | `quaso.sqlite` in the data folder | The data folder   |
| Cloudflare            | A Cloudflare container behind a Worker | D1                                | R2                |

On Cloudflare, the Worker serves the website, community reads and published files. It keeps public API
answers for a short time and sends edits, administrative requests and background work to the container.

### Ports

The service reaches its surroundings through three interfaces, called **ports**:

- `Sql` reads the database in one consistent state, and saves a group of changes in one step.
- `Store` keeps published files and backups.
- `Scheduler` wakes the service up later, for jobs and backups.

The ports are in `packages/service/src/ports.ts`. Because of them, `core` and the main code of `service` need
nothing from Node.js.

### One writer at a time

Every change follows the same steps (`packages/service/src/write.ts`):

1. Read the database at one revision, which is a number that grows with each change.
2. Decide what to write.
3. Save everything in one step, only if the revision is still the same.

Changes that use the same `Sql` wait for each other. A change must therefore not start a second one
through the same `Sql`, because it would wait for itself. If another process saved something in between, the
service starts again. After four tries, it answers that the project is busy.

Reads do not wait. While the service waits for an LLM, it answers other requests.

### The cache

Some reads cover the whole project, such as its progress. The service keeps their results in memory
(`packages/service/src/cache.ts`). The name of each entry contains the revision, so after the next change
nobody asks for the entry again.

This works only if everything in an entry depends on the revision or on its name. A change that is not saved
through the normal path must raise the revision itself. An entry lives for five minutes at most, and the cache
uses up to 32 MB.

### Checks that compare strings

Two quality checks compare translations with each other: the same translation for two different source texts,
and different translations for one source text. The service stores their results
(`packages/service/src/contextual_checks.ts`).

After an upload, it checks everything again. After an edit, it checks only the strings that the edit can
affect. It finds them in the history, from the last row that it has already checked.

## Data

- A **string** is one key in a source file. The file and the key identify it, never its text. A Markdown
  document is one string with an empty key. Plural forms such as `coins_one` and `coins_other` are one string.
- A **translation** is the current text of a string in one language. It is green (translated) or blue
  (proofread).
- A translation is **outdated** if it was made for an older source text. It stores the hash of the text that
  it was made for.
- A **suggestion** waits for a review. Downloads never contain it.
- The **history** records every change to a translation, in the same step as the change.

**An upload deletes nothing.** Removed keys and files are hidden, and come back with their translations. When a
job replaces an outdated blue translation, the service keeps the old one. It returns if the old source
text returns.

All changes to a translation go through one function in the service. It applies the rules, such as: a job never
replaces a blue translation of the current source text.

## Files

The JSON reader in `core` keeps the order of keys, and remembers spaces and line endings. It refuses a key
that appears twice, and gives the line and the column. A download has the same structure as the source file.
The same data always gives the same bytes, so Git shows only real changes.

A Markdown file stays one text. `documents.ts` reads only what the checks need: the kind of each paragraph,
code, links and headings. When an LLM updates a document, Quaso keeps the translation of paragraphs whose
source text did not change.

## Accounts and permissions

The server finds out who sends a request. The service decides what they can do, at the time of each request.
The website hides actions with `can()`, but this never replaces the check in the service.

- **Passwords** are stored as PBKDF2-SHA-256 hashes, each with its own random salt.
- **Sessions and API keys** are stored as hashes.
- **Cookies** hold a signed token that is valid for one hour. The server trusts it without a look at the
  database only for public reads.
- **An API key** can do only what both its scope and the role of its owner allow. A key without an owner,
  from the server command, follows its scope alone.
- **An edit** by a manager becomes blue. An edit by a contributor becomes a suggestion.
- **Two edits at the same time** never replace each other. The second person gets a conflict and sees the
  other text.

A password reset ends old sessions. If the email address was not verified before, the reset also removes the
linked sign-in accounts. This stops a person who registered the address of another person.

## Jobs

A translation job stores its progress in the database, so it continues after a restart. For each group of
strings, the service does three things:

1. It asks the LLM, and holds no lock on the database while it waits.
2. It runs the quality checks on every answer.
3. It checks that the source text and the translation are still the same, then saves.

LLM suggestions in the editor use the same rules and count as usage, but they save nothing. Quality jobs
compare meanings, and suggest glossary terms and instructions. They store what they find and change no
translation.

LLM keys are in the database of the server. The API never returns a full key.

## Backups

A backup of a local server is a copy of its SQLite file. A backup on Cloudflare is a JSON file in R2. Quaso
restores both formats, but only on an empty server.

A restored server keeps its own secrets for signing, ends all sessions, and needs its LLM and email keys again.
**A SQLite backup in the data folder contains the stored keys.** Keep it private. JSON backups do not contain
them.

## Next steps

- **[Testing](testing.md).** How the tests cover both kinds of storage.
- **[Cloudflare](cloudflare.md).** The Worker, the container and D1.
- **[Security](../security.md).** What Quaso protects, for operators.
