# Security and privacy

Quaso sends your text to one place, the large language model (LLM) provider whose key you enter. If you
run a server, it is a public website for your translations. This page covers what others can read, where
your text goes, and how to protect a server.

## What anyone can read

With the CLI only, nobody can read your text except your LLM provider and the people who can open your
repository.

**With a server, anyone who can open its address can read these without an account:**

- The source text, its keys, descriptions and file names.
- Every translation, every suggestion, and the history of each string.
- The comments on strings, and the glossary with its notes.
- The activity list, with the display names of the people who made changes.
- The [top proofreaders](api.md#read-progress) on the home page, with their display names and counts.

Choose a display name you are comfortable sharing in **Account**.

Quaso has no private mode. Email addresses, API keys, settings and backups are for signed-in people with
the right role only. The server asks search engines to leave out its data addresses, but it does not
block anyone.

To keep text private before a release, use the [CLI only](quickstart.md), or put the server on a private
network or behind a proxy that asks for a login. The CLI cannot log in to such a
proxy, so run it inside the private network.

## Where your text goes

- **To your LLM provider**: the strings to translate, with their descriptions, context, glossary terms
  and nearby translations. Only Google or Anthropic gets them, whichever model you choose.
- **To your email provider**, if you set one up: the addresses and texts of sign-in and password emails.
- **Nowhere else.** Quaso sends no usage data to its authors.

**On the free tier of the Gemini API, Google uses your text to improve its products, and its reviewers can
read it.** Google makes an exception for the European Economic Area, Switzerland and the United Kingdom. For
private text, use a paid key. See the
[Gemini API terms](https://ai.google.dev/gemini-api/terms) for the details.

## Keep keys safe

| Key                            | Where it lives                                   | If someone gets it                                 |
| ------------------------------ | ------------------------------------------------ | -------------------------------------------------- |
| LLM key for the CLI            | An environment variable on your computer or CI   | They spend your tokens. Replace it at the provider |
| LLM and email keys on a server | The server's database, not encrypted             | The same                                           |
| Quaso API key                  | An environment variable; the server keeps a hash | They act with your role. Revoke it                 |
| Setup key                      | The server's log, or your `SETUP_KEY`            | They can claim a server that has no administrator  |

Never commit a key. In CI, use the secrets of your CI service. Give a job that only downloads a key with
the **Read** scope. See [Manage people and API keys](manage-team.md) for scopes and roles.

## Protect a server

Check these points when you put a server on the internet:

1. Use HTTPS. Without it, passwords travel as plain text. Docker Compose and Cloudflare handle it.
2. Create the administrator right after the first start.
3. Set `TRUST_PROXY` only when a proxy is in front of the server. Otherwise, visitors can choose the
   address that Quaso counts sign-in attempts by.
4. Give few people the administrator role.
5. Update when a new version comes out: only the newest version gets fixes.
6. Keep a backup on another machine, and keep it private. It holds accounts and password hashes.
7. Never set `QUASO_DEV` on a public server: it lets anyone sign in.

Quaso limits sign-in attempts for each address and for each account. It keeps only hashes (one-way codes) of passwords
and API keys, and refuses changes that another website tries to make through your browser.

## Use the CLI on a repository you do not know

The CLI protects your keys and files from a repository with bad intentions:

- It sends your Quaso API key only to the server in your `QUASO_HOSTNAME` variable, never to one that the
  repository names.
- It does not follow redirects, so a server cannot pass your key on.
- It writes only inside the project folder, and does not follow symbolic links.
- It never starts another program.

A repository can still choose which text goes to your LLM provider, and so spend your tokens. Run
`npx quaso translate --dry-run` first.

## Report a problem

Report a security problem in private, not in a public issue. The
[security policy](../SECURITY.md) says how.

## Next steps

- **[Choose how to run Quaso](choose-how-to-run.md).** Compare the options before you upload text.
- **[Manage people and API keys](manage-team.md).** Roles, invites and scopes.
- **[Back up, restore and move](backups.md).** What a backup holds, and where to keep it.
- **[Server settings](configuration.md).** Every setting of a server.
