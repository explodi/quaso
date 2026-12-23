# Back up, restore and move

Quaso makes backups on its own, and an administrator can download one at any time. One backup file
restores into any kind of server, so it is also how you move from one host to another.

## Download a backup

Sign in as an administrator, go to **Settings → Backups**, and choose **Download SQLite backup**. Keep
the file on another machine. The JSON download holds the same data for your own tools.

**A backup holds accounts and password hashes, so keep it private.** It leaves out the API keys of your
LLM and email providers.

## Know the automatic backups

The kind of storage decides when Quaso makes a backup:

| Server                 | When       | Where                           | Kept                                                              |
| ---------------------- | ---------- | ------------------------------- | ----------------------------------------------------------------- |
| Docker and other hosts | Every hour | `/data/store`, on the same disk | All of them for 48 hours, then the newest of each day for 30 days |
| Cloudflare             | 03:00 UTC  | Your R2 bucket                  | 30 days                                                           |

You can change the number of days in **Settings → History & retention**. On Docker and other hosts, the
automatic backups are on the same disk as the database. **Losing that disk loses both**, so download a
backup regularly.

Automatic backups on your own disk also hold the API keys of your LLM and email providers. Protect them
like the server itself.

## Get an earlier backup

On Docker and other hosts, an administrator who is signed in can download the newest automatic backup
from before a time. Open this address in the browser:

```text
https://translate.example.com/api/v1/backup?at=2026-10-02T00:00Z
```

When the server does not start, get the same file on the command line:

```sh
docker compose stop quaso
docker compose run --rm quaso backup --at 2026-10-02T00:00Z /data/backup-20261002.sqlite
docker compose cp quaso:/data/backup-20261002.sqlite backup.sqlite
```

The first copy stays in the volume. The command never replaces a file, so choose another name each time.

For Cloudflare, see [Get a nightly backup](cloudflare-reference.md#get-a-nightly-backup) and
[Go back in time](cloudflare-reference.md#go-back-in-time).

## Restore into Docker Compose

A backup restores only into an empty server. Restore it **before** you open the setup page. A new folder
gives the server a new, empty volume:

```sh
mkdir quaso-restored && cd quaso-restored
curl -fsSLO https://raw.githubusercontent.com/explodi/quaso/main/deploy/compose.yaml
echo "QUASO_DOMAIN=translate.example.com" > .env
cp ../backup.sqlite . && chmod 644 backup.sqlite
docker compose run --rm -v "$PWD/backup.sqlite:/backup.sqlite:ro" quaso restore /backup.sqlite
```

The command says what it restored:

```text
Restored 45 rows in 27 tables. People sign in again: sessions aren't part of backups. Their passwords and API keys keep working.
```

If another server on the same machine uses ports 80 and 443, stop it with `docker compose down` in its
own folder. Then start the restored one and delete the copy of the backup:

```sh
docker compose up -d
rm backup.sqlite
```

Sign in with your existing account, and enter your LLM and email keys again in **Settings**.

## Move to another host

Follow these steps to move between any two hosts:

1. Tell your team to stop editing. Changes after the backup do not move.
2. Download a backup from the old server.
3. Create the new server with the same or a later version. Do not open its setup page.
4. Restore the backup. For Docker Compose, use the commands in the previous section. For Cloudflare, see
   [Restore a backup or move from Docker](cloudflare-reference.md#restore-a-backup-or-move-from-docker).
5. Compare the numbers from `npx quaso status` on both servers, and sign in to the new one.
6. Point your domain at the new server, or change the `QUASO_HOSTNAME` variable where you use the CLI.

Keep the old server's data until you have checked the new one.

## Practice a restore

A backup helps only if it restores. Try yours once on a separate machine or address:

1. Restore the backup as in the previous sections.
2. Sign in, open a string you know, and look at its history.
3. Run `npx quaso status` and `npx quaso download` with `QUASO_HOSTNAME` set to the test server.
4. Write down how long it took, then remove the test server.

## Limits to know

- A server that has strings or an administrator refuses a restore.
- A restore through the web address takes files of up to 1 GiB. Cloudflare refuses files over
  100 MB on its Free and Pro domain plans. A JSON backup can hold up to 512 MiB of
  text; use a SQLite backup for more.
- An earlier version of Quaso cannot open a backup from a later version. Update Quaso first.
- Backups leave out the list of signed-in browsers, so everyone signs in again.

## Next steps

- **[Upgrade and monitor an instance](operations.md).** Go back to an earlier version after an update.
- **[Security and privacy](security.md).** What a backup holds, and how to protect a server.
- **[Server settings](configuration.md).** How long Quaso keeps backups and file history.
