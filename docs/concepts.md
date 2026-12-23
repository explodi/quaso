# How translation works

Quaso keeps the source text of your game, one translation of each string for every language, and the
suggestions people make. Your build gets ordinary files. This page explains what the colors mean, what
happens when your text changes, and what a download holds.

## Follow a string into your game

A **string** is one piece of text, found by its file and its key. All plural forms of a key count as one
string, and so does a whole Markdown document.

1. You write the string in your **source language**, in your own repository.
2. A large language model (LLM) or a person translates it.
3. You write the translations into your repository and build your game.
4. People proofread when it suits them. The next build brings their fixes.

With the [CLI only](quickstart.md), `npx quaso translate` does steps 2 and 3. With a
[server](quickstart-team.md), you upload the source text and download the translations. Source text
always changes in your repository, never on the website.

## The three colors

Each string has one color in each language:

| Color     | Meaning                                                           | In a download   |
| --------- | ----------------------------------------------------------------- | --------------- |
| **Red**   | Untranslated                                                      | The source text |
| **Green** | Translated, and not proofread. Usually the LLM wrote it           | The translation |
| **Blue**  | Proofread: a person wrote it, approved it, or imported it as blue | The translation |

**Green translations are ready to ship.** The quality checks passed: the placeholders, the plural forms
and the length are right. A person can still improve the meaning and the tone later.

Three marks can appear with any color:

- **Outdated**: the source text changed after this translation was made.
- **Pending**: a suggestion waits for review.
- **QA**: a [quality check](checks.md) found a problem.

## When your source text changes

After you change a string, its translations are outdated until something updates them:

- The LLM translates the new text and replaces the old translation, blue ones too. A proofread
  translation counts only for the text it was made for.
- On a server, Quaso sets the blue translation aside. If the old source text comes back, so does its
  blue translation.
- The LLM never replaces a blue translation of the current source text.
- A string you remove disappears from downloads. If it comes back, so do its translations.

On a server, each upload starts this work when an LLM key is saved. To turn it off, clear **Automatically
translate on upload** or **Update outdated translations** in **Settings → AI translation**. With the CLI
only, it happens when you run `npx quaso translate`.

## Suggestions

A **suggestion** is a change that a contributor proposes on the website. It does not change the
translation until a manager approves it, and no download holds it. Managers and administrators save
translations directly, and those are blue. See [Translate and review](website.md).

## What a download includes

By default, `npx quaso download` writes these values:

- The current translation of each string, green or blue, also when it is outdated.
- The source text for a string with no translation.
- No suggestions, and no strings that you removed from the source files.

Two fields of the config file change this. Set `"untranslated": "omit"` to leave out missing translations,
so your game can fall back on its own. Set `"outdated": "omit"` to leave out outdated ones. See
[Config file](config-file.md).

A download never replaces a translation that you changed in your repository. It keeps the file and lists
the **local edit**: see [the `download` command](cli.md#quaso-download).

## Choose your release rules

A download succeeds also when translations are missing. To stop a build in that case, check the status:

```sh
npx quaso status --fail-on untranslated,outdated
```

The command ends with exit code 7 when a language in your config file has such a string. Add `green` to
the list only if a release must wait until people have proofread every string. The check does not count
suggestions or QA problems.

## Terms

- **Source language**: the language you write your game in. It can be any language.
- **Target languages**: the languages you translate into.
- **Instance**, or **server**: one running copy of Quaso. It holds one project.
- **Placeholder**: a part of a string that your game fills in, such as `{{name}}` or `{name}`.
  Translations must keep it.
- **Plural forms**: the variants of a text for different numbers. Each language has its own set. See
  [Gender, plurals and other variants](variants.md).
- **Context**: notes that tell the LLM what a file or a string is for. See
  [Give the LLM context](context-files.md).
- **Glossary**: the fixed translations of your game's own words. It needs a server.
- **Reference languages**: proofread translations in other languages that the LLM reads as extra help.
- **Lock file**: `quaso.lock.json`. Without a server, it records the source text of each translation.
- **Job**: one run of the LLM over a set of strings on a server.
- **Tokens**: the units an LLM provider counts and charges for. A short word is about one token.

## Next steps

- **[Translate your first language](quickstart.md).** Try it with your own files.
- **[Translate with your team](quickstart-team.md).** The same work with a server.
- **[Give the LLM context](context-files.md).** Get better green translations.
- **[Quality checks](checks.md).** What Quaso checks before it keeps a translation.
