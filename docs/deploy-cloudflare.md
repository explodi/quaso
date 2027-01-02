# Deploy on Cloudflare

Quaso runs in your own Cloudflare account, so you have no machine to look after. You keep one short config
file, and Wrangler, Cloudflare's command-line tool, deploys it. A small team pays about US$6.50 a month,
plus its LLM use.

Once you set up the project, a Worker serves the home page and reads translations from D1 while the
container sleeps. Signing in, changing translations and running jobs can start the container.

**Anyone who can open the address can read your source text and translations.** Only people you approve
can change them. For text that must stay secret, [use the CLI only](quickstart.md).

## Before you start

You need these things, and neither Docker nor a domain:

- A Cloudflare account on the **Workers Paid** plan, for US$5 a month.
- R2, Cloudflare's file storage, turned on. In the Cloudflare dashboard, go to
  **Storage & databases → R2 → Overview** and follow the steps there.
- Git, and Node.js 26, the current LTS version.

## Deploy

Wrangler builds Quaso from its source, so you need a clone: a copy of the repository. Outside your game's
repository, get the newest version and show its number:

```sh
git clone https://github.com/explodi/quaso
cd quaso
git checkout "$(git describe --tags --abbrev=0 origin/main)"
npm ci
cd deploy/cloudflare
cp wrangler.example.jsonc wrangler.jsonc
git describe --tags
```

The last line of the output is the version, such as `v1.0.120`. In `wrangler.jsonc`, write its number in place
of `VERSION`:

```jsonc
"image": "docker.io/explodi/quaso:1.0.120",
```

Cloudflare runs the server from this image, and the clone holds the rest of Quaso, so the versions must match.
Then create a setup key and deploy:

```sh
echo "SETUP_KEY=$(openssl rand -hex 16)" > setup.env
npx wrangler deploy --secrets-file setup.env
```

With the key in `setup.env`, only you can claim the new server. If you have no `openssl` command, as on
Windows, write the file yourself: one line with `SETUP_KEY=` and at least 16 characters.

Wrangler opens your browser to sign in. If your account has no `workers.dev` address yet, it asks for a
name. [Some warnings are normal](cloudflare-reference.md#warnings-you-can-ignore). The end of the output shows
your address:

```text
Deployed quaso triggers (0.00 sec)
  https://quaso.your-account.workers.dev
```

If the deploy stops, [find the cause](cloudflare-reference.md#fix-a-failed-deploy) and run the last command
again. That is safe.

## Create your account

Open your address. The first start can take several minutes, and the page shows **Waking up Quaso…** until
the server is ready. Then enter the setup key from `setup.env`, name the project, choose the language of
your source files, and create your administrator account.

Do this step right after you deploy. The key stops working afterwards, and you can delete `setup.env`.

## Connect your game

Follow [Translate with your team](quickstart-team.md) to add your LLM key, upload your source text, and
download the first translations.

## Keep the config file

`wrangler.jsonc` describes your server. This is the part that you might change:

```jsonc
"name": "quaso",
"d1_databases": [{ "binding": "DB", "database_name": "quaso" }],
"r2_buckets": [{ "binding": "BACKUPS", "bucket_name": "quaso" }],

// For your own address, on a domain in this Cloudflare account, remove the slashes:
// "routes": [{ "pattern": "translate.example.com", "custom_domain": true }],

"vars": {
  // How long the server stays awake after the last request, such as 30m or 2h.
  "CONTAINER_SLEEP_AFTER": "10m",
},
```

The first deploy adds the database's ID and changes the layout. The file is yours: Git ignores it, so an update
does not change it. **Keep a copy in another place**, such as a private repository. With that copy, you can
deploy from a new clone on any computer.

## Use your own domain

The domain must be in the same Cloudflare account, and the name must have no DNS record yet. Remove the
slashes before `"routes"`, enter your name, and deploy:

```sh
npx wrangler deploy
```

Cloudflare creates the DNS record and the HTTPS certificate. The `workers.dev` address then stops working,
so change the `QUASO_HOSTNAME` variable where you use the CLI.

## Update

[Download a backup](backups.md#download-a-backup) first, because an earlier version cannot open an updated
database. Then, in the `deploy/cloudflare` folder, get the newest version and show its number:

```sh
git fetch --tags
git checkout "$(git describe --tags --abbrev=0 origin/main)"
npm ci
git describe --tags
```

Write the new number on the `"image"` line in `wrangler.jsonc`, and deploy:

```sh
npx wrangler deploy
```

If you forget the number, the deploy stops and shows it. The [release notes](https://github.com/explodi/quaso/releases) say when
your file needs another change.

**Do not copy the example file again.** You would lose your names and your domain, and Wrangler could create a
second, empty server.

To check the version that runs, open `/healthz` on your address. A server with a running translation job
updates afterwards.

## What it costs

You pay US$5 for the plan, and about US$0.01 for each hour that the server is awake. The plan includes the
first 25 hours, and the storage that a small team needs:

| The server is awake      | Cost in a month, with the plan |
| ------------------------ | ------------------------------ |
| One hour on each workday | About US$5                     |
| Eight hours each workday | About US$6.50                  |
| Always                   | About US$12                    |

These figures use [Cloudflare's prices](https://developers.cloudflare.com/containers/platform/pricing/) in
December 2026. Your LLM provider charges you separately: see [What translation costs](cost.md).

## Next steps

- **[Translate with your team](quickstart-team.md).** Upload your game's text and download translations.
- **[Manage people and API keys](manage-team.md).** Invite translators.
- **[Cloudflare reference](cloudflare-reference.md).** Every setting, regions, CI, Terraform, and going back
  in time.
- **[Security and privacy](security.md).** What anyone can read, and how to protect the server.
