# Translate your first language

Quaso reads your source files, asks a large language model (LLM) for the translations, checks them,
and writes the files your game loads. This page takes about five minutes and needs no server.

You need Node.js 26, the current LTS version, and an API key from
[Google Gemini](https://aistudio.google.com/apikey) or
[Anthropic Claude](https://platform.claude.com/settings/keys).

## Install the CLI

Run this command in your game's repository:

```sh
npm install --save-dev @quaso-i18n/cli
```

## Create the config file

Name the languages you want. The command finds your English files and writes `quaso.config.json`:

```sh
npx quaso init --languages de,fr,ja
```

Check the source files in the output:

```text
  Source language: en
  Languages:       de, fr, ja
  Source files:    src/locales/en/**/*.json (1 file found)
  Translations:    src/locales/{lang}/{path}
```

If Quaso finds no files, say where they are. The `{source}` part stands for the source language:

```sh
npx quaso init --languages de,fr,ja --files "game/text/{source}/**/*.json"
```

For another source language, add an option such as `--source fr`. See
[Set up your framework](frameworks.md) for the usual folders, and for ICU MessageFormat.

## Set your API key

Set the key in the terminal you use for the next steps. Keep it out of Git.

<!-- tabs -->

### macOS and Linux

Use `export` in Bash or Zsh:

```sh
export GEMINI_API_KEY="your Gemini API key"
```

### Windows PowerShell

Use an `$env:` variable:

```powershell
$env:GEMINI_API_KEY = "your Gemini API key"
```

<!-- /tabs -->

For Claude, set the `ANTHROPIC_API_KEY` variable instead. **On the free tier of the Gemini API, Google can
use your text to improve its products.** Use a paid key for text you want to keep private.

## See the size of the run

Count the strings before you spend any tokens:

```sh
npx quaso translate --dry-run
```

The command sends nothing to the LLM and needs no key:

```text
Dry run: nothing was translated.
  de  3 strings  5 words
  fr  3 strings  5 words
  ja  3 strings  5 words

9 strings (15 words) in 3 requests: about 3,377 input and 174 output tokens.
...
```

## Translate

Run the same command without the option:

```sh
npx quaso translate
```

Quaso writes one file for each language, beside your English file:

```text
Translating 9 strings with gemini-flash-latest (de, fr, ja)…
  created  src/locales/de/common.json
  created  src/locales/fr/common.json
  created  src/locales/ja/common.json
9 translated (3,771 tokens).
Wrote 3 files, 0 unchanged.
```

Open your game in one of the new languages.

## Commit the result

Commit the translations with `quaso.config.json`, `quaso.lock.json` and the changes to
`package.json`. The lock file records the source text that each translation was made for. After you
change your English text, run `npx quaso translate` again: it translates only what is new or changed.

## Next steps

- **[Give the LLM context](context-files.md).** Better translations from a few lines about your game.
- **[Translate in CI](ci.md).** Translate each change, and check each release.
- **[Use Quaso without a server](translate-with-the-cli.md).** Settings, your own changes, and limits.
- **[Choose how to run Quaso](choose-how-to-run.md).** Add a website when people want to proofread.
