# Set up your framework

Quaso works with every library that loads i18next JSON v4 or ICU MessageFormat from JSON files. Find
your library, run its command, and check the paths in the output. The same config file works with the
CLI alone and with a server.

You need Node.js 26, the current LTS version. Install the CLI in your repository first:

```sh
npm install --save-dev @quaso-i18n/cli
```

The commands use English source files. For another source language, add an option such as
`--source fr`.

| Library                      | Source files                    | ICU |
| ---------------------------- | ------------------------------- | --- |
| i18next, react-i18next       | `src/locales/en/**/*.json`      | Off |
| i18next with an HTTP backend | `public/locales/en/**/*.json`   | Off |
| next-i18next, App Router     | `app/i18n/locales/en/**/*.json` | Off |
| i18next-icu                  | The same folders as i18next     | On  |
| next-intl                    | `messages/en.json`              | On  |
| react-intl (FormatJS)        | `lang/en.json`                  | On  |

## i18next and react-i18next

The `init` command finds source files in folders such as `src/locales/en`, `locales/en` and
`app/locales/en`:

```sh
npx quaso init --languages de,fr,ja
```

Check the last lines of the output before you translate:

```text
  Source files:    src/locales/en/**/*.json (1 file found)
  Translations:    src/locales/{lang}/{path}
```

Quaso writes the source text where a translation is missing, so every file has every key. To let
i18next fall back instead, set `fallbackLng` in your app and add this field to
`quaso.config.json`:

```json
"untranslated": "omit"
```

Quaso reads version 4 of the i18next JSON format, with plural keys such as `coins_one` and
`coins_other`.

## i18next with an HTTP backend

The i18next-http-backend library loads `/locales/<lang>/<file>.json` by default. Web apps serve these
files from `public/locales`, and the `init` command finds that folder too:

```sh
npx quaso init --languages de,fr,ja
```

The Pages Router setup of next-i18next uses the same folder. The fallback works as in i18next.

## next-i18next with the App Router

The next-i18next guide keeps the files of the App Router in `app/i18n/locales`. Name that folder:

```sh
npx quaso init --languages de,fr,ja --files "app/i18n/locales/{source}/**/*.json"
```

The `{source}` part stands for the source language. The fallback works as in i18next.

## i18next-icu

Use the command for your i18next layout, and add the `--icu` option:

```sh
npx quaso init --languages de,fr,ja --icu
```

The option turns on ICU MessageFormat in the config file:

```json
"settings": { "syntax": { "icu": true } }
```

The command turns this setting on by itself when a source file has a plural or select block. Pass the
option when your files have none yet. See
[Choose your message format](file-formats.md#choose-your-message-format) for the differences.

## next-intl

The next-intl library uses ICU MessageFormat and one file for each language:

```sh
npx quaso init --languages de,fr,ja --icu
```

Quaso finds `messages/en.json` and writes files such as `messages/de.json`. Keep the default for
missing translations. For a missing key, next-intl shows the key itself, not the source text.

## react-intl and FormatJS

Quaso reads the simple FormatJS layout, where each message ID has one text. Extract your messages in
that format, then write the config file:

```sh
npx formatjs extract "src/**/*.tsx" --format simple --out-file lang/en.json
npx quaso init --languages de,fr,ja --files "lang/{source}.json" --icu
```

The default output of `formatjs extract` holds an object with `defaultMessage` and `description` for
each message. Do not use that output: Quaso translates the descriptions too.

A message that is missing falls back to the `defaultMessage` in your code. You can set
`"untranslated": "omit"` in the config file.

## One file for each language

The `init` command also finds a single file, such as `locales/en.json`, and writes `locales/de.json`
beside it. For another folder, name the pattern:

```sh
npx quaso init --languages de,fr,ja --files "translations/{source}.json"
```

## Markdown files

Add a second entry to the `files` field for Markdown documents, such as quests or help pages:

```json
"files": [
  { "source": "src/locales/en/**/*.json", "translation": "src/locales/{lang}/{path}" },
  { "source": "text/en/**/*.md", "translation": "text/{lang}/{path}" }
]
```

Quaso translates each document as one text. See [Markdown documents](file-formats.md#markdown-documents)
for the rules and the length limit.

## Formats Quaso does not read

Quaso reads files that end in `.json`, `.md` or `.markdown`. It does not read:

- gettext PO, XLIFF, CSV, YAML, Fluent, Android XML or Apple `.strings` files.
- The string tables of Unity, Unreal Engine or Godot. Export them to JSON first, and import the
  translated JSON with your own script.
- Plurals in one string with `|`, as in vue-i18n. Quaso treats such a string as plain text.

## Next steps

- **[Use Quaso without a server](translate-with-the-cli.md).** Translate from the command line.
- **[Connect your repository to a server](add-to-your-game.md).** Work with people who proofread.
- **[Files and message formats](file-formats.md).** Placeholders, plurals and documents.
