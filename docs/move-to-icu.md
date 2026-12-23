# Move from i18next to ICU

One command converts a project from i18next JSON to ICU MessageFormat, on your server and in your
repository. Translations keep their color, author and history, so nobody has to translate or proofread
again.

Convert when your game changes to an ICU library, such as i18next-icu or FormatJS. You need a Quaso server
and an API key with the **upload** scope from **Account → API keys**, created by an administrator.

**Do not turn on ICU MessageFormat in the settings by hand.** That setting converts nothing, and Quaso
would then read `{{name}}` as broken ICU.

## See what changes

Run the command without changing anything:

```sh
npx quaso convert-to-icu --dry-run
```

The output lists:

- the number of strings, translations and suggestions that change
- the plural keys that become one string
- the texts that need quotes, because ICU reads some characters as syntax
- the texts that it refuses, each with its file, key and language.

## Correct what is refused

While one text is refused, nothing is converted. Correct these in your source files:

| Refused                                                            | What to do                                            |
| ------------------------------------------------------------------ | ----------------------------------------------------- |
| A reference, such as `$t(common:back)`                             | Write the text, or look up the other key in your code |
| A format, such as `{{price, number}}`                              | Format the value in your code and pass the result     |
| A name with other characters, such as `{{user.name}}`              | Use letters, digits and `_` only                      |
| A key that is also a plural base, such as `coins` with `coins_one` | Rename one of them                                    |

Then upload the files and run the dry run again:

```sh
npx quaso upload
npx quaso convert-to-icu --dry-run
```

## Convert the project

Ask translators to stop for a moment, and wait until **Jobs** shows no current job. The command refuses to
run during a job. Then run:

```sh
npx quaso convert-to-icu
npx quaso download
```

The first command converts the server, and then your source files. The second one writes the translations
as ICU. If the first command could not write your files, run it again: it continues with the files.

Commit the source files and the translations together with your game's change to the ICU library. Do not
upload from an older branch after this: it would bring back the i18next text.

## Check the result

Some translations can now fail a check that did not exist before, because ICU compares each plural case
with the same case of the source text. They keep their text. Find them with the **QA problems** filter in
the editor.

In the history of each string, translators see **Converted to ICU MessageFormat**.

## Know the conversion rules

| i18next                                  | ICU MessageFormat                                                    |
| ---------------------------------------- | -------------------------------------------------------------------- |
| `Hello {{name}}`, `Hello {{- name}}`     | `Hello {name}`                                                       |
| `coins_one`, `coins_other`               | `coins`: `{count, plural, one {{count} coin} other {{count} coins}}` |
| `coins_zero`                             | The case `=0 {…}`                                                    |
| `place_ordinal_one`, `place_ordinal_two` | `place`: `{count, selectordinal, one {…} two {…} …}`                 |
| `Press {Enter}`                          | `Press '{'Enter'}'`                                                  |
| `qu'{{article}}`                         | `qu''{article}`                                                      |
| `#1` in a plural form                    | `'#'1`                                                               |

- In a plural case, `{{count}}` becomes `{count}` and not `#`. ICU libraries print `#` as a formatted
  number, such as `1,000`, and i18next did not.
- Each language keeps its own plural cases. Arabic and Latvian keep a `zero` case next to `=0`.
- Keys in [`pluralExclusions`](config-file.md#pluralexclusions) stay separate.
- Markdown documents follow the same rules, including their code blocks.

## Convert without a server

The command needs a server. Without one, convert your source files by hand, or with a script of your own.
Set `"syntax": { "icu": true }` in the [`settings` field](config-file.md#settings), delete the
translation files, and run `npx quaso translate`. This translates every string again.

## Next steps

- **[Gender, plurals and other variants](variants.md).** Use what ICU adds.
- **[Files and message formats](file-formats.md#icu-messageformat).** How Quaso reads ICU messages.
- **[HTTP API](api.md#convert-to-icu-messageformat).** Convert only the server from a script.
