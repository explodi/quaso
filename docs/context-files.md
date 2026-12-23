# Give the LLM context

The LLM sees a list of short strings, not your game. The more you tell it about them, the better the
first translation is. This page starts with what helps most, and everything on it works with and without
a server, except where the text says so.

## Describe the game

Start with two or three sentences in `quaso.config.json`:

```json
"settings": {
  "name": "Quaso Quest",
  "description": "A cozy game about a cat who runs a bakery. The players are children and their parents.",
  "llm": {
    "projectInstructions": "Keep the tone warm and playful. Never translate Biscotte."
  },
  "languages": {
    "de": { "instructions": "Address the player with du." },
    "ja": { "instructions": "Use polite form in menus and plain form in dialogue." }
  }
}
```

- `description` says what the game is, and for whom.
- `projectInstructions` holds rules for every language: tone, names, words to avoid.
- `instructions` holds rules for one language, such as how to address the player.

With a server, each upload stores these settings there. You can also write them on the website instead:
see [Run translation jobs](manage-project.md#give-the-llm-instructions).

## Describe a file or a folder

A context file says what the strings in a file or a folder are. Write plain text in a file next to your
source files:

| File name          | Describes                                             |
| ------------------ | ----------------------------------------------------- |
| `menus.json.quaso` | The source file `menus.json`                          |
| `guide.md.quaso`   | The Markdown document `guide.md`                      |
| `context.quaso`    | Every source file in its folder and the folders below |

For example, `src/locales/en/menus.json.quaso` can hold this text:

```text
The buttons and labels of the main menu. Each one sits on a single line, so keep them short.
```

Say what the strings are, where players see them, who speaks, and how much space there is. One to three
sentences are enough.

Without a server, the next `npx quaso translate` reads the file. With a server, `npx quaso upload` sends
it.

### Know where the files can be

Put `context.quaso` in the folder where a `source` pattern starts, or in a folder under it. For the
pattern `src/locales/en/**/*.json`:

| File                                 | Describes                 |
| ------------------------------------ | ------------------------- |
| `src/locales/en/context.quaso`       | All files                 |
| `src/locales/en/store/context.quaso` | The folder `store`        |
| `src/context.quaso`                  | Nothing: Quaso ignores it |
| `src/locales/de/context.quaso`       | Nothing: Quaso ignores it |

The LLM reads the text for the top folder first, then each folder below, then the file. A context can
have up to 20,000 characters.

If two entries in `files` start at the top level, two `context.quaso` files describe the same folder and
the command stops. Give each entry its own [`folder`](config-file.md#files).

### Save tokens

For a file without its own context, the LLM first writes a short description. Without a server it does
this on each run that translates strings of the file. A context file saves these tokens.

## Describe one string

Some strings need their own note, such as a word with two meanings. Write descriptions in a file beside
the source file. For `common.json`, use `common.descriptions.json` with the same keys:

```json
{
  "menu": { "back": "Goes to the previous screen. Not a body part." }
}
```

Translators see the description in the editor too. For a plural string, use the key without its plural
ending. A description can have up to 4,000 characters.

## Keep terms the same

With a server, add names and fixed words to the **Glossary** page. The LLM gets the terms that appear in
the strings it translates, and a translation without the term gets a warning. See
[Keep terms the same](manage-project.md#keep-terms-the-same).

Without a server, list the words in `projectInstructions`.

## Show a second language

A string such as "Save" is clearer when the LLM also sees a good translation of it. With a server, you
can show one or more **reference languages**:

1. Translate and proofread one language.
2. Open **Settings → AI translation** and select the language under **Reference languages**.
3. Choose **Save AI settings**, then translate the other languages.

The LLM sees only proofread translations of the current source text. To keep the choice in your
repository, add this to the `settings` field:

```json
"llm": { "context": { "otherLanguages": ["es"] } }
```

## Edit context on the website

You can also write context in **Settings → Context**. Search for a file or a folder, enter the text, and
choose **Save context**. When a context file exists too, these rules decide at the next upload:

| Context file             | Text on the website | Result               |
| ------------------------ | ------------------- | -------------------- |
| New or changed           | Any                 | The text of the file |
| Not changed since upload | Edited              | The edit stays       |
| Deleted                  | Edited              | The edit stays       |
| Deleted                  | Not edited          | No context           |

Before a file replaces an edit, `npx quaso upload` asks you in the terminal. To make both the same again,
copy the edit into the file, or choose **Use the file's text** and then **Save context**.

## Translate again after a change

New context does not change existing translations. To translate one file again with it, run:

```sh
npx quaso translate --file menus.json --retranslate
```

**Without a server, this replaces translations that you wrote by hand in that file.** With a server, it
leaves proofread translations alone.

## Next steps

- **[Gender, plurals and other variants](variants.md).** Write strings that every language can translate.
- **[What translation costs](cost.md).** See how context changes the number of tokens.
- **[`settings` reference](config-file.md#settings).** Every setting the config file can hold.
