# Gender, plurals and other variants

Many strings need more than one form: they count something, talk about a person, or exist in several
versions. Write each kind the way this page shows, and every language can be correct.

The `plural`, `select` and declared arguments in this page need
[ICU MessageFormat](file-formats.md#icu-messageformat). In an i18next project, write plurals as
[separate keys](file-formats.md#i18next-plurals). The other rules hold for both formats.

## Choose the tool

| What changes                       | Example                     | Use                                                                   |
| ---------------------------------- | --------------------------- | --------------------------------------------------------------------- |
| A number                           | 1 coin, 3 coins             | A `plural` block                                                      |
| A rank                             | 1st, 2nd, 3rd               | A `selectordinal` block                                               |
| Words in the source text           | she, he, they               | A `select` block                                                      |
| Words only in other languages      | Spanish _listo_ or _lista_  | A [declared argument](#declare-what-the-source-text-does-not-show)    |
| The app picks one of several texts | Ten ways to say hello       | [One string for each text](#write-each-alternative-as-its-own-string) |
| The app joins several texts        | A news story in three parts | [One string for each paragraph](#join-whole-paragraphs-only)          |

## Write complete sentences

Never build a sentence from strings that are translated separately. Word order differs between languages.
Write one string:

```json
{ "joined": "{name} joined {team}." }
```

Do not write a string `joined the team` and add the name in code.

## Put whole phrases in each case

Each case of a block must read as a complete text:

```text
{gender, select, female {She is hiring.} male {He is hiring.} other {They are hiring.}}
```

Do not write `{gender, select, female {She is} male {He is} other {They are}} hiring.` With whole
sentences, each language can change every word it needs to change.

## Write numbers and ranks as blocks

If the source text changes with a number, write the block in the source text:

```json
{
  "coins": "{count, plural, one {# coin} other {# coins}}",
  "place": "You finished {place, selectordinal, one {#st} two {#nd} few {#rd} other {#th}}."
}
```

Each translation gets the cases of its own language. Polish has `one`, `few`, `many` and `other` for
`coins`, and Spanish has only `other` for `place`. The editor and the LLM both see which cases a language
needs.

A `select` block is different. Every translation keeps the cases of the source text, unless you declare
its argument.

## Declare what the source text does not show

The sentence "Ready to go, {name}?" does not show the player's gender. In Spanish it is _¿Lista?_ for a
woman and _¿Listo?_ for a man. A translator can use the gender only if your game passes it. Declare the
argument in `quaso.config.json`:

```json
"arguments": [
  {
    "name": "playerGender",
    "cases": ["female", "male"],
    "description": "The gender of the player. other: nonbinary, or not chosen.",
    "files": ["quests.json"],
    "keys": ["intro.*"]
  }
]
```

The source text stays the same. Each translation uses the argument only if it needs to:

| Language | Translation of "Ready to go, {name}?"                                                                    |
| -------- | -------------------------------------------------------------------------------------------------------- |
| Spanish  | `{playerGender, select, female {¿Lista, {name}?} male {¿Listo, {name}?} other {¿Todo a punto, {name}?}}` |
| German   | `Bereit, {name}?`                                                                                        |

Follow these rules:

- The `other` case is required in every block. It is the text for each value that is not in the list.
  Say in `description` what it stands for.
- Every case needs all the placeholders of the source text.
- Pass the argument to every string in `files` and `keys`, from one place in your code.
- Use `exclude` for files that your game shows without formatting, such as a store page. Players would
  see the block as text there.

See [`arguments`](config-file.md#arguments) for every field.

## Write each alternative as its own string

When the game picks one text by chance, write a list:

```json
{
  "greetings": ["Welcome back!", "There you are!", "The bakery missed you."]
}
```

Each text is translated on its own. Say in the [file's context](context-files.md) that these are
alternatives, so that the LLM keeps them different. Do not use a `select` block here: it chooses by a
value that your game passes.

## Join whole paragraphs only

If your game builds a news story from an opening, a detail and an ending, make each part a complete
paragraph. Say in the context what comes before and after it, such as:

```text
One paragraph of a news story. It follows the opening paragraph. No headline.
```

If two paragraphs differ in one phrase only, write one text with a `select` block.

## Watch the words you insert

In "Proud to be the new {jobTitle}!", other words can depend on the job title. Spanish needs _el nuevo_ or
_la nueva_. You have two choices:

- Declare a second argument, such as `jobTitleGender`, and pass it with the title.
- Write one string for each job title.

## Tell the LLM how to write "other"

The LLM gets the cases and the description of each declared argument. Add a rule for each language in
which the neutral form is a choice:

```json
"languages": {
  "es": { "instructions": "In the case other, choose words that show no gender. Do not use the ending -e or @." }
}
```

This field goes into [`settings`](config-file.md#settings).

## See it in a game

[Quaso Quest](../examples/demo-game/README.md) is a small game with these rules at work. Choose a
character and pronouns, then compare the French and the Spanish newspaper. The game shows the ICU message
behind each text.

## Next steps

- **[Quality checks](checks.md).** What Quaso refuses, such as a missing case or placeholder.
- **[Translate and review](website.md#plurals-and-other-cases).** How translators fill in the cases.
- **[Move from i18next to ICU](move-to-icu.md).** Convert a project without translating it again.
