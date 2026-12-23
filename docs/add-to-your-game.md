# Connect your repository to a server

Your game's repository and your Quaso server stay in step through four commands: `upload`, `translate`,
`download` and `status`. This page explains which files go up, where the translations come back, and
what happens to edits in your repository.

To connect a repository for the first time, follow [Translate with your team](quickstart-team.md). If
your translations are in Crowdin, start with [Migrate from Crowdin](migrate-from-crowdin.md).

## Use the everyday loop

After you change your source text, run:

```sh
npx quaso upload --wait
npx quaso download
```

The first command sends your source files and waits for the new translations. The second one writes them
into your repository. To see what each command would change first, add `--dry-run`.

A server translates new strings after an upload when it has an LLM key. If you turned that setting off,
run `npx quaso translate` between the two commands.

## Choose the files

The `files` field of `quaso.config.json` says where your source files are and where translations go:

```json
{
  "sourceLanguage": "en",
  "languages": ["de", "pl", "zh-Hans"],
  "languageMapping": { "zh-Hans": "zh-CN" },
  "files": [
    {
      "source": "src/locales/en/**/*.json",
      "translation": "src/locales/{lang}/{path}",
      "exclude": ["src/locales/en/debug/**"]
    }
  ]
}
```

With this file, `src/locales/en/ui/menu.json` becomes `src/locales/pl/ui/menu.json` for Polish. The
`languageMapping` field writes Simplified Chinese to the folder `zh-CN`, if your game uses that name.

An upload hides files that are no longer in your repository. **Their translations stay on the server and
come back with the file.** To upload one file and leave the others alone, use
`npx quaso upload --file menu.json`.

See [`quaso.config.json` reference](config-file.md) for every field.

## Rename a key

When you rename a key and keep its text, the upload suggests the command that moves its translations:

```text
Possible renames (a removed key and an added key with the same English):
  src/locales/en/common.json › saved → gameSaved
    quaso upload --rename common.json:saved=gameSaved
```

Run the command with `npx` to keep the translations and their history.

## Describe a string

A description tells translators and the LLM where a string appears. Write descriptions in a file next to
the source file, with the same keys. For `common.json`, use `common.descriptions.json`:

```json
{
  "menu": { "play": "The button on the title screen. One word." }
}
```

The upload sends the descriptions. The game does not need this file, and Quaso does not translate it.
You can also keep descriptions in the source file: see
[`descriptionSuffix`](config-file.md#descriptionsuffix).

## Protect edits in your repository

A download never replaces a translation that someone changed in your repository since the last download.
It keeps the file, lists the string as `local edit`, and ends with exit code 6. Send the edited file to
the server, then download again:

```sh
npx quaso import --as green --language de --file src/locales/de/common.json
npx quaso download
```

Use `--as blue` if a person checked the whole file: **it marks every translation in the file as
proofread.** A translation that is already proofread on the server stays, unless you add `--overwrite`.

To drop your edits instead, use `npx quaso download --overwrite-local`.

The CLI keeps a record of each download in the `.quaso` folder. Add `.quaso/` to `.gitignore`.

## Keep a language in the repository

If a person writes one language in the repository and not on the website, name it in the config file:

```json
"translationsInRepository": ["es"]
```

Each upload then sends the Spanish files as proofread translations. **They replace the values on the
server.**

## Next steps

- **[Translate in CI](ci.md).** Run the loop after each change.
- **[CLI reference](cli.md).** Every command, option and exit code.
- **[Give the LLM context](context-files.md).** Describe whole files and folders.
