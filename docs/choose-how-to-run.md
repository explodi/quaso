# Choose how to run Quaso

Quaso runs in two ways: as a command in your terminal, or as a website that your team shares. The
same config file works for both, so you can start with the command and add the website later.

## Compare the options

This table shows what each option needs and costs:

|                           | CLI only                          | Cloudflare                                    | Docker Compose                     | Anywhere else                                |
| ------------------------- | --------------------------------- | --------------------------------------------- | ---------------------------------- | -------------------------------------------- |
| Best for                  | One developer, or a small project | A team that wants no server to look after     | A team with its own server         | A team that already uses a platform          |
| Website to proofread on   | No                                | Yes                                           | Yes                                | Yes                                          |
| You need                  | Node.js                           | A Cloudflare account on the Workers Paid plan | A Linux server and a domain        | A host for one container with a lasting disk |
| Hosting cost              | None                              | About US$6.50 a month for a small team        | Your server                        | Your host                                    |
| Anyone can read your text | No                                | **Yes**                                       | **Yes**                            | **Yes**                                      |
| Set up                    | [Quickstart](quickstart.md)       | [Cloudflare](deploy-cloudflare.md)            | [Docker Compose](deploy-docker.md) | [Other hosts](deploy-anywhere.md)            |

The Cloudflare figure includes the US$5 plan, for a server that is awake eight hours on each
workday. LLM use is extra with every option: see [What translation costs](cost.md).

## Use the CLI only

Choose the CLI when nobody needs a website. The `quaso translate` command writes the translations into
your repository, and the `quaso status` command checks them in CI. People can still correct a
translation: they edit the file in Git, and Quaso keeps the new text until its source text changes.

The CLI alone has no glossary, no history and no review of suggestions.

## Use a server

Choose a server when translators do not use Git, or when players suggest changes. The website also shows
the progress of each language and the history of each string. People work in the browser, and your build downloads the
result. Your game never connects to the server.

**Anyone who can open the server's address can read your text without an account.** Only people you
approve can change it. Do not upload text that must stay secret: use the CLI only.

Each server holds one project. For two games, run two servers.

## Choose a host

Choose Cloudflare unless you already run a server. You have no machine to update, and the server
sleeps when nobody uses it. Quaso keeps its data in a D1 database and its files in R2 storage, both in
your own account.

Choose Docker Compose when you have a Linux server and a domain. One file starts Quaso and gets the
HTTPS certificate.

## Change your mind later

To move from the CLI to a server, upload your source text and import the translations you have. Do this
before you save an LLM key on the server, or the upload translates every string again. Set the
`QUASO_HOSTNAME` and `QUASO_API_KEY` variables first, as
[Translate with your team](quickstart-team.md#connect-your-repository) shows:

```sh
npx quaso upload
npx quaso import --as green
```

To move between two servers, restore a backup: see
[Move to another host](backups.md#move-to-another-host).

## Next steps

- **[Translate your first language](quickstart.md).** Five minutes with the CLI, no server.
- **[Deploy on Cloudflare](deploy-cloudflare.md).** A website for your team in your own account.
- **[Deploy with Docker Compose](deploy-docker.md).** The same website on your own server.
- **[Security and privacy](security.md).** What anyone can read, and where your text goes.
