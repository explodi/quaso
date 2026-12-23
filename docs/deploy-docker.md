# Deploy with Docker Compose

Quaso runs on your own Linux server with one downloaded file and one setting. Docker Compose starts the
Quaso server and Caddy, which gets the HTTPS certificate for your domain and keeps it valid.

**Anyone who can open the address can read your source text and translations.** Only people you approve
can change them. For text that must stay secret, [use the CLI only](quickstart.md).

## Before you start

You need three things:

- A 64-bit Linux server with Docker Engine and its Compose plugin, and at least 512 MB of free memory.
- A domain name whose DNS record points at the server, such as `translate.example.com`.
- Ports 80 and 443 open to the internet. Caddy needs both for the certificate.

If another web server already uses these ports, follow
[Deploy anywhere else](deploy-anywhere.md#run-the-container-behind-a-proxy) instead.

## Deploy

Replace `translate.example.com` with your domain, then run these commands on the server:

```sh
mkdir quaso && cd quaso
curl -fsSLO https://raw.githubusercontent.com/explodi/quaso/main/deploy/compose.yaml
echo "QUASO_DOMAIN=translate.example.com" > .env
docker compose up -d
```

The server makes a setup key and writes it to its log. Read it there:

```sh
docker compose logs quaso
```

Look for the line that contains `Setup required`:

```text
Setup required: open https://translate.example.com/setup and enter this setup key: OrAHQ4SLiw-…
```

## Create your account

Open the address from the log and enter the setup key. Name the project, choose the language of your
source files, and create your administrator account. The setup key stops working after this step.

Anyone who has the setup key can claim an empty server, so do this step right after you deploy.

## Connect your game

Follow [Translate with your team](quickstart-team.md). That guide adds your LLM key, uploads your source
text, and downloads the first translations.

## Update

Download the newest version and start it:

```sh
docker compose pull
docker compose up -d
```

The server updates its database when it starts, and saves a copy of the old one first. To choose the
version yourself, add a line such as `QUASO_IMAGE=explodi/quaso:1.0.120` to the `.env` file. See
[Upgrade and monitor an instance](operations.md) for the way back to an earlier version.

## Keep your data

Docker keeps the database, the files and the hourly backups in a volume named `quaso_quaso-data`. The
first part of the name is your folder's name, so do not rename the folder.

**`docker compose down -v` deletes your data.** Use `docker compose down` without `-v`.

The hourly backups are on the same disk as the database. Copy one to another machine from time to time:
see [Back up, restore and move](backups.md).

## Change a setting

Add settings to the `.env` file, one for each line, then run `docker compose up -d` again. The
`docker compose restart` command does not read a changed file. See
[Server settings](configuration.md) for the list.

## Fix a failed start

Start with the state of both containers and the last lines of their logs:

```sh
docker compose ps
docker compose logs --tail 50
```

- **The page does not open, or the browser warns about the certificate.** Check that the domain points
  at this server and that ports 80 and 443 are open. An IPv6 record (AAAA) must point at it too.
- **The log says "Quaso can't start, because of its settings".** The next lines name each setting and
  what is wrong with it.
- **You need another setup key.** Add `SETUP_KEY` with at least 16 characters to the `.env` file, and
  run `docker compose up -d`.

See [Fix common problems](troubleshooting.md#server) for other messages.

## Next steps

- **[Translate with your team](quickstart-team.md).** Upload your game's text and download translations.
- **[Back up, restore and move](backups.md).** Keep a copy on another machine.
- **[Manage people and API keys](manage-team.md).** Invite translators.
- **[Security and privacy](security.md).** What anyone can read, and how to protect the server.
