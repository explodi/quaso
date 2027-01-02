# `quaso.config.json` reference

The `quaso.config.json` file says which files Quaso translates, into which languages, and with which
settings. `npx quaso init` writes it. The CLI reads it with and without a server.

This config file uses the most common fields:

```json
{
  "sourceLanguage": "en",
  "languages": ["de", "fr", "zh-Hans"],
  "languageMapping": { "zh-Hans": "zh-CN" },
  "files": [{ "source": "src/locales/en/**/*.json", "translation": "src/locales/{lang}/{path}" }],
  "limits": [{ "file": "store.json", "key": "title", "maxLength": 30 }],
  "settings": {
    "name": "Quaso Quest",
    "description": "A cozy game about a cat who runs a bakery."
  }
}
```

Only `sourceLanguage`, `languages` and `files` are required.

The CLI looks for the file in the current folder, then in each parent folder. The folder that holds it is
the project folder. All paths start there, and the CLI writes nothing outside it. The CLI checks the whole
file before it does anything, and lists every mistake with its place.

## Language fields

These fields say which languages your project has, and where people write them.

### `sourceLanguage`

The language of your source files, as a language tag such as `en` or `pt-BR`.

### `languages`

The languages to translate into, as a list of tags. An upload adds missing languages to the server. A
language that exists only on the server is not downloaded.

### `languageMapping`

The names of language folders that differ from the tag. With `{ "zh-Hans": "zh-CN" }`, Simplified Chinese
goes to `src/locales/zh-CN/`.

### `translationsInRepository`

The languages that people write in the repository, such as `["es"]`. Each upload sends their files as
proofread translations and replaces the values on the server. Each tag must also be in `languages`.

## File fields

These fields say which files Quaso reads and writes, and what it leaves out.

### `files`

One entry for each group of files:

| Field         | Meaning                                                                                                  |
| ------------- | -------------------------------------------------------------------------------------------------------- |
| `source`      | A pattern for the source files, such as `src/locales/en/**/*.json`                                       |
| `translation` | Where translations go. It must contain `{lang}`, the name of the language folder.                        |
| `exclude`     | A list of patterns for source files to leave out. Optional.                                              |
| `folder`      | A folder that holds these files on the server, such as `game`. It does not change local paths. Optional. |

In `translation`, `{path}` stands for the path of the source file below the folder where the pattern
starts. In this example, `src/locales/en/ui/menu.json` has the path `ui/menu.json`. Quaso uses the same
path to name the file on the server and in the output of the CLI. With `"folder": "game"`, the name is
`game/ui/menu.json`.

Patterns use these signs:

| Sign              | Matches                                |
| ----------------- | -------------------------------------- |
| `*`               | Any text within one folder name        |
| `**`              | Any number of folders                  |
| `?`               | One character                          |
| `{a,b}`           | One of the texts                       |
| `[abc]`, `[!abc]` | One character of the set, or not of it |

Patterns use `/` on every system. They skip `node_modules` and folders that start with a dot.

A `translation` pattern must not write files that a `source` pattern finds. For a layout such as
`locales/**/*.json`, add the languages to `exclude`: `["locales/{de,fr}/**"]`.

### `limits`

The longest text that a string can have, such as for an app store. Each entry has a `file`, a `key` and a
`maxLength` from 1 to 100,000 characters. The `file` is the name on the server, such as `store.json`. The
`key` uses dots, such as `menu.title`. These limits replace limits from the website.

If a key names more than one string, add `#text`, `#plural` or `#ordinal`, such as `coins#plural`. For a
key that contains a dot, write the path as a list in a text, such as `"[\"a.b\"]"`.

### `pluralExclusions`

Keys that look like plurals and are not. For `power_one` and `power_other` in `menu`:

```json
"pluralExclusions": [{ "file": "common.json", "key": "menu.power" }]
```

### `descriptionSuffix`

A suffix for keys that describe another key, such as `@description`. With it, `"play@description"`
describes `"play"`. Quaso does not translate these keys. Without the field, write descriptions in a
[separate file](file-formats.md#descriptions).

### `untranslated`

What the CLI writes for a string without a translation:

- `"source"` (default): the source text.
- `"omit"`: nothing. Use it if your game falls back to the source language by itself.

### `outdated`

What `quaso download` writes for a translation of an older source text:

- `"write"` (default): the translation.
- `"omit"`: nothing.

### `arguments`

Values that your game passes to its messages and that the source text does not show. It needs ICU
MessageFormat. See
[Gender, plurals and other variants](variants.md#declare-what-the-source-text-does-not-show) for an
example. The list can have up to 50 entries with these fields:

| Field         | Meaning                                                                                      |
| ------------- | -------------------------------------------------------------------------------------------- |
| `name`        | The name of the argument, such as `playerGender`                                             |
| `cases`       | From 1 to 20 values, such as `["female", "male"]`. Leave out `other`: it is always there.    |
| `description` | What the value is and what `other` stands for, for translators and the LLM                   |
| `files`       | Patterns for the files whose strings get the argument. Default: every file.                  |
| `keys`        | Patterns for the keys. `*` stays within one key and `**` covers several. Default: every key. |
| `exclude`     | Patterns for files whose strings do not get the argument                                     |

## Project settings

This field holds what you can also change on the website.

### `settings`

Project settings that you keep in the repository. Without a server, `quaso translate` reads them. With a
server, each full upload stores them there and replaces the values from the website. A setting that you
leave out stays as it is on the server.

| Setting                   | Meaning                                                                     |
| ------------------------- | --------------------------------------------------------------------------- |
| `name`                    | The name of the project, for the LLM and the website                        |
| `description`             | What the game is, for the LLM and the website                               |
| `languages`               | For each tag, `instructions` for the LLM and a `pluralOverride`             |
| `syntax`                  | How placeholders look: see the next table                                   |
| `llm`                     | The model and its instructions: see the last table                          |
| `logoUrl`, `links`        | The logo and the links on the website. Each link has a `label` and a `url`. |
| `welcomeMessage`          | Home page invitation, up to 180 characters. Leave empty for the default.    |
| `homePalette`             | Home page colors. Choose `meadow` (default), `sunset` or `lavender`.        |
| `languageRequestsEnabled` | `true` lets people ask for languages on the website                         |

The tags in `settings.languages` must also be in [`languages`](#languages). A `pluralOverride` replaces the plural forms of one language:

```json
"languages": { "es": { "pluralOverride": { "cardinal": ["one", "other"] } } }
```

The `syntax` setting has these fields:

| Field              | Default       | Meaning                                                                                                           |
| ------------------ | ------------- | ----------------------------------------------------------------------------------------------------------------- |
| `icu`              | `false`       | The files use ICU MessageFormat. The next three fields then have no effect.                                       |
| `prefix`, `suffix` | `{{` and `}}` | The signs around a placeholder                                                                                    |
| `extra`            | None          | More pairs of signs, such as `[{ "prefix": "%", "suffix": "%" }]`                                                 |
| `optional`         | None          | Placeholders that some languages can leave out, such as `[{ "placeholder": "{{article}}", "languages": ["ja"] }]` |

The `llm` setting has these fields:

| Field                      | Default               | Meaning                                                                      |
| -------------------------- | --------------------- | ---------------------------------------------------------------------------- |
| `model`                    | `gemini-flash-latest` | The model. Without a server and with only a Claude key: `claude-haiku-5-5`.  |
| `projectInstructions`      | Empty                 | Rules for every language, such as the tone                                   |
| `context.otherLanguages`   | `[]`                  | [Reference languages](context-files.md#show-a-second-language)               |
| `context.glossary`         | `true`                | The LLM sees matching glossary terms                                         |
| `context.fileContext`      | `true`                | The LLM sees the context of files and folders                                |
| `context.identicalStrings` | `true`                | The LLM sees proofread translations of the same source text                  |
| `translationMemory`        | `false`               | Copy the translation of an identical string and do not ask the LLM           |
| `autoTranslate`            | `true`                | Translate new strings after an upload                                        |
| `updateOutdated`           | `true`                | Translate changed strings after an upload                                    |
| `monthlyTokenBudget`       | `null`                | The most tokens for each month on a server. `null` means no limit.           |
| `suggestionModel`          | Empty                 | The model for suggestions in the editor. Empty means the value of `model`.   |
| `batchSize`                | `25`                  | Strings in one request, from 1 to 100                                        |
| `neighbours`               | `3`                   | Nearby strings that the LLM sees with each string, from 0 to 20              |
| `concurrency`              | `4`                   | Requests at the same time, from 1 to 64                                      |
| `retries`                  | `2`                   | More tries for a string that fails the checks, from 0 to 5                   |
| `safety`                   | `"permissive"`        | How strict Gemini filters content: `"permissive"`, `"default"` or `"strict"` |
| `meaningCheck`             | Off                   | The [meaning check](manage-project.md#compare-the-meaning) on a server       |
| `promptTemplate`           | Quaso's prompt        | A prompt of your own. It must contain `%strings%`.                           |

API keys, email settings and backup settings do not belong in this file. The CLI refuses a config file
with an API key.

## Other fields

These fields connect the file to a server and to your editor.

### `hostname`

The address of your server, such as `translate.example.com`. The `QUASO_HOSTNAME` variable replaces it.
If you set `QUASO_API_KEY`, you must set `QUASO_HOSTNAME` too. The key then goes only to the server that you
name, and not to one that a config file from another person names.

### `$schema`

The address of a JSON Schema. Editors such as Visual Studio Code use it to complete and check the file:

```json
"$schema": "https://quaso.tubatuba.net/schema/config-v1.json"
```

Every Quaso server publishes the schema too, at the path `/schema/config-v1.json`.

## See also

- **[CLI reference](cli.md).** The commands that read this file.
- **[Server settings](configuration.md).** The settings that belong to the server.
