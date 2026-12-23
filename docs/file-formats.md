# Files and message formats

Quaso reads JSON files with i18next JSON v4 or ICU MessageFormat texts, and Markdown documents. It
writes translations in the same format, ready for your game to load. This page describes what Quaso
reads, what it keeps, and what it writes.

To set up a library, see [Set up your framework](frameworks.md).

## Choose your message format

The message format decides how your game fills in names and numbers. Use the format that your game's
library already reads:

| Your library                                | Setting           | Placeholder | Plural                                                      |
| ------------------------------------------- | ----------------- | ----------- | ----------------------------------------------------------- |
| i18next                                     | ICU off (default) | `{{name}}`  | Two keys: `coins_one` and `coins_other`                     |
| i18next-icu, next-intl, FormatJS, other ICU | ICU on            | `{name}`    | One string: `{count, plural, one {# coin} other {# coins}}` |

The setting covers the whole project. In your repository, set it in `quaso.config.json`:

```json
"settings": { "syntax": { "icu": true } }
```

`npx quaso init` adds this field when a source file has a plural or select block, or with the `--icu`
option. On a server you can also change it in **Settings → Placeholders → ICU MessageFormat**.

**The setting converts nothing.** To change an existing project from i18next to ICU, see
[Move from i18next to ICU](move-to-icu.md).

## JSON files

A source file holds one object. Objects and lists can sit inside each other:

```json
{
  "menu": {
    "start": "Start game",
    "welcome": "Welcome, {{name}}"
  },
  "hints": ["Open the gate", "Find the key"],
  "version": 2
}
```

- Quaso translates every text that is not blank. It copies numbers, `true`, `false`, `null`, blank texts
  and empty lists.
- It refuses JSON errors, comments, commas after the last entry, and a key that appears twice.
- It keeps the order of the keys. A key named `menu.start` and a key `start` inside `menu` are different
  strings.

## Markdown documents

A file that ends in `.md` or `.markdown` is one string. Add it to `files` in the config file:

```json
{ "source": "text/en/**/*.md", "translation": "text/{lang}/{path}" }
```

- **Length.** The LLM translates documents of up to 6,000 words. Quaso warns about a longer one. Split it,
  or translate it by hand.
- **Structure.** A translation keeps the number, the order and the kind of the paragraphs. Code, link
  addresses and the keys of the front matter stay the same.
- **Updates.** When one paragraph of the source text changes, the LLM translates that paragraph again. The
  others keep their translation.
- **Front matter.** Quaso translates the values, and not the keys.

## i18next plurals

Quaso reads keys such as `coins_one` and `coins_other` as one plural string:

```json
{
  "coins_one": "{{count}} coin",
  "coins_other": "{{count}} coins"
}
```

Each translation gets the forms of its own language. Polish gets `coins_one`, `coins_few`, `coins_many`
and `coins_other`, and Japanese gets only `coins_other`. Ranks work the same way, with keys such as
`place_ordinal_one`.

A group needs `_other` and one more form. If the source text has `_zero`, each translation gets that form
too.

If your keys only look like plurals, name them in
[`pluralExclusions`](config-file.md#pluralexclusions). If the plural rules do not fit a language, change
its forms with [`pluralOverride`](config-file.md#settings).

## i18next placeholders and references

A placeholder is a text that your game replaces, such as `{{name}}`, `{{price, number}}` or `{{- html}}`.
Translations must keep it as it is, and can move it in the sentence.

A reference, such as `$t(common:back)`, inserts another string. Quaso keeps it unchanged, and copies a
string that holds nothing else.

If your game uses other signs, set them in the `syntax` setting:

```json
"syntax": {
  "prefix": "{{",
  "suffix": "}}",
  "extra": [{ "prefix": "%", "suffix": "%" }]
}
```

This setting only tells Quaso what to protect. Your game's library needs its own setting.

## ICU MessageFormat

With ICU on, Quaso reads arguments such as `{name}`, `{price, number}` and `{day, date, short}`. It also
reads three kinds of blocks, `plural`, `selectordinal` and `select`:

```text
{style, select,
  chef {Chef {name} opens a new bakery.}
  other {{name} opens a new bakery.}
}
```

A block can sit inside another block. `{{name}}` and `$t(…)` have no meaning in ICU, and Quaso ignores the
`prefix`, `suffix` and `extra` settings.

### Plural blocks

A translation has the plural cases of its own language. In English:

```text
{n, plural, one {# coin} other {# coins}}
```

In Polish:

```text
{n, plural, one {# moneta} few {# monety} many {# monet} other {# monety}}
```

- An exact case, such as `=0 {No coins}`, stays in every translation. A translation can add more of them.
- A case for exactly one number, such as `one` in German, can leave out `#`.
- Every other case needs the placeholders of the source text.

### Select blocks

A translation keeps the cases of the source text. For an argument that you declare in the config file, a
translation can add the block or leave it out. See
[Gender, plurals and other variants](variants.md#declare-what-the-source-text-does-not-show).

### Braces and apostrophes

ICU uses apostrophes to mark text that looks like syntax:

| To show                  | Write                                    |
| ------------------------ | ---------------------------------------- |
| `{` or `}`               | `'{'` or `'}'`                           |
| `#` in a plural case     | `'#'`                                    |
| An apostrophe before `{` | Two apostrophes, as in `l''{name}`       |
| Any other apostrophe     | The apostrophe itself, as in `l'alcalde` |

Text after an apostrophe and `{` is quoted until the next apostrophe. That is why `l'{name}` shows the
word `{name}` and not the player's name.

### Mixed files

Quaso still reads keys such as `coins_one` and `coins_other` as one plural string when ICU is on. If yours
are separate strings, name them in [`pluralExclusions`](config-file.md#pluralexclusions).

## Descriptions

Translators and the LLM read descriptions, and players do not. Put them next to `common.json` in a file
with the name `common.descriptions.json`, with the same keys. Quaso does not translate this file.

You can also write them in the source file, with a suffix that you choose in
[`descriptionSuffix`](config-file.md#descriptionsuffix). Markdown files have no descriptions: use a
[context file](context-files.md).

## Missing translations

A string without a translation gets the source text, so your game always finds every key. For a missing
plural form, Quaso takes the same form of the source text, or its `other` form.

If your game's library falls back to the source language by itself, leave missing strings out instead:

```json
"untranslated": "omit"
```

- A list with one missing text is left out as a whole, so that the other texts keep their positions.
- For a missing Markdown document, Quaso writes no file. It deletes the file of an earlier download.

Outdated translations are written until there is a new one. To leave them out, set
[`outdated`](config-file.md#outdated) to `"omit"`. This applies to `quaso download`.

## Written files

- A JSON file gets the key order, the indentation and the line endings of its source file, and a line
  break at the end.
- Unicode characters are written as they are, not as codes such as `\u00e9`.
- A Markdown file gets the line ending `\n`, and one line break at the end.
- Quaso does not write a byte order mark.
- A file whose content is the same is not written again. Your source files never change, except with
  `quaso convert-to-icu`.

## See also

- **[Quality checks](checks.md).** Each check and how to correct an error.
- **[`quaso.config.json` reference](config-file.md).** Every field of the config file.
