# Cloudflare reference

A Quaso server on Cloudflare is one Worker, one container, one database and one storage bucket, all in your
account. This page lists the settings, and covers the tasks that few people need on the first day. To create a
server, start with [Deploy on Cloudflare](deploy-cloudflare.md).

Run the commands on this page in the `deploy/cloudflare` folder of your clone, which holds your `wrangler.jsonc`
file. The examples use the name `quaso`.

## How it fits together

Every request reaches the Worker first:

```text
 Browsers, the CLI
        │ https://translate.example.com
        ▼
┌──────────────────────────┐        ┌───────────────────────────┐
│ Worker                   ├───────►│ D1: the database          │
│  website, community API, │        │ R2: published files and   │
│  published files, cache  │        │     nightly backups       │
└───────┬──────────────────┘        └─────────────▲─────────────┘
        │ everything else                         │ private
        ▼                                         │ connection
┌──────────────────────────┐                      │
│ Container: the server    ├──────────────────────┘
└──────────────────────────┘
```

- **The Worker** serves the website, reads the session and shows the project's progress, leaderboard and
  language requests. Players can browse the editor, glossary and activity while the container sleeps. The
  Worker also serves published files directly.
- **The container** runs the same Quaso server as Docker and keeps nothing on its own disk. Signing in,
  sending a suggestion, saving a translation or opening the administration pages can start it. It also
  handles setup, database upgrades, translation jobs, exports and nightly backups.
- **D1** holds the accounts, the settings, the strings, the translations and their history.
- **R2** holds the published files and the nightly backups.

A small part of the Worker, a Durable Object, starts and stops the container. By default, the container sleeps
after ten minutes without a request to it, once it finishes any work in progress. Checking `/healthz` or
`/wake` regularly keeps waking it up. To check that players can reach the home page, use `/` instead.

## Settings in `wrangler.jsonc`

Change a setting in the file, then run `npx wrangler deploy`. A deploy replaces settings that you changed in
the Cloudflare dashboard.

| Setting                          | In the example | Meaning                                                                                                                 |
| -------------------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `name`                           | `quaso`        | The Worker's name, and the start of its `workers.dev` address                                                           |
| `database_name`                  | `quaso`        | The D1 database. The first deploy creates it, or uses the one that has this name                                        |
| `database_id`                    | Not set        | Wrangler adds it on the first deploy. It wins over the name                                                             |
| `bucket_name`                    | `quaso`        | The R2 bucket. The first deploy creates it, or uses the one that has this name                                          |
| `routes`                         | Not set        | Your own domain. With it, the `workers.dev` address is off                                                              |
| `image`                          | A placeholder  | The server's version. It must be the version that you checked out: the deploy stops for any other value                 |
| `instance_type`                  | `basic`        | The size of the container: a quarter of a CPU, 1 GiB of memory and 4 GB of disk                                         |
| `vars` → `CONTAINER_SLEEP_AFTER` | `10m`          | How long the container stays awake after its last request, in `s`, `m` or `h`. A longer time costs more                 |
| `vars` → `QUASO_PAUSED`          | Not set        | `true` stops the server, so that you can [go back in time](#go-back-in-time)                                            |
| `vars` → `PUBLIC_URL`            | Not set        | The address for emails and sign-in. Set it only when people use more than one address                                   |
| `vars` → `LOCATION_HINT`         | Not set        | A region for the part that starts the container. Only the first start reads it: see [Choose a region](#choose-a-region) |

Keep `max_instances` at 1. The rest of the file connects the parts of Quaso and needs no change.

**Do not change only the `name` later.** Wrangler would create a second Worker that writes to the same database
as the first one.

## Server settings

The server on Cloudflare also reads the variables for sign-in with GitHub or Discord, the Turnstile check,
`SETUP_KEY`, `LOG_LEVEL` and `CORS_ORIGINS`. [Server settings](configuration.md) explains each one. Put a value
that is not secret in `vars`, and store a secret with this command, which asks for the value:

```sh
npx wrangler secret put GITHUB_CLIENT_SECRET
```

A later deploy keeps your secrets. The new value is in use after the server restarts, which happens on a request
when no job is running.

## Run a second server

Each server holds one project, and a clone holds the config file of one server. For another game, or to test a new
version first, make a second clone:

```sh
git clone https://github.com/explodi/quaso quaso-staging
cd quaso-staging
```

Continue with the steps in [Deploy](deploy-cloudflare.md#deploy) after the first two lines. Before you run
`npx wrangler deploy`, change all three names in `wrangler.jsonc`:

```jsonc
"name": "quaso-staging",
"d1_databases": [{ "binding": "DB", "database_name": "quaso-staging" }],
"r2_buckets": [{ "binding": "BACKUPS", "bucket_name": "quaso-staging" }],
```

**Do not start from a copy of a `wrangler.jsonc` that you deployed.** It contains the ID of the first database,
so both servers would write to the same data.

## Choose a region

Cloudflare places a new database near the person who creates it. To choose another region, create the storage
yourself before the first deploy, with the same names as in `wrangler.jsonc`:

```sh
npx wrangler d1 create quaso --location weur --update-config false
npx wrangler r2 bucket create quaso --location weur --update-config false
```

The regions are `weur` and `eeur` for Europe, `wnam` and `enam` for North America, `apac` for Asia-Pacific, and `oc` for
Oceania. Add the same region to `vars`, so that the part that starts the container is near the database:

```jsonc
"LOCATION_HINT": "weur",
```

Then deploy: Wrangler finds the database and the bucket by name. Cloudflare treats a region as a wish, not as a
promise. You cannot move a database later: create a second server, and
[restore a backup](#restore-a-backup-or-move-from-docker) into it.

## Deploy from CI

Deploy once from your computer. Then copy `wrangler.jsonc`, with the database's ID that Wrangler added, to a
repository of your own, because Git ignores the file in the clone. Store an API token and your account's ID as
secrets of your CI service, in the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` variables. The job runs
these commands in your repository:

```sh
git clone --depth 1 --branch v1.0.120 https://github.com/explodi/quaso
cp wrangler.jsonc quaso/deploy/cloudflare/
cd quaso/deploy/cloudflare
npm ci
npx wrangler deploy
```

To update, change the version in the first command and on the `"image"` line.

Create the token in the Cloudflare dashboard with these permissions:

| Scope                           | Permissions                                                                                    |
| ------------------------------- | ---------------------------------------------------------------------------------------------- |
| Account                         | Workers Scripts Edit, Containers Edit, D1 Edit, Workers R2 Storage Edit, Account Settings Read |
| Zone, only with your own domain | Workers Routes Edit, DNS Edit, Zone Read                                                       |

## Use Terraform

You do not need Terraform. If you use it, the file `main.tf` in `deploy/cloudflare` creates the database and the
bucket. Then it runs Wrangler, because Cloudflare's Terraform provider cannot create the container. The names come
from `wrangler.jsonc`.

Follow the steps in [Deploy](deploy-cloudflare.md#deploy), but replace the last command with these. The token
needs the permissions from [Deploy from CI](#deploy-from-ci):

```sh
export CLOUDFLARE_API_TOKEN="your_token"
export TF_VAR_account_id="your_account_id"
terraform init
terraform apply
```

The end of the output shows the address and what Terraform created:

```text
terraform_data.deploy (local-exec):   https://quaso.your-account.workers.dev
...
Apply complete! Resources: 3 added, 0 changed, 0 destroyed.
```

For every later change, edit `wrangler.jsonc` and run `terraform apply` instead of `npx wrangler deploy`. To
update, follow the steps in [Update](deploy-cloudflare.md#update) with the same replacement. Terraform deploys
when `wrangler.jsonc` or the version you checked out has changed. If you forget the new number, it stops and
shows it.

Terraform records what it created in the `terraform.tfstate` file, which Git also ignores. Keep a copy in a safe
place.

Terraform refuses to delete the database and the bucket. **If you remove their blocks from `main.tf`, you also
remove this protection**, and the next `terraform apply` deletes your translations. To stop using Terraform,
make it forget the storage, and then use only `npx wrangler deploy`:

```sh
terraform state rm cloudflare_d1_database.quaso cloudflare_r2_bucket.quaso
```

If Wrangler created the storage earlier, or you lost the `terraform.tfstate` file, import the storage before the
next `terraform apply`:

```sh
terraform import cloudflare_d1_database.quaso <account-id>/<database-id>
terraform import cloudflare_r2_bucket.quaso <account-id>/<bucket-name>/default
```

## Go back in time

Cloudflare keeps the last 30 days of your database. You can take it back to any minute in that time, for example
after a wrong upload. **Every change since then is lost**, also to settings, accounts and API keys.

1. Pause the server, so that nothing writes to the database. In `wrangler.jsonc`, remove the slashes before
   `"QUASO_PAUSED"`, and run `npx wrangler deploy`.
2. Open `/wake` on your address, and reload it until it shows `"stopped":true`:

   ```json
   { "state": "paused", "stopped": true }
   ```

3. Restore the database to a time in UTC:

   ```sh
   npx wrangler d1 time-travel restore quaso --timestamp=2026-12-20T14:30:00Z
   ```

4. Put the slashes back, and run `npx wrangler deploy` again.

Keep the last line of the output from step 3. It names a bookmark, which is the state before the restore:

```text
↩️ To undo this operation, you can restore to the previous bookmark: 00000009-00000002-00000003-…
```

To undo, follow the same steps with `--bookmark=<bookmark>` in place of `--timestamp`.

To return to an earlier version of Quaso, choose a time before the update. Before step 4, get the earlier version
and write its number on the `"image"` line:

```sh
git checkout v1.0.110
npm ci
```

The files in R2 do not go back. A download can miss an earlier file if Quaso has deleted it since: see
[History and retention](configuration.md#history-and-retention).

## Get a nightly backup

Quaso writes a backup to your bucket at 03:00 UTC and keeps it for 30 days. The file's name contains the time.
Find it in the dashboard under **Storage & databases → R2**, then download it:

```sh
npx wrangler r2 object get quaso/backups/quaso-20261223T030000Z.json.gz \
  --file backup.json.gz --remote
```

You can also [download a backup](backups.md#download-a-backup) from the website at any time.

## Restore a backup or move from Docker

A backup from any Quaso server restores into a new, empty one. The new server must have the same version as the
old one, or a later one.

1. Follow the steps in [Deploy](deploy-cloudflare.md#deploy). If the first server still exists on Cloudflare, use
   [a second clone with three new names](#run-a-second-server). Keep `setup.env`.
2. Open the new address and wait for the setup page. Do **not** create an account.
3. Send the backup with the setup key:

   ```sh
   . ./setup.env
   curl --fail-with-body --request POST --header "X-Setup-Key: $SETUP_KEY" \
     --upload-file backup.sqlite \
     https://quaso-staging.your-account.workers.dev/api/v1/restore
   ```

   The answer is a JSON object with the number of rows in each table. The same command accepts `.json` and
   `.json.gz` files.

4. Sign in with your existing account, and enter your LLM and email keys again in **Settings**.

Cloudflare refuses a request of more than 100 MB on its Free and Pro domain plans. For a larger backup, download
the JSON form and compress it with `gzip` first.

[Move to another host](backups.md#move-to-another-host) has the steps around the restore: what to tell your team,
what to compare, and when to change the domain.

## Warnings you can ignore

These messages are normal, and you have nothing to do:

- **`You are in 'detached HEAD' state`.** Git says that you checked out a version, not a branch.
- **`DEPRECATED: Legacy container scheduling`.** Cloudflare has a newer way to start containers, but it cannot use
  an image from Docker Hub yet. Quaso uses the earlier way, and Cloudflare has announced no end date. Do not add
  a `scheduling_policy` setting yourself: the deploy then fails.
- **`` `cf` 1.0 is now Cloudflare's recommended default CLI ``.** Cloudflare presents its newer tool. Quaso uses
  Wrangler, so do not run the migration that the message names.

## Limits to know

- **One container.** Quaso runs one server for each project. It does not add more when many people work.
- **Large projects need more memory.** For tens of thousands of strings, set `instance_type` to `standard-1`.
  It has 4 GiB, and an awake hour costs about four times as much.
- **Uploads** can have up to 50 MB of JSON.
- **The database** can hold up to 10 GB.
- **Visitors without an account** can see text that is about five minutes old, because the Worker keeps answers
  for them. People who are signed in always see the newest text.
- **A sleeping container** can take a minute to start. The website shows progress if a request needs it.

## Fix a failed deploy

Correct the cause, then run the same command again. Wrangler continues with what already exists. If it prints a long
report, look for the cause in the lines that start with `[custom build]`.

- **`You checked out Quaso 1.0.121, but the image is "docker.io/explodi/quaso:1.0.120"`.** Write the version that you
  checked out on the `"image"` line in `wrangler.jsonc`: the end of the message shows the whole line.
- **`The checked-out commit is not a published version of Quaso`.** The clone is on a branch, or has no tags. Run the
  command at the end of the message.
- **`The Cloudflare application detection logic has been run in the root of a workspace`.** Run Wrangler in the
  `deploy/cloudflare` folder.
- **It stops at the R2 bucket.** Turn on R2 in the dashboard: see
  [Before you start](deploy-cloudflare.md#before-you-start).
- **It stops at the container, after `Uploaded quaso`.** Check that the account is on the Workers Paid plan.
- **`Could not read file: …/setup.env`.** The file is missing. Create it as in
  [Deploy](deploy-cloudflare.md#deploy), or leave out `--secrets-file` if your administrator account exists.
- **`Configuration file contains UTF-16 LE byte order marker`.** Windows PowerShell wrote `setup.env` in another
  text format. Save the file as UTF-8 in your editor.
- **`You need to register a workers.dev subdomain`.** Open the link in the message and choose a name.

## Fix a server that does not answer

Read the logs of the Worker and the server in the Cloudflare dashboard: open your Worker and choose
**Observability**. This command shows the Worker's part while you repeat a request:

```sh
npx wrangler tail
```

- **The page stays on "Waking up Quaso…".** The first start can take several minutes. After that, the server's log
  names the cause.
- **The setup page says "The setup key is incorrect".** Deploy again with `--secrets-file setup.env`, and enter the
  key from that file. If you never set one, the server's log contains a key.
- **"The instance is paused. Try again soon."** The `QUASO_PAUSED` setting is on: see step 4 of
  [Go back in time](#go-back-in-time).
- **After an update, `/healthz` shows the earlier version.** The server updates when its running jobs finish and no
  request is open. Wait some minutes, and open the address again.
- **Your new domain does not open.** Its certificate can take some minutes. Your computer can also remember for a
  while that the name did not exist: try another network.
- **Pages are slow.** Look for `A database batch was slow or large` in the log, and add the line to a
  [bug report](https://github.com/explodi/quaso/issues).

## See also

- **[Server settings](configuration.md).** The variables and the settings on the website.
- **[Back up, restore and move](backups.md).** What a backup holds, and how to practice a restore.
- **[Upgrade and monitor an instance](operations.md).** What to watch, and how to go back after an update.
