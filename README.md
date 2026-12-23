<p align="center">
  <img src="packages/design-system/src/assets/quaso-cat.svg" width="256" height="208" alt="Quaso, a gray cat tucked into a croissant" />
</p>

# Quaso

**Ship every language today. Proofread tomorrow.**

Quaso translates your game's text with Google Gemini or Anthropic Claude, checks every answer, and writes
the files your game already loads. Run it from the command line, or host the website when people want to
proofread. It is free, open source, and reads i18next JSON, ICU MessageFormat and Markdown.

## Translate your game

In your game's repository, with Node.js 22.13 or later and an API key for
[Gemini](https://aistudio.google.com/apikey) or [Claude](https://platform.claude.com/settings/keys):

```sh
npm install --save-dev @quaso-i18n/cli
npx quaso init --languages de,fr,ja
export GEMINI_API_KEY="your key"    # or ANTHROPIC_API_KEY
npx quaso translate
```

The `init` command finds your English files, in folders such as `src/locales/en`. The `translate` command
writes the other languages beside them:

```text
Translating 9 strings with gemini-flash-latest (de, fr, ja)…
  created  src/locales/de/common.json
  created  src/locales/fr/common.json
  created  src/locales/ja/common.json
9 translated (3,771 tokens).
Wrote 3 files, 0 unchanged.
```

Commit the files and ship. Next time, Quaso translates only what is new or changed. To count the strings
and tokens first, run `npx quaso translate --dry-run`. The [quickstart](docs/quickstart.md) explains each
step.

## Choose your path

| Need                                                  | Start here                                           |
| ----------------------------------------------------- | ---------------------------------------------------- |
| Translate from your terminal or CI, with no server    | [Quickstart](docs/quickstart.md)                     |
| A website for your team, with no server to look after | [Deploy on Cloudflare](docs/deploy-cloudflare.md)    |
| The same website on your own server                   | [Deploy with Docker Compose](docs/deploy-docker.md)  |
| The same website on another platform                  | [Deploy anywhere else](docs/deploy-anywhere.md)      |
| Translations you already have in Crowdin              | [Migrate from Crowdin](docs/migrate-from-crowdin.md) |

**Anyone who can open the website can read your text.** To keep it private, use the command line only.

## Proofread when it suits you

![Quaso's editor, with a French game string, its description and its English translation](site/public/screenshots/editor-en.webp)

On the website, your team corrects translations and players suggest better ones. The LLM leaves a
proofread translation alone until its source text changes. The next build brings the fixes, and your
game never connects to Quaso.

## Learn more

- [Documentation](docs/README.md): guides, reference pages and answers.
- [Quaso Quest](examples/demo-game/README.md): a small game to play and translate.
- [Changelog](CHANGELOG.md): what changed for people who use or host Quaso.
- [Contributing](CONTRIBUTING.md): start Quaso from source with sample data.

## License

[MIT](LICENSE). You pay only your LLM provider, and your host if you run the website.
