# Fix common problems

Quaso says what went wrong and what to do about it. This page lists the messages people see most, with
the cause and the fix. Search it for the words in your message.

The CLI prints errors on standard error and ends with an [exit code](cli.md#exit-codes). To get more
details as data, add the `--json` option to the command.

## Command line

### No LLM API key: GEMINI_API_KEY and ANTHROPIC_API_KEY aren't set

The `quaso translate` command found no key in this terminal. Set one, as the
[quickstart](quickstart.md#set-your-api-key) shows. A variable you set in one terminal does not reach
another, and the CLI does not read `.env` files.

### Gemini refused the key in GEMINI_API_KEY

The key is wrong, or the provider turned it off. Create another key at the address in the message. Quaso
wrote nothing in this run, so your files are as they were.

### Gemini takes no more requests

You reached a limit of your provider's plan. Quaso saved the translations it had finished. Wait, then run
`npx quaso translate` again: it goes on with the strings that are left. The free tier has low limits.

### Gemini refused the request

The model name is probably wrong. Check `--model`, or `settings.llm.model` in `quaso.config.json`.

### No quaso.config.json in this folder or its parent folders

Go to your game's folder, or create the file with `npx quaso init --languages de,fr,ja`.

### No source files for the language en

The `init` command looked in the usual folders and found nothing. Say where your files are:

```sh
npx quaso init --languages de,fr,ja --files "game/text/{source}/**/*.json"
```

If the files are in another language, set it with an option such as `--source fr`.

### Which Quaso instance? QUASO_HOSTNAME isn't set

The `upload`, `download` and `import` commands need a server. Set the `QUASO_HOSTNAME` variable to its
address. Without a server, use `npx quaso translate` and `npx quaso status`.

### QUASO_API_KEY isn't set

The command wants to use a server, because `QUASO_HOSTNAME` is set or `quaso.config.json` has a
`hostname` field. Set the key, or add the `--local` option to translate without the server.

### QUASO_HOSTNAME must use https

The CLI sends an API key over plain HTTP only to your own computer. Put HTTPS in front of the server. For
a server in your home network, you can also use an SSH tunnel: see
[Run it on a home server](deploy-anywhere.md#run-it-on-a-home-server).

### You don't have permission to do that

The key has the wrong scope, or the person who created it has the wrong role. Uploads, imports and
downloads need a key from an administrator. See [API keys](manage-team.md#api-keys).

### Can't reach the server

Check `QUASO_HOSTNAME` for typing mistakes, then open the address in a browser. The CLI tried four times.
On Cloudflare, a sleeping server needs up to a minute to start, and the CLI waits for it.

## Translations

### Strings that failed

The LLM's answer did not pass a [quality check](checks.md), such as a missing placeholder. The command
lists each string with the reason and ends with exit code 6. Strings that already had a translation keep
it. New ones get the source text in your file.

Run `npx quaso translate` again: it tries only these strings. If one fails each time, make the source text
clearer, add a [description](context-files.md), or write the translation yourself.

### A file has a "local edit"

`npx quaso download` found a translation that differs from the last download. It keeps your file and ends
with exit code 6. Choose one of these:

- To keep your text, send that file to the server, and download again:
  `npx quaso import --as green --language de --file src/locales/de/common.json`. If the string is already
  proofread on the server, use `--as blue --overwrite` in place of `--as green`. **This marks every
  translation in the file as proofread.**
- To drop your text, run `npx quaso download --overwrite-local`.

In CI, use the second one: see [Translate in CI](ci.md#translate-with-a-server).

### The LLM changes `{name}`, or players see it

Quaso treats your strings as i18next, but they use ICU MessageFormat. The CLI warns that a file "looks
like ICU MessageFormat". Add this field to `quaso.config.json`:

```json
"settings": { "syntax": { "icu": true } }
```

Then translate the strings again with `npx quaso translate --retranslate`. **This option also replaces
translations that you wrote by hand.**

### An upload translates nothing

On a server, go to **Settings → AI translation** and check three things: a key is saved,
**Automatically translate on upload** is selected, and the monthly token budget is not used up. Then look
at the job on the **Jobs** page. Strings that wait from earlier uploads start with
`npx quaso translate`.

### Quaso replaced a translation I wrote

Its source text changed, or somebody ran a command with the `--retranslate` option. Without a server, get
your text back from Git. With a server, open the string and look at its history. See
[How translation works](concepts.md#when-your-source-text-changes).

### The game shows the source text

Check these causes in order:

1. The string has no translation: run `npx quaso status`.
2. The files in your build are old: run `npx quaso download`, or `npx quaso translate` without a server.
3. The language is not in the `languages` field of `quaso.config.json`.
4. The game loads another folder: compare it with the `translation` field.

## Server

### The setup page refuses the key

Use the key from the newest `Setup required` line in the server's log. If you set `SETUP_KEY`, use that
one: the log does not show it. After five wrong keys, wait 15 minutes. If the page says **Already set
up**, sign in instead.

### This server doesn't know the address you used

Set `PUBLIC_URL` to the address people open, such as `https://translate.example.com`, and start the
server again. With Docker Compose, set `QUASO_DOMAIN`. This check keeps other websites from reading a
server in your private network.

### Refused: this request comes from another site

You opened Quaso at another address than its `PUBLIC_URL`. Use that address, or correct the variable. An
HTTPS proxy in front of the server always needs `PUBLIC_URL`.

### Quaso can't start, because of its settings

The next lines in the log name each variable and what is wrong. Correct them all, then start the server
again. See [Server settings](configuration.md).

### Quaso can't write to /data

The volume belongs to another user. Give user 65532 write access to it. For a folder on the machine:

```sh
sudo chown -R 65532:65532 /path/to/quaso
```

### Another Quaso server is using /data

Two servers have the same volume. Stop one of them. Do not delete the `quaso.lock` file: the lock goes
away when the other server stops, also after a crash.

### The database has a schema version that this version of Quaso does not know

You started an earlier version of Quaso on a database from a later one. Start the later version again, or
see [Go back to an earlier version](operations.md#go-back-to-an-earlier-version).

### Waking up Quaso

On Cloudflare, the server sleeps when nobody uses it. The first page shows this message while it starts,
and then goes on by itself. If it stays for minutes, look at the server's log.

### Everyone hits "Too many requests"

The server counts all visitors as one, because a proxy hides their addresses. Set the
[`TRUST_PROXY`](configuration.md#address-and-network) variable.

### The browser warns about the certificate

With Docker Compose, Caddy gets the certificate when it starts. Check that the domain points at the
server, that ports 80 and 443 are open, and that an IPv6 record points at the same server. Then read the
log:

```sh
docker compose logs --tail 50 caddy
```

## Get more help

Open an issue on [GitHub](https://github.com/explodi/quaso/issues) with the version, the command and the
full message. Remove keys and private text first. The `npx quaso version` command prints the version.

## Next steps

- **[Questions and answers](faq.md).** What Quaso can and cannot do.
- **[CLI reference](cli.md).** Every command and option.
- **[Quality checks](checks.md).** What each check means and how to fix a string.
