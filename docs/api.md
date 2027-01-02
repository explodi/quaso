# HTTP API

Every Quaso server has an HTTP API under `/api/v1`. The CLI and the website use the same API. This page
covers what scripts need most: reading progress, uploading source files, downloading translations and
running jobs.

If a script works in a repository, use the [CLI](cli.md) with `--json` first. It finds files, repeats failed
requests and protects local edits.

## Find every route

Each server describes its own API in OpenAPI 3.1 format. Fetch the document without a key:

```sh
curl https://translate.example.com/api/v1/openapi.json
```

It lists every route, the fields of each request and who can call it. It does not describe the fields of
the answers in detail.

## Sign in

Create a key in **Account → API keys** and send it in the `Authorization` header:

```sh
curl --fail-with-body \
  -H "Authorization: Bearer $QUASO_API_KEY" \
  https://translate.example.com/api/v1/status
```

These callers can use each group of routes:

| Routes                                     | Who can call them                                               |
| ------------------------------------------ | --------------------------------------------------------------- |
| Project, files, strings, history, activity | Everyone, without a key                                         |
| Reading comments and the glossary          | Everyone, without a key                                         |
| Status, download, file versions            | An administrator's key with the **read** or **upload** scope    |
| Upload, import, ICU conversion             | An administrator's key with the **upload** scope                |
| Jobs, models, usage                        | A manager's or an administrator's key with the **upload** scope |
| Edits, reviews, settings, people           | A person who is signed in on the website. Keys cannot.          |

See [API keys](manage-team.md#api-keys) for how a key and the role of its owner work together.

## Send requests

- Send JSON with the header `Content-Type: application/json`.
- An upload or an import can have up to 50 MiB. Other requests can have up to 1 MiB.
- Lists in an address use commas, such as `?languages=de,fr`. Lists in JSON are JSON lists.
- Times in answers are milliseconds since 1 January 1970, in UTC.

## Handle errors

Every error has the same shape:

```json
{
  "error": {
    "code": "validation_failed",
    "message": "A description of the problem",
    "details": [{ "path": "files[0].path", "message": "The problem with this field" }]
  }
}
```

The `details` field is optional. These are the most common codes:

| Status | Code                               | What to do                                        |
| ------ | ---------------------------------- | ------------------------------------------------- |
| 400    | `bad_request`, `validation_failed` | Correct the request                               |
| 401    | `unauthorized`                     | Send a valid key                                  |
| 403    | `forbidden`, `setup_required`      | Check the role and the scope, or finish the setup |
| 404    | `not_found`                        | Check the file, the language or the ID            |
| 409    | `conflict`                         | Read the current value, then decide again         |
| 410    | `expired`                          | The server no longer has this version of the file |
| 413    | `payload_too_large`                | Send less in one request                          |
| 422    | `invalid_source`, `qa_failed`      | Correct the source file or the translation        |
| 429    | `rate_limited`, `budget_exceeded`  | Wait, or raise the token budget                   |
| 503    | `llm_unavailable`, `unavailable`   | Check the LLM key or the server                   |

**Status 200 does not mean that every item worked.** An import can refuse single values, and a job can
finish with failed strings. Read the fields in the answer.

## Read progress

Anyone can call `GET /api/v1/project` to see progress by language. For each language, `untranslated`
counts strings that need a translation and `green` counts those ready to proofread. The response also
includes `topProofreaders`, a list of up to five current team members, each with a `displayName` and a
`proofread` count. An empty list means no one qualifies yet.

When a manager accepts **Looks good** or a change to a translation, the person who sent it gets the
point. A direct approval or edit of an existing translation counts for the person who made it. Each
person gets credit once per string and language over the life of the project. The list shows the
highest counts first, breaking ties by display name. Quaso skips names containing `@` to keep email
addresses off the list.

`GET /api/v1/status` returns the counts of every language and file. Add `?language=de` for one language:

```json
{
  "revision": 52,
  "sourceLanguage": "en",
  "languages": [
    {
      "tag": "de",
      "strings": 41,
      "words": 142,
      "untranslated": 0,
      "green": 0,
      "blue": 41,
      "outdated": 0,
      "pending": 0,
      "qa": 0,
      "translatedPercent": 100,
      "proofreadPercent": 100
    }
  ]
}
```

This example leaves out some fields. The percentages count words of the source text.

## Upload source files

`POST /api/v1/sources` takes the text of the files:

```json
{
  "sourceLanguage": "en",
  "languages": ["de", "fr"],
  "partial": true,
  "dryRun": true,
  "files": [
    {
      "path": "menu.json",
      "repoPath": "src/locales/en/menu.json",
      "content": "{\"play\":\"Play\"}\n"
    }
  ]
}
```

- `path` is the name of the file on the server. It ends in `.json`, `.md` or `.markdown`.
- `repoPath` is the path that people see on the website.
- `partial` set to `true` leaves other files alone. **Without it, the server hides every file that is not in
  the request.** Their translations come back with the file.
- `dryRun` set to `true` shows the changes and saves nothing.

The optional fields `limits`, `pluralExclusions`, `arguments` and `settings` have the same shape as in the
[config file](config-file.md).

The answer lists the `added`, `changed` and `removed` keys and the `renameSuggestions`. If the upload
starts a translation job, `job` holds its `id`.

## Download translations

`GET /api/v1/export?languages=de,fr` returns the text of every translation file:

```json
{
  "schemaVersion": 1,
  "revision": 52,
  "sourceLanguage": "en",
  "files": [
    {
      "path": "menu.json",
      "language": "de",
      "content": "{\"play\":\"Spielen\"}\n",
      "sha256": "1dfbe627328363c21ea4e944e8486b3448132297ea7f7a09448b6b498b1b4697"
    }
  ]
}
```

These parameters are optional:

| Parameter           | Meaning                                                                   |
| ------------------- | ------------------------------------------------------------------------- |
| `languages`         | Only these languages                                                      |
| `files`             | Only these files, by their `path`                                         |
| `untranslated=omit` | Leave out strings without a translation                                   |
| `outdated=omit`     | Leave out translations of an older source text                            |
| `at`                | The files at a time in UTC, such as `2026-09-01T00:00Z`. Not with `omit`. |

A Markdown document with nothing to write has an empty `content`.

## Import translations

`POST /api/v1/imports` takes files of one language:

```json
{
  "language": "de",
  "as": "green",
  "dryRun": true,
  "files": [{ "path": "menu.json", "content": "{\"play\":\"Spielen\"}\n" }]
}
```

`as` is `green` for translated or `blue` for proofread. The optional fields `overwrite`, `keepIdentical`
and `allowQaErrors` work like the options of [`quaso import`](cli.md#quaso-import). The answer counts what
was imported, and lists the `refused` values and the `unknownKeys`.

## Run translation jobs

`POST /api/v1/jobs` starts a job:

```json
{ "languages": ["de", "fr"], "files": ["menu.json"] }
```

Without `languages` or `files`, the job covers all of them. These fields are optional too:

| Field         | Meaning                                                      |
| ------------- | ------------------------------------------------------------ |
| `dryRun`      | `true` returns an `estimate` and starts nothing              |
| `outdated`    | `false` leaves outdated translations alone. Default: `true`. |
| `retranslate` | `true` also translates green strings again                   |
| `qa`          | `true` also translates green strings with QA errors again    |
| `strings`     | A list of string IDs                                         |
| `instruction` | An instruction for this job                                  |
| `model`       | The model for this job                                       |

The answer holds the `id` of the job. Follow it with these requests:

| Request                        | Result                                                      |
| ------------------------------ | ----------------------------------------------------------- |
| `GET /api/v1/jobs/{id}`        | The status, the progress, the tokens and the failed strings |
| `GET /api/v1/jobs?active=true` | All queued and running jobs                                 |
| `DELETE /api/v1/jobs/{id}`     | Cancels the job. A key can cancel only the jobs it started. |

The status is `queued`, `running`, `paused`, `done`, `failed` or `cancelled`. A paused job waits for a
valid LLM key or a higher budget.

## Convert to ICU MessageFormat

`POST /api/v1/conversions/icu` converts the project on the server. With `{ "dryRun": true }` it changes
nothing. The answer counts the `strings`, `translations` and `suggestions`, and lists the `refusals`. While
there is one refusal, the request converts nothing.

**This request does not change the source files in your repository.** `quaso convert-to-icu` changes both:
see [Move from i18next to ICU](move-to-icu.md).

## See also

- **[CLI reference](cli.md).** The same work from a terminal.
- **[Translate in CI](ci.md).** Workflows that use the CLI.
