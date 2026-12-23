# Quaso CLI

Translate your game from the command line. **Ship every language today, proofread tomorrow.**

Quaso reads your i18next JSON, ICU MessageFormat and Markdown files, asks Gemini or Claude for the
missing translations, checks every answer, and writes the files your game loads. You need no
server. Add one when people want to proofread.

## Start

You need Node.js 26, the current LTS version, and an API key from
[Google AI Studio](https://aistudio.google.com/apikey) or
[Claude](https://platform.claude.com/settings/keys). In your game's repository:

```sh
npm install --save-dev @quaso-i18n/cli
npx quaso init --languages de,fr,ja
export GEMINI_API_KEY="your key"    # or ANTHROPIC_API_KEY
npx quaso translate
```

`init` finds your source files, in folders such as `src/locales/en`, `public/locales/en` or
`locales/en.json`, and writes `quaso.config.json`. `translate` writes the translations beside them,
and `quaso.lock.json`, which records the source text each translation was made for. Commit both
with your translations.

Run `npx quaso translate` again after you change the source text: it translates only what is new or
changed. If the provider stops answering, or you press Ctrl-C, the finished translations are saved
and the next run goes on from there. To see the size of a run first, use `--dry-run`; it needs no
key.

In continuous integration (CI), fail a build that has missing or outdated translations. This needs
no key either:

```sh
npx quaso status --fail-on untranslated,outdated
```

Next: [use Quaso without a server](https://quaso.tubatuba.net/docs/translate-with-the-cli),
and [tell the LLM about your game](https://quaso.tubatuba.net/docs/context-files).

## Work with a team

A [Quaso server](https://quaso.tubatuba.net/docs/choose-how-to-run) is a small program that you run
yourself, where people proofread in the browser. Set its address and an API key, and use the same config file:

```sh
export QUASO_HOSTNAME=translate.example.com
export QUASO_API_KEY="your API key"
npx quaso upload
npx quaso translate
npx quaso download
```

You can run a server [on Cloudflare](https://quaso.tubatuba.net/docs/deploy-cloudflare) or
[with Docker](https://quaso.tubatuba.net/docs/deploy-docker). Anyone who can open a server can
read its text.

## Commands

| Command          | What it does                                                | Needs a server |
| ---------------- | ----------------------------------------------------------- | -------------- |
| `init`           | Finds your source files and writes `quaso.config.json`      | No             |
| `translate`      | Translates what is missing or outdated                      | No             |
| `status`         | Shows progress; `--fail-on` makes it a check for CI         | No             |
| `upload`         | Sends the source files                                      | Yes            |
| `download`       | Writes the translation files                                | Yes            |
| `import`         | Sends translations you already have                         | Yes            |
| `convert-to-icu` | Moves the project from i18next plurals to ICU MessageFormat | Yes            |

`npx quaso <command> --help` lists the options. Every command takes `--json`, for scripts and AI
agents. Keys come only from environment variables.

## Exit codes

| Code | Meaning                                                                |
| ---- | ---------------------------------------------------------------------- |
| 0    | Success                                                                |
| 1    | Unexpected error                                                       |
| 2    | Bad usage or invalid config                                            |
| 3    | Missing or refused API key, or a key without the permission            |
| 4    | Network error, or the server or the LLM provider does not answer       |
| 5    | Invalid source file, such as a JSON syntax error                       |
| 6    | Finished, but some items were refused or failed; the output lists them |
| 7    | A `status --fail-on` condition is met                                  |
| 130  | Stopped with Ctrl-C; finished translations are saved                   |
| 143  | Stopped by the system; finished translations are saved                 |

See the [full CLI reference](https://quaso.tubatuba.net/docs/cli). Quaso is
[open source](https://github.com/explodi/quaso) under the MIT license.
