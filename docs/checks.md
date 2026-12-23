# Quality checks

Quaso checks every translation from the LLM, from people and from an import against its source text. An
**error** stops the translation: the LLM gets the reason and tries again, and the editor does not save. A
**warning** lets it through and marks it for a person to look at.

The checks find broken placeholders and missing forms. They do not prove that a translation means the same,
except for the optional meaning check. The names below appear in the output of `quaso` with `--json` and in
the [HTTP API](api.md).

To translate strings with errors again, run `npx quaso translate --qa`. In the editor, use the
**QA problems** filter.

## Errors

These checks find translations that can break your game.

### `placeholder_missing`

A placeholder of the source text is not in the translation, or appears less often. Message: "Placeholder
{{name}} is missing." Add it. In ICU texts, the message names the case.

### `placeholder_extra`

The translation has a placeholder that the source text does not have, or repeats one. Message:
"Placeholder {{nome}} isn't in the English." Often somebody translated the name of a placeholder. Write
the name from the source text.

### `reference_missing` and `reference_extra`

A reference such as `$t(common:back)` is missing, or is not in the source text. Copy the references from
the source text.

### `plural_form_missing`

The language needs a plural form that the translation does not have. Message: "The few form is missing."
Add the form.

### `plural_form_unexpected`

The translation has a form that the language does not use. Message: "The one form isn't used in Japanese."
Delete the form.

### `icu_structure`

An ICU block is broken, is missing, or has other cases than the source text. Common reasons:

- A brace is not closed, or an apostrophe comes right before `{`.
- A block has no `other` case.
- Somebody translated the name of a case, such as `female`.
- A `select` block uses an argument that is not in the source text. Declare the argument in
  [`arguments`](config-file.md#arguments).

### `max_length`

The translation is longer than its limit. Message: "At most 30 characters; this has 34." Shorten it, or
change the limit in [`limits`](config-file.md#limits). Quaso counts characters as a reader sees them, and
counts a placeholder as it is written.

### `whitespace`

The spaces or line breaks at the start or the end differ from the source text, or the number of line
breaks inside differs. Message: "The English ends with a line break; the translation doesn't." The editor
shows spaces as `·` and line breaks as `↵`.

### `empty`

The translation, or one plural form, is blank and the source text is not.

### `invalid_value`

A value is of the wrong kind, such as one text for a string that needs plural forms.

### `paragraphs`

A Markdown document has more or fewer paragraphs than its source. A blank line separates paragraphs.

### `markdown_verbatim`

Code, a link address or a key of the front matter changed in a document. Copy it from the source text.

### `markdown_structure`

A paragraph of a document is of another kind, such as a list that became plain text. Use the same Markdown
syntax as the source text.

## Warnings

These checks find translations that are often wrong, but not always.

### `identical`

The translation is the same as the source text. This is correct for names. For other strings, translate
it.

### `numbers_differ`

The numbers are not the same as in the source text. Check for a wrong amount.

### `tags_differ`

A tag such as `<b>` is missing, or is not in the source text.

### `double_space`

The translation has two spaces in a row.

### `end_punctuation`

The last sign is of another kind, such as a colon in place of a question mark.

### `glossary`

The translation does not use the word from the glossary. Message: "Use “Bäckerei” for the glossary term
“bakery”." If the word is there in another grammatical form, ignore the warning.

### `duplicate_translation`

Two strings of one file have the same translation and different source texts. Check that players can tell
them apart.

### `consistency`

The same source text has another translation in another place. Different places can need different words, so
decide for each one.

### `heading_anchor`

A link in a document leads to a heading that does not exist in the translation. Change the link to the
translated heading: `#installation` becomes `#instalación`.

### `meaning`

The LLM compared the translation with the source text and found a difference in meaning, a missing part or
a grammar problem. This check is off by default. See
[Compare the meaning](manage-project.md#compare-the-meaning).

## Import a translation with errors

An import refuses values with errors. To take them anyway, add `--allow-qa-errors` to
[`quaso import`](cli.md#quaso-import). Quaso marks them, and you can correct them later.
