# CLI reference

The `quaso` command translates your game from a terminal, and connects a repository to a Quaso server.
This page lists every command, option and exit code. To start, follow
[Translate your first language](quickstart.md).

| Command                                         | What it does                                           | Needs a server |
| ----------------------------------------------- | ------------------------------------------------------ | -------------- |
| [`quaso init`](#quaso-init)                     | Finds your source files and writes `quaso.config.json` | No             |
| [`quaso translate`](#quaso-translate)           | Translates what is missing or outdated                 | No             |
| [`quaso status`](#quaso-status)                 | Shows the progress of each language                    | No             |
| [`quaso upload`](#quaso-upload)                 | Sends the source files                                 | Yes            |
| [`quaso download`](#quaso-download)             | Writes the translation files                           | Yes            |
| [`quaso import`](#quaso-import)                 | Sends translations that you already have               | Yes            |
| [`quaso convert-to-icu`](#quaso-convert-to-icu) | Changes a project from i18next to ICU MessageFormat    | Yes            |

## Install the CLI

You need Node.js 26, the current LTS version. Install the CLI in your repository, so that your team and your CI use the
same version:

```sh
npm install --save-dev @quaso-i18n/cli
```

Then run a command with `npx`, such as `npx quaso status`.

The CLI and the server have the same version numbers, such as `1.0.120`. Update your server before you
update the CLI: a server refuses settings that it does not know.

## Set the environment variables

The CLI reads keys only from environment variables:

| Variable            | Meaning                                                           |
| ------------------- | ----------------------------------------------------------------- |
| `GEMINI_API_KEY`    | Your Google Gemini key, for `quaso translate` without a server    |
| `ANTHROPIC_API_KEY` | Your Anthropic Claude key, for `quaso translate` without a server |
| `QUASO_HOSTNAME`    | Your server, such as `translate.example.com`. The CLI uses HTTPS. |
| `QUASO_API_KEY`     | An [API key](manage-team.md#api-keys) from your server            |

Plain HTTP works only for a server on your own computer, such as `http://localhost:8000`.

With `QUASO_HOSTNAME`, or [`hostname`](config-file.md#hostname) in the config file, commands use the
server. The CLI sends `QUASO_API_KEY` only to the server in `QUASO_HOSTNAME`, and does not follow a
redirect to another address.

## Commands

A path in the `--file` option is the path of a source file, such as `src/locales/en/common.json`, or its
path below the source folder, such as `common.json`. You can repeat `--file` and `--language`.
`--language` also takes a list, such as `de,fr`.

### `quaso init`

Finds your source files and writes `quaso.config.json` in the current folder. It never replaces an
existing config file.

```sh
npx quaso init --languages de,fr,ja
```

| Option                              | Meaning                                                                                                     |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `--languages <langs>`               | The languages to translate into. Default: the languages that already have a folder.                         |
| `--source <lang>`                   | The language of the source files. Default: `en`.                                                            |
| `--files <glob>`                    | Where the source files are. `{source}` stands for the source language.                                      |
| `--translation <pattern>`           | Where translations go, with `{lang}` and `{path}`. Default: next to the source language.                    |
| `--language-mapping <tag=folder,…>` | Folder names that differ from the tag, such as `zh-Hans=zh`.                                                |
| `--icu`                             | The files use ICU MessageFormat. Default: on when a source file has a plural or select block.               |
| `--from-crowdin [file]`             | Convert a Crowdin config file. Default: `crowdin.yml`. See [Migrate from Crowdin](migrate-from-crowdin.md). |

The command looks for a folder or a file with the name of the source language, such as `en` or
`en.json`, in these folders:

```text
src/locales, public/locales, locales, app/locales, assets/locales, src/assets/locales,
src/i18n, i18n, src/assets/i18n, src/messages, messages
```

If it finds nothing, or more than one place, it writes no file and ends with exit code 2. Then use
`--files`.

### `quaso translate`

Translates the strings that have no translation, and the strings whose source text changed.

```sh
npx quaso translate
```

| Option                 | Meaning                                                                      |
| ---------------------- | ---------------------------------------------------------------------------- |
| `--language <lang>`    | Only these languages. Default: the `languages` of the config file.           |
| `--file <path>`        | Only this source file                                                        |
| `--retranslate`        | Also translate green strings again                                           |
| `--qa`                 | Also translate green strings again that fail the [quality checks](checks.md) |
| `--instruction <text>` | An instruction for this run, such as `"Use short sentences"`                 |
| `--model <name>`       | The model for this run, such as `claude-haiku-5-5`                           |
| `--dry-run`            | Count the strings and estimate the tokens. Translate nothing.                |
| `--local`              | Work without a server, even when one is set                                  |
| `--no-wait`            | With a server: start the job and exit                                        |

**Without a server,** the command asks the LLM itself. It writes the translation files and
`quaso.lock.json`. See [Use Quaso without a server](translate-with-the-cli.md) for the rules.

**With a server,** the command starts a job there and waits for its end. Then run `quaso download`. The
key needs the **upload** scope. Outdated proofread translations are translated again too, because
people proofread them for another source text. Other proofread translations never change.

A string that fails the quality checks after all tries keeps the translation it had. The command lists it
and ends with exit code 6:

```text
Strings that failed (1):
  src/locales/pl/store.json › title (pl): at most 30 characters; this has 34
```

### `quaso status`

Shows how many strings of each language are untranslated, green, blue, outdated, pending, or have a QA
problem:

```text
40 strings, 139 words (source language: en)

Language                    Untranslated  Green  Blue  Outdated  Pending  QA  Translated • Proofread
de     German                          0      0    40         0        0   0  100% • 100%
fr     French                         26     14     0         0        2   0  33% • 0%
```

Green means translated and blue means proofread: see [How translation works](concepts.md). An outdated
string is also green or blue. The two percentages count words of the source text.

| Option              | Meaning                                                                                                |
| ------------------- | ------------------------------------------------------------------------------------------------------ |
| `--language <lang>` | Only these languages                                                                                   |
| `--fail-on <state>` | End with exit code 7 when a string is `untranslated`, `outdated` or `green`. Repeat it, or use a list. |
| `--local`           | Count the files in the repository, even when a server is set                                           |

Without a server, the command counts your files and `quaso.lock.json`. It needs no key, and every
translation is green.

**The `--fail-on` option does not look at suggestions or QA problems.** Read those columns yourself, or use
`--json`. It checks only the languages in the config file, unless you name others with `--language`. A
language that is only on the server has a `*` in the table.

### `quaso upload`

Sends the source files to the server and lists what was added, changed and removed. The key needs the
**upload** scope.

```sh
npx quaso upload
```

| Option                                       | Meaning                                                                                        |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `--dry-run`                                  | Show the changes and save nothing                                                              |
| `--wait`                                     | Wait for the translation job that the upload starts. Exit code 6 means that strings failed.    |
| `--file <path>`                              | Upload only this source file. Other files on the server stay as they are.                      |
| `--rename <old=new>`                         | Move the translations and the history of a key to its new name, or `file:old=new`. Repeatable. |
| `--import-translations <lang[:blue\|green]>` | Also import the translation files of this language. Default: `blue`.                           |
| `--yes`                                      | Do not ask before replacing settings and context from the website                              |

- **Missing files.** A full upload hides files that are no longer in your repository. Their translations
  come back with the file.
- **Settings and context.** The upload also sends the [`settings` field](config-file.md#settings) and the
  [context files](context-files.md). In a terminal, it lists what it would replace on the website and
  asks first. It asks nothing in CI, with `--json` or with `--dry-run`.
- **Translation job.** The server translates new and changed strings after the upload if it has an LLM
  key and the setting is on.
- **Renamed keys.** When a removed key and a new key have the same text, the output gives the `--rename`
  command. For a key that contains `=`, write the name as a JSON text, such as
  `'common.json:"x = y"=equation'`.

### `quaso download`

Writes the translation files of every language in the config file. The key can have the **read** scope.

```sh
npx quaso download
```

| Option              | Meaning                                                                              |
| ------------------- | ------------------------------------------------------------------------------------ |
| `--dry-run`         | List the files that would change                                                     |
| `--overwrite-local` | Replace translations that someone changed in the repository                          |
| `--language <lang>` | Only these languages                                                                 |
| `--file <path>`     | Only this source file in every language, or this translation file                    |
| `--prune`           | Also delete translation files whose source file no longer exists. Not with `--file`. |
| `--at <UTC time>`   | Download the files as they were at a time, such as `2026-09-01T00:00Z`               |

- **What it contains.** Green and blue translations. See
  [what a download includes](concepts.md#what-a-download-includes).
- **Local edits.** The CLI remembers each download in the `.quaso` folder. If someone changed a
  translation since then, it keeps the whole file, lists the string as `local edit`, and ends with exit
  code 6. Without a record, it treats each different value as an edit. See
  [Protect edits in your repository](add-to-your-game.md#protect-edits-in-your-repository).
- **Deleted files.** `--prune` does not look for local edits. Use `--dry-run` first.
- **Earlier files.** `--at` works for as long as the server keeps the file history. It cannot leave out
  untranslated or outdated strings.

### `quaso import`

Sends translation files from your repository or another folder to the server. Upload the source files
first. The key needs the **upload** scope.

```sh
npx quaso import --as green
```

| Option              | Meaning                                                           |
| ------------------- | ----------------------------------------------------------------- |
| `--as <colour>`     | `green` for translated or `blue` for proofread. Required.         |
| `--from <folder>`   | Read the files below this folder instead of the project           |
| `--language <lang>` | Only these languages                                              |
| `--file <path>`     | Only this source file in every language, or this translation file |
| `--overwrite`       | Also replace proofread translations on the server                 |
| `--keep-identical`  | Import values that are the same as the source text                |
| `--allow-qa-errors` | Import values that fail the quality checks, and mark them         |
| `--dry-run`         | Show the result and save nothing                                  |

- Values that are the same as the source text are left out, because other tools write the source text for
  untranslated strings.
- Blank values, keys that the source files do not have, and plural forms that the language does not use
  are left out too.
- Values that fail the quality checks are refused and listed. The others are imported, and the command ends
  with exit code 6.

### `quaso convert-to-icu`

Changes the server and your source files from i18next to ICU MessageFormat. See
[Move from i18next to ICU](move-to-icu.md) for the steps.

```sh
npx quaso convert-to-icu --dry-run
```

| Option      | Meaning                                    |
| ----------- | ------------------------------------------ |
| `--dry-run` | Show what would change, and change nothing |

The source files must be the same as on the server, or the command ends with exit code 2. If one text
cannot be converted, nothing changes and the exit code is 6.

### `quaso version` and `quaso help`

`quaso version` prints the version of the CLI and of Node.js. `quaso help <command>` and
`quaso <command> --help` print the options of a command.

## Options for every command

| Option            | Meaning                                                      |
| ----------------- | ------------------------------------------------------------ |
| `--json`          | Print one JSON document                                      |
| `--cwd <dir>`     | Run in this folder                                           |
| `--config <path>` | Use this config file. Its folder becomes the project folder. |
| `-h`, `--help`    | Print the help                                               |
| `--version`       | Print the version                                            |

Results go to standard output. Progress, warnings and errors go to standard error. The CLI uses colors only
in a terminal, and not when the `NO_COLOR` variable is set.

## Exit codes

| Code | Meaning                                                                                              |
| ---- | ---------------------------------------------------------------------------------------------------- |
| 0    | Success                                                                                              |
| 1    | Unexpected error                                                                                     |
| 2    | Bad usage or invalid config file                                                                     |
| 3    | An API key is missing or refused, or does not have the permission                                    |
| 4    | Network error, or the server or the LLM provider does not answer                                     |
| 5    | Invalid source file, such as a JSON error or a key that appears twice                                |
| 6    | Finished, but some items were refused, failed or kept because of local edits. The output lists them. |
| 7    | A `status --fail-on` condition is met                                                                |
| 130  | Stopped with <kbd>Ctrl</kbd>+<kbd>C</kbd>. Finished translations are saved.                          |
| 143  | Stopped by the system. Finished translations are saved.                                              |

After exit code 4, you can repeat a command that reads. The CLI has already tried it up to three more
times. If an upload with `--rename` or a new translation job got no answer, look at the website before you
repeat it: the server can have finished it.

## JSON output

With `--json`, each command prints one document:

```json
{
  "schemaVersion": 1,
  "command": "status",
  "ok": false,
  "exitCode": 7,
  "result": {
    "sourceLanguage": "en",
    "languages": [{ "tag": "ja", "name": "Japanese", "strings": 40, "untranslated": 40 }],
    "failOn": {
      "states": ["untranslated"],
      "met": true,
      "hits": [{ "language": "ja", "state": "untranslated", "count": 40 }]
    }
  }
}
```

This example leaves out some fields.

- `ok` is `true` when the exit code is 0.
- `result` holds the result of the command. It is there for exit codes 6 and 7 too.
- `error` replaces `result` when an error stops the command. It has a `code`, a `message` and often a
  `hint` and `details` with the file, the key and the language.
- `schemaVersion` changes when a new version could break a script.

These fields of `result` are useful in scripts:

| Command               | Fields                                                                                                    |
| --------------------- | --------------------------------------------------------------------------------------------------------- |
| `translate --dry-run` | `estimate`, with the strings, words, requests and tokens                                                  |
| `translate`           | `job` with its tokens, `failures`, and without a server `written`, `unchanged`, `keptEdits` and `stopped` |
| `status`              | `languages`, `failOn`                                                                                     |
| `upload`              | `renameSuggestions` with a `command` each, `renameCommand` for all, `wait` with `--wait`                  |
| `download`            | `written`, `unchanged`, `localEdits`, `outdated`, `removed`, `pruned`                                     |
| `import`              | `refused`, `unknownKeys`, `failed`                                                                        |

## Use it from an AI agent

- Run `npx quaso help --json` to get every command, option and exit code as data.
- Add `--json` to each command. A command then never asks a question.
- Use `--dry-run` before `translate`, `upload`, `download`, `import` and `convert-to-icu`.
- Read `result.renameSuggestions` after an upload. A new key with the same text is often a renamed key, but
  not always.

## How the CLI protects your files

- It writes only translation files, `quaso.config.json`, `quaso.lock.json` and the `.quaso` folder. Only
  `convert-to-icu` changes source files.
- It writes nothing outside the project folder and does not follow symbolic links inside it.
- It checks every path before it writes the first file, and replaces each file in one step.
- It does not run Git or other programs.

## See also

- **[`quaso.config.json` reference](config-file.md).** Every field of the config file.
- **[Translate in CI](ci.md).** Workflows for GitHub Actions and GitLab.
- **[Fix common problems](troubleshooting.md).** What to do about an error message.
