# Questions and answers

Quaso translates games and apps with a large language model (LLM), and people proofread when it suits
them. These are the questions people ask before they start.

## Your text

### Is my text public?

With the CLI only, no. **With a server, yes:** anyone who can open the address can read your source text
and translations without an account. Quaso has no private mode. See
[Security and privacy](security.md#what-anyone-can-read).

### Where does my text go?

To the LLM provider whose key you use, Google or Anthropic, and to nobody else. The free tier of the
Gemini API has different rules from the paid one: see
[Where your text goes](security.md#where-your-text-goes).

### Do I own the translations?

Quaso claims no rights to them. Check the terms of your LLM provider for its own rules.

## Your game

### Does my game need Quaso when it runs?

No. Quaso writes ordinary files into your repository. Your game loads them as before, and never connects
to Quaso.

### Which formats does Quaso read?

JSON files with i18next v4 or ICU MessageFormat strings, and Markdown documents. It does not read PO,
XLIFF, CSV, YAML, or the string tables of Unity, Unreal Engine and Godot. See
[Set up your framework](frameworks.md).

### Can I use it for an app that is not a game?

Yes. Everything works the same. Describe your app in the [`settings` field](config-file.md#settings), so
the LLM knows what it translates.

### Can one server hold two games?

No. Each server holds one project. Run a second server for a second game.

## Translations

### Can I ship without proofreading?

Yes, that is how Quaso works by default. Translations from the LLM that pass the
[quality checks](checks.md) are ready to ship, and the next build brings the fixes people make. If a
release must wait for proofreading, add `green` to [the status check](concepts.md#choose-your-release-rules).

### Can I keep the translations I have?

Yes. Without a server, Quaso keeps the values that are already in your files. With a server, send them
with `npx quaso import`. From Crowdin, follow [Migrate from Crowdin](migrate-from-crowdin.md).

### Will Quaso replace what I wrote?

Quaso keeps a translation you wrote until its source text changes. Then it translates the new text.
Without a server, the `--retranslate` option also replaces your text. On a server, a proofread translation
comes back if the old source text comes back.

### Which model should I use?

Start with the default: `gemini-flash-latest` with a Gemini key, or `claude-haiku-5-5` with only a Claude
key. If the result is not good enough, [give the LLM context](context-files.md), then try a larger model.

### Can I use OpenAI or a model on my own computer?

No. Quaso works with Google Gemini and Anthropic Claude only.

### Can people translate without an LLM?

Yes, on a server. Leave out the LLM key, and translate every string by hand on the website.

## Cost and versions

### What does it cost?

Quaso is free. You pay your LLM provider, and your host if you run a server. See [What translation costs](cost.md).

### Can I use it for a commercial game?

Yes. Quaso has the [MIT license](../LICENSE), which allows commercial use. Your game's files are yours.

### How are versions numbered?

A version such as 1.0.120 has a major number, a minor number, and a number that grows with each change.
The CLI, the Docker image and the website use the same numbers. Take the newest one. To stay on one
version, see [Choose the version](operations.md#choose-the-version).

### Does it run on Windows?

The CLI runs on Node.js, and the guides show the commands for PowerShell. **It has not been tested on
Windows yet**, so please report what does not work.

## Next steps

- **[Translate your first language](quickstart.md).** Five minutes, with no server.
- **[Choose how to run Quaso](choose-how-to-run.md).** The CLI, Cloudflare, or your own server.
- **[Fix common problems](troubleshooting.md).** Messages and what to do.
