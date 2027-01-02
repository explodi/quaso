# Upgrade and monitor an instance

Quaso needs little care: update it when you choose, keep a backup on another machine, and watch one
address. This page covers updates, going back to an earlier version, and checks.

## Upgrade Quaso

Download a backup from **Settings → Backups** first, then update on your host:

<!-- tabs -->

### Docker Compose

Run these commands in the folder with your `compose.yaml` file:

```sh
docker compose pull
docker compose up -d
docker compose logs --tail 20 quaso
```

### Cloudflare

See [Deploy on Cloudflare](deploy-cloudflare.md#update) for the update steps.

### Other hosts

Start the container again with the new image and the same volume. Stop the old container first: only one
server can use the data.

<!-- /tabs -->

The server updates its database when it starts. **An earlier version cannot open an updated database.**
Before such a change, Quaso saves a copy of the old database on your disk.

To check the version that runs, open `/healthz` on your server, or go to **Instance** as an
administrator.

## Choose the version

The `latest` image is the newest version. To update only when you decide, set a version in the `.env`
file of Docker Compose:

```dotenv
QUASO_IMAGE=explodi/quaso:1.0.120
```

Three kinds of tag exist: `1.0.120` never changes, `1.0` gets each new 1.0 version, and `latest` gets
every version. The [release notes](https://github.com/explodi/quaso/releases) say what changed. The CLI and the server use the same
numbers, and you can update one before the other.

## Go back to an earlier version

These steps are for Docker. For Cloudflare, see
[Go back in time](cloudflare-reference.md#go-back-in-time).

If the update did not change the database, set the earlier version in `QUASO_IMAGE` and run
`docker compose up -d`. If it did, the earlier version stops with this message:

```text
The database has schema version 10, but this version of Quaso only knows versions up to 9. Upgrade Quaso to open it.
```

Then restore the backup you made before the update. Follow
[Restore into Docker Compose](backups.md#restore-into-docker-compose), and add the earlier version to
the new `.env` file before you run the restore. Changes since that backup are lost.

If you have no backup from before the update, use the copy that Quaso saved. Its name is in the log line
`Snapshot before migrating`. Copy it out of the volume:

```sh
docker compose stop quaso
docker compose run --rm quaso backup backups/pre-migration-v9-to-v10-20261223T030000Z.sqlite /data/before-v10.sqlite
docker compose cp quaso:/data/before-v10.sqlite backup.sqlite
```

## Watch the server

Point your monitoring at `/healthz`. It answers 200 when the server and its database work, and 503 when
they do not. A local build returns a response like this one.

```json
{
  "ok": true,
  "version": "1.0.0",
  "storage": "local",
  "schemaVersion": 10,
  "revision": 3,
  "busy": false,
  "nextWakeUp": 1798011747407
}
```

`busy` is true while a translation job or a backup runs. On Cloudflare, each check wakes a sleeping
server and adds to its cost, so check rarely there.

The **Instance** page shows the last backup, recent errors, and the last answer from your LLM provider.
Set an alert for these cases:

- `/healthz` does not answer 200.
- The last backup is more than a day old.
- The disk is almost full. A server that cannot write also cannot make backups.

## Read the logs

The server writes one JSON object for each line to its standard output:

```sh
docker compose logs --tail 100 quaso
```

The `level` field is `debug`, `info`, `warn` or `error`. Set the `LOG_LEVEL` variable to `warn` to leave
out the line for each request. The **Instance** page lists recent errors with a request ID: look for the
same ID in the `requestId` field of the log.

## Create an API key without the website

If nobody can sign in, create a key on the server itself. Stop the server first, because only one process
can use the data:

```sh
docker compose stop quaso
docker compose run --rm quaso token create --name recovery --scope upload
docker compose up -d
```

This key does not belong to a person, so it keeps working when accounts change. When you no longer need
it, choose **Revoke key** in **Settings → API keys**.

## Next steps

- **[Back up, restore and move](backups.md).** Automatic backups, and a restore you can practice.
- **[Security and privacy](security.md).** What to protect on a public server.
- **[Fix common problems](troubleshooting.md#server).** What the server's messages mean.
