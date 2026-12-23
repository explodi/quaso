# Translate with your team

Connect your game to a Quaso server, translate it, correct one string on the website, and download the
result. You need a running server and its administrator account: see
[Deploy on Cloudflare](deploy-cloudflare.md), [Deploy with Docker Compose](deploy-docker.md) or
[Deploy anywhere else](deploy-anywhere.md).

To try a server without your own game, run [Quaso Quest](../examples/demo-game/README.md) on your
computer. It needs Docker, and a test translator takes the place of the LLM.

## Add your LLM key

On the website, sign in as the administrator and go to **Settings → AI translation**. Enter a key for
Google Gemini or Anthropic Claude and save it. The large language model (LLM) then translates each
upload. You can also skip this step and translate by hand.

**If your repository already has translations, import them before you save a key.** Otherwise the first
upload pays the LLM to translate every string again: see
[Move to a server later](translate-with-the-cli.md#move-to-a-server-later).

## Create an API key

The CLI needs a key of its own. Go to **Account → API keys**, enter a name, choose the **Upload**
scope, and choose **Create API key**. Copy the key: Quaso shows it only once.

## Connect your repository

Install the CLI in your game's repository. You need Node.js 26, the current LTS version:

```sh
npm install --save-dev @quaso-i18n/cli
```

Set the address of your server and the key:

<!-- tabs -->

### macOS and Linux

Use `export` in Bash or Zsh:

```sh
export QUASO_HOSTNAME="translate.example.com"
export QUASO_API_KEY="qso_your_key"
```

### Windows PowerShell

Use `$env:` variables:

```powershell
$env:QUASO_HOSTNAME = "translate.example.com"
$env:QUASO_API_KEY = "qso_your_key"
```

<!-- /tabs -->

Then create the config file, unless you already have one:

```sh
npx quaso init --languages de,fr,ja
```

The command finds your source files and turns on ICU MessageFormat when they use it. The first upload
sends these settings to the server. See [Set up your framework](frameworks.md) if it finds no files.

## Upload and translate

See what an upload would send, then upload and wait for the translations:

```sh
npx quaso upload --dry-run
npx quaso upload --wait
```

The end of the output shows how many strings were translated:

```text
1 file uploaded (revision 10).

Translation job 1 done: 9 translated (3,766 tokens).
```

These translations are **green**: the LLM wrote them, and they are ready to ship. If you had no LLM key
at the first upload, save one and run `npx quaso translate`.

## Correct a translation

Open your server's address, choose a language, and choose **Translate all**. Select a string, change
its translation, and choose **Save**. The string is now **blue**: a person proofread it. The LLM keeps
your text until its source text changes.

![The editor with a French source string, its description, and the English translation](../site/public/screenshots/editor-en.webp)

## Download the translations

Write the translations into your repository:

```sh
npx quaso download
```

The command creates or updates one file for each source file and language. A string without a
translation gets the source text. Commit the translations and `quaso.config.json`, and add `.quaso/` to
your `.gitignore` file. Your game loads the files and never connects to the server.

## Check before a release

Stop a build when a string has no translation, or when its source text has changed since:

```sh
npx quaso status --fail-on untranslated,outdated
```

The command ends with exit code 7 when it finds one. To wait until people have proofread every
string, add `green` to the list.

## Next steps

- **[Translate in CI](ci.md).** Upload and download with each change to your source text.
- **[Manage people and API keys](manage-team.md).** Invite translators and choose what they can do.
- **[Translate and review](website.md).** The editor, suggestions and reviews.
- **[Give the LLM context](context-files.md).** Better translations from a few lines about your game.
- **[How translation works](concepts.md).** What the colors mean, and what a change does.
