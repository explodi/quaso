# Deploy on Cloudflare

Quaso runs in your own Cloudflare account, so you have no machine to look after. You keep one short config
file, and Wrangler, Cloudflare's command-line tool, deploys it. The server sleeps when nobody uses it: a
small team pays about US$6.50 a month, plus its LLM use.

**Anyone who can open the address can read your source text and translations.** Only people you approve
can change them. For text that must stay secret, [use the CLI only](quickstart.md).

## Before you start

You need three things, and neither Docker nor a domain:

- A Cloudflare account on the **Workers Paid** plan, for US$5 a month.
- R2, Cloudflare's file storage, turned on. In the Cloudflare dashboard, go to
  **Storage & databases → R2 → Overview** and follow the steps there.
- Node.js 22.19 or later.

## Deploy

Run these commands outside your game's repository. The last one creates everything:

```sh
mkdir quaso && cd quaso
npm init -y
npm install --save-exact @quaso-i18n/cloudflare
cp node_modules/@quaso-i18n/cloudflare/example/* .
mv gitignore .gitignore
echo "SETUP_KEY=$(openssl rand -hex 16)" > setup.env
npx wrangler deploy --secrets-file setup.env
```

The `setup.env` file holds a random key that lets you, and nobody else, claim the new server. If you have
no `openssl` command, as on Windows, write the file yourself: one line with `SETUP_KEY=` and at least 16
characters.

Wrangler opens your browser to sign in. If your account has no `workers.dev` address yet, it asks for a
name. Two warnings are normal, about `cf` and about
[container scheduling](cloudflare-reference.md#wrangler-warnings). The output ends with your address:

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

Anyone who has the setup key can claim an empty server, so do this step right after you deploy. The key
stops working afterwards, and you can delete `setup.env`.

## Connect your game

Follow [Translate with your team](quickstart-team.md). That guide adds your LLM key, uploads your source
text, and downloads the first translations.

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
  // To stop the server while you restore the database, remove the slashes and deploy:
  // "QUASO_PAUSED": "true",
},

"containers": [
  {
    // An update changes this version and the npm package's together: they must be the same.
    "image": "docker.io/explodi/quaso:1.0.120",
    "class_name": "QuasoContainer",
    "instance_type": "basic",
    "max_instances": 1,
  },
],
```

The first deploy adds the database's ID and changes the layout of the file. Commit the folder to a Git
repository: the `.gitignore` file leaves out the setup key. Delete `main.tf`, unless you
[use Terraform](cloudflare-reference.md#use-terraform).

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
database. Then install the newest version and show its number:

```sh
npm install --save-exact @quaso-i18n/cloudflare@latest
npm ls @quaso-i18n/cloudflare
```

Put the same number at the end of the `"image"` line in `wrangler.jsonc`, and deploy:

```sh
npx wrangler deploy
```

**Do not copy the example files again.** They would replace your names and your domain. If you chose
other names, Wrangler would then create a second, empty server.

To check the version that runs, open `/healthz` on your address. If a translation job is running, the server
updates after it finishes.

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
