# Server settings

A Quaso server reads environment variables when it starts, and keeps every other setting in its database.
This page lists the variables first, and then the **Settings** page. The CLI has its own
[variables](cli.md) and its [config file](config-file.md).

## Set a variable

With Docker Compose, write variables in the `.env` file beside `compose.yaml`, one for each line. Then run
`docker compose up -d`: the `docker compose restart` command does not read a changed file. On another host,
set them where the host keeps environment variables.

The server also reads a `.env` file in its working folder. A variable in the environment wins over the
file. An empty value counts as not set. On and off settings take `true` or `false`, `1` or `0`, `yes` or
`no`, and `on` or `off`.

When a value is wrong, the server does not start, and its log lists every problem at once. The
[`.env.example` file](../deploy/.env.example) holds every variable with a comment.

On Cloudflare, the deployment sets the variables that the server needs. To set another one, see
[Server settings](cloudflare-reference.md#server-settings).

## Address and network

| Variable       | Default                                                | Meaning                                                                                                        |
| -------------- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `QUASO_DOMAIN` | Not set                                                | The domain for Docker Compose, such as `translate.example.com`. The supplied `compose.yaml` needs it           |
| `PUBLIC_URL`   | `https://<QUASO_DOMAIN>`, or `http://localhost:<PORT>` | The address people open, without a path. Quaso uses it in emails and for sign-in                               |
| `TRUST_PROXY`  | `false`; `true` in the supplied `compose.yaml`         | Where a proxy writes the visitor's address: `true` for the last entry of `X-Forwarded-For`, or a header's name |
| `PORT`         | `8000`                                                 | The port the server listens on                                                                                 |
| `CORS_ORIGINS` | Not set                                                | Other websites that may call the API for a signed-in person, separated by commas. Most servers do not need it  |

You need no `PUBLIC_URL` at `http://localhost:8000`, an IP address, a one-word name, or a name that ends
in `.local`, `.lan`, `.internal` or `.home.arpa`. Any other name needs it, and so does HTTPS. A server
that gets a request for a name it does not know refuses it.

Set `TRUST_PROXY` only behind a proxy. For a proxy with a header of its own, use the header's name, such
as `Fly-Client-IP` or `X-Real-IP`.

## Setup and sign-in

| Variable                                     | Default                          | Meaning                                                                   |
| -------------------------------------------- | -------------------------------- | ------------------------------------------------------------------------- |
| `SETUP_KEY`                                  | The server makes one and logs it | The key that the setup page asks for, at least 16 characters              |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`   | Not set                          | A sign-in button for GitHub. Set both                                     |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | Not set                          | A sign-in button for Discord. Set both                                    |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Not set                          | A Cloudflare Turnstile check on the sign-up and volunteer forms. Set both |

When you create the app at GitHub or Discord, enter this address as its callback:
`https://translate.example.com/auth/github/callback`, or the same with `discord`.

The setup key stops working after someone creates the administrator. The server never logs a key that you
set yourself.

## Storage and logs

| Variable           | Default                                | Meaning                                                                          |
| ------------------ | -------------------------------------- | -------------------------------------------------------------------------------- |
| `DATA_DIR`         | `/data`                                | The folder for the database, the files and the backups                           |
| `LOG_LEVEL`        | `info`                                 | The lowest level to log: `debug`, `info`, `warn` or `error`                      |
| `WEB_DIR`          | The website that comes with the server | Another folder with a built website                                              |
| `QUASO_DEV`        | `false`                                | A server for development, where anyone can sign in. **Never use it in public**   |
| `QUASO_CLOUDFLARE` | `false`                                | Storage on Cloudflare. The Cloudflare deployment sets it; leave it out elsewhere |

One more variable belongs to `compose.yaml` and not to the server. Set `QUASO_IMAGE` to choose the version
to run, such as `explodi/quaso:1.0.120`.

## AI translation

An administrator changes these in **Settings → AI translation**. The server does not read LLM keys from
its environment.

| Setting                                            | Default               | Meaning                                                                                |
| -------------------------------------------------- | --------------------- | -------------------------------------------------------------------------------------- |
| Gemini key, Anthropic Claude key                   | Not set               | Enter one or both. Quaso never shows a saved key again                                 |
| **Model**                                          | `gemini-flash-latest` | The model for jobs. If your first key is for Claude, the default is `claude-haiku-5-5` |
| **Model for editor suggestions**                   | The project model     | A faster model for the suggestions beside the editor                                   |
| **Requests in parallel**                           | 4                     | How many requests run at the same time, from 1 to 64                                   |
| **Monthly token budget**                           | No limit              | Jobs stop when the project has used this many tokens in a month                        |
| **Automatically translate on upload**              | On                    | Translate new and changed strings after each upload                                    |
| **Update outdated translations**                   | On                    | Also translate strings whose source text changed, proofread ones too                   |
| **Reuse translations of identical source strings** | Off                   | Copy a translation of the same text instead of asking the LLM                          |
| **Automatically compare translation meaning**      | Off                   | Ask a model to look for changes in meaning, and mark what it finds                     |

Each model uses the key of its own provider. When a request fails, Quaso does not switch to the other
provider. A change applies to the next request, without a restart.

The page also has your instructions for the LLM, the prompt, the reference languages and the Gemini
safety level. A repository can keep these settings in its config file: see
[the `settings` field](config-file.md#settings). An upload then stores them over the values on the
website.

## Email delivery

Without email, everything works except emails: an administrator creates password reset links on the
**Team** page. To send email, go to **Settings → Email delivery**, choose Resend, Postmark or Cloudflare,
and enter the sender address and the API key. Cloudflare also needs your account ID.

Your provider must accept your domain as a sender. Send a test message to yourself, and check that it
arrives.

## History and retention

An administrator sets these in **Settings → History & retention**:

| Setting                   | Default | Meaning                                                                        |
| ------------------------- | ------- | ------------------------------------------------------------------------------ |
| **File history days**     | 90      | How long Quaso keeps replaced versions of the published files, from 0 to 36500 |
| **Backup retention days** | 30      | How long Quaso keeps automatic backups, from 1 to 36500                        |

A change applies at the next backup or cleanup. See
[Know the automatic backups](backups.md#know-the-automatic-backups) for when Quaso makes them.

## Language requests

**Settings → Language requests** lets members ask for a language and vote for it. It is off by default.
When you turn it off, Quaso hides the board and keeps the requests and votes.

## See also

- **[Config file](config-file.md).** The settings that live in your repository.
- **[Deploy with Docker Compose](deploy-docker.md).** Where the `.env` file goes.
- **[Security and privacy](security.md).** Which settings protect a public server.
