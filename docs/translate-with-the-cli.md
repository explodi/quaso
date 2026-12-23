# Use Quaso without a server

The Quaso CLI translates a project by itself. It reads your source files, asks a large language model
(LLM) with your own API key, checks every answer, and writes the translation files. Your text goes
from your computer to your LLM provider, and to no Quaso server.

This page covers daily use after your first translation. To set up a project, follow
[Translate your first language](quickstart.md).

## Translate after a change

Change your source files, then run the same command again:

```sh
npx quaso translate
```

The command translates the strings that are new or whose source text changed:

```text
Translating 3 strings with gemini-flash-latest (de, fr, ja)…
  updated  src/locales/de/common.json
  updated  src/locales/fr/common.json
  updated  src/locales/ja/common.json
3 translated (3,791 tokens).
Wrote 3 files, 0 unchanged.
```

Commit the translation files together with `quaso.lock.json`. A run with no changes asks the LLM for
nothing.

If you press <kbd>Ctrl</kbd>+<kbd>C</kbd>, or your LLM provider stops answering, the command saves the
finished translations. Run it again to translate the rest.

If you edit a translation file while the command runs, it keeps your file, names it, and ends with exit
code 6. Run the command again.

## Keep the lock file

The `quaso.lock.json` file records the source text that each translation was made for. **Commit this
file, and do not edit it.** The command compares it with your files and follows these rules:

| In the translation file                         | Result           |
| ----------------------------------------------- | ---------------- |
| A translation of the current source text        | Kept             |
| A translation you wrote or changed by hand      | Kept             |
| A translation of source text that changed later | Translated again |
| No value                                        | Translated       |
| The source text, after a failed translation     | Translated       |

If a Git merge breaks the lock file, restore it from Git and run the command again.

## Check progress

The `status` command counts your translation files. It needs no API key:

```sh
npx quaso status
```

The output has one line for each language:

```text
3 strings, 9 words (source language: en)

Language         Untranslated  Green  Blue  Outdated  Pending  QA  Translated • Proofread
de     German               0      3     0         0        0   0  100% • 0%
fr     French               0      3     0         0        0   0  100% • 0%
ja     Japanese             0      3     0         0        0   0  100% • 0%
```

Green means translated and not proofread. Without a server, every translation is green.

## Translate some strings again

To translate one string again, delete its value from the translation file and run
`npx quaso translate`. To translate everything in one language again, with an instruction for this
run, use these options:

```sh
npx quaso translate --language de --retranslate --instruction "Address the player with du"
```

**The `--retranslate` option also replaces translations that you wrote by hand.** To translate again
only the values that fail the [quality checks](checks.md), use the `--qa` option instead.

## Tell the LLM about your game

Add a `settings` field to `quaso.config.json`:

```json
"settings": {
  "name": "Quaso Quest",
  "description": "A cozy game about a cat who runs a bakery.",
  "llm": {
    "projectInstructions": "Keep the tone warm and playful. Never translate Biscotte."
  },
  "languages": {
    "de": { "instructions": "Address the player with du." }
  }
}
```

A change to these settings applies to the next strings you translate. Existing translations stay as
they are. For context about single files, see [Give the LLM context](context-files.md).

## Choose a model

With `GEMINI_API_KEY` set, the command uses `gemini-flash-latest`. With only `ANTHROPIC_API_KEY` set,
it uses `claude-haiku-5-5`. To keep another model for the project, add it to the `settings` field:

```json
"llm": { "model": "claude-sonnet-5-6" }
```

A model name that starts with `claude-` needs `ANTHROPIC_API_KEY`. Every other model needs
`GEMINI_API_KEY`.

## Know the limits

- **No proofreading.** People can edit the files, but the CLI does not record what they checked.
- **No glossary.** A glossary needs a server. Put fixed terms in `projectInstructions`.
- **Failed strings.** A string that fails the quality checks keeps the translation it had, and a new
  string gets the source text. The command lists each one and ends with exit code 6. The next run
  tries them again.
- **Renamed keys.** A renamed key counts as a new string, so the LLM translates it again. The command warns
  you about the old translations it removes. A server can keep them.
- **No budget.** The CLI has no spending limit. See [What translation costs](cost.md).

## Move to a server later

A server uses the same config file, context files and translation files. After you
[choose where to host it](choose-how-to-run.md), create an API key with the **upload** scope in
**Account → API keys**, signed in as an administrator.

**Do not save an LLM key on the server yet.** With a key, the upload starts a job that translates every
string again, before you can import your translations. Set the two variables, upload your source files,
and import your translations:

<!-- tabs -->

### macOS and Linux

```sh
export QUASO_HOSTNAME=translate.example.com
export QUASO_API_KEY="your API key"
npx quaso upload
npx quaso import --as green
```

### Windows PowerShell

```powershell
$env:QUASO_HOSTNAME = "translate.example.com"
$env:QUASO_API_KEY = "your API key"
npx quaso upload
npx quaso import --as green
```

<!-- /tabs -->

Then save the LLM key in **Settings → AI translation**. From now on, each upload translates only what is
new or changed.

While `QUASO_HOSTNAME` is set, `npx quaso translate` starts a job on the server. To translate on your
computer instead, add the `--local` option.

## Next steps

- **[Translate in CI](ci.md).** Open a pull request with new translations after each change.
- **[Give the LLM context](context-files.md).** Get better translations with short notes.
- **[What translation costs](cost.md).** Estimate a run before you start it.
- **[CLI reference](cli.md#quaso-translate).** Read every option of the command.
