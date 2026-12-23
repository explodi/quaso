# Quaso documentation

Quaso translates your game's text with a large language model (LLM) and keeps every translation in
your repository. Ship every language today, and proofread tomorrow. It reads i18next JSON, ICU
MessageFormat and Markdown files.

Translate a project from your terminal, with no server:

```sh
npm install --save-dev @quaso-i18n/cli
npx quaso init --languages de,fr,ja
export GEMINI_API_KEY="your Gemini API key"
npx quaso translate
```

You need Node.js 22.13 or later and an API key for Google Gemini or Anthropic Claude. The
[quickstart](quickstart.md) explains each step and shows the commands for Windows.

## Choose your path

Start with the page that matches your need:

| Need                                                  | Start here                                      |
| ----------------------------------------------------- | ----------------------------------------------- |
| Translate from your terminal or CI, with no server    | [Translate your first language](quickstart.md)  |
| Let people proofread and suggest changes on a website | [Deploy on Cloudflare](deploy-cloudflare.md)    |
| Host that website on your own server                  | [Deploy with Docker Compose](deploy-docker.md)  |
| Host that website on another platform                 | [Deploy anywhere else](deploy-anywhere.md)      |
| Connect your game to a Quaso server that already runs | [Translate with your team](quickstart-team.md)  |
| Compare the options first                             | [Choose how to run Quaso](choose-how-to-run.md) |

## Set up your project

These guides cover the next steps for your game:

- **[Set up your framework](frameworks.md).** The command and the settings for i18next, next-intl,
  react-intl and others.
- **[Translate in CI](ci.md).** Workflows that translate each change and check each release.
- **[Give the LLM context](context-files.md).** Better translations from a few lines about your game.
- **[Write gender, plurals and other variants](variants.md).** Strings that change with a number or a
  person.
- **[Migrate from Crowdin](migrate-from-crowdin.md).** Bring your translations and your settings.

## Look something up

The reference pages list every command, field and setting:

- **[CLI reference](cli.md).** Commands, options and exit codes.
- **[Config file](config-file.md).** Every field of `quaso.config.json`.
- **[Quality checks](checks.md).** What each check means and how to fix a string.
- **[Server settings](configuration.md).** Environment variables and the **Settings** page.
- **[HTTP API](api.md).** Requests for your own tools.

## Get help

See [Fix common problems](troubleshooting.md) when a command prints an error, and
[Questions and answers](faq.md) for what Quaso can do. To report a problem, open an issue on
[GitHub](https://github.com/explodi/quaso/issues).

## Use Quaso with an AI agent

To get every command, option and exit code as data, run this command:

```sh
npx quaso help --json
```

Every command also takes the `--json` option and prints one JSON document. The documentation website
has an `llms.txt` file that lists every page as Markdown.
