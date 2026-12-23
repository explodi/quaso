# Deploy anywhere else

Quaso is one container and one folder of data. Any host that keeps the container running, keeps its
folder, and gives it an HTTPS address can run it.

**Anyone who can open the address can read your source text and translations.** Only people you approve
can change them. For text that must stay secret, [use the CLI only](quickstart.md).

## Try it on your computer

This command starts a server that only your computer can reach:

```sh
docker run -d --name quaso -p 127.0.0.1:8000:8000 -v quaso-data:/data explodi/quaso:latest
docker logs quaso
```

Open <http://localhost:8000/setup> and enter the setup key from the log. It needs no settings.

## What the host needs

Give the container these things:

| Need     | Value                                                                                 |
| -------- | ------------------------------------------------------------------------------------- |
| Image    | `explodi/quaso:latest`, or a version such as `explodi/quaso:1.0.120`; amd64 and arm64 |
| Port     | 8000, over HTTP; the host adds HTTPS                                                  |
| Disk     | One lasting volume at `/data`, on a local or block disk                               |
| User     | 65532, which must be able to write to the volume                                      |
| Copies   | **Exactly one.** A second server on the same data stops                               |
| Memory   | 512 MB; more for tens of thousands of strings                                         |
| Health   | `GET /healthz` answers 200 when the server works                                      |
| Stopping | SIGTERM, then 30 seconds                                                              |
| Sleep    | Off: translation jobs and hourly backups run without visitors                         |

Set these variables:

- `PUBLIC_URL`: the address people open, such as `https://translate.example.com`.
- `TRUST_PROXY`: `true` when a proxy is in front, or the name of the header that holds the visitor's
  address. Without it, all visitors share one limit for sign-in attempts.

See [Server settings](configuration.md) for the others. After the start, read the setup key in the
container's log.

## Run the container behind a proxy

A proxy is a web server that takes the HTTPS requests and passes them on, such as nginx, Caddy or Traefik.
With one on the same machine, use this command:

```sh
docker run -d --name quaso --restart unless-stopped --stop-timeout 30 \
  -p 127.0.0.1:8000:8000 -v quaso-data:/data \
  -e PUBLIC_URL=https://translate.example.com -e TRUST_PROXY=true \
  explodi/quaso:latest
```

Point the proxy at `http://127.0.0.1:8000`. It must add the visitor's address to the `X-Forwarded-For`
header.

To update, get the new image, remove the old container, and run the first command again. The volume keeps
your data:

```sh
docker pull explodi/quaso:latest
docker stop quaso && docker rm quaso
```

## Run it on a home server

On a home server or a NAS, publish the port to your network with `-p 8000:8000`, and leave out
`PUBLIC_URL` and `TRUST_PROXY`. The server accepts an IP address, a one-word name such as `nas`, and
names that end in `.local`, `.lan`, `.internal` or `.home.arpa`.

Use a named volume. If you use a folder, give user 65532 write access to it first:

```sh
sudo chown -R 65532:65532 /path/to/quaso
```

Keep the data on the machine's own disk, not on a network share.

The website works over plain HTTP in your network, but the CLI sends an API key only over HTTPS or to your
own computer. To upload and download without HTTPS, open an SSH tunnel in another terminal, and set
`QUASO_HOSTNAME` to `http://localhost:8000`:

```sh
ssh -N -L 8000:localhost:8000 user1@nas
```

Before you open the server to the internet, put HTTPS in front of it and set `PUBLIC_URL`.

## Run it on Kubernetes

This recipe is **not tested** on a cluster. The file has one pod, a 5 GB disk and a service. Download it,
set `PUBLIC_URL` in it, and apply it:

```sh
curl -fsSLO https://raw.githubusercontent.com/explodi/quaso/main/deploy/kubernetes.yaml
kubectl apply -f kubernetes.yaml
kubectl logs quaso-0
```

Point your Ingress or Gateway, with HTTPS, at the service `quaso` on port 80. Never raise `replicas`.

## Run it on Fly.io

This recipe is **not tested**. Save it as `fly.toml`, and replace `my-quaso` with a name of your own:

```toml
app = "my-quaso"
primary_region = "fra"
kill_timeout = 30

[build]
  image = "explodi/quaso:latest"

[env]
  PUBLIC_URL = "https://my-quaso.fly.dev"
  TRUST_PROXY = "Fly-Client-IP"

[[mounts]]
  source = "quaso_data"
  destination = "/data"
  initial_size = "1gb"

[http_service]
  internal_port = 8000
  force_https = true
  auto_stop_machines = "off"
  auto_start_machines = false

  [[http_service.checks]]
    path = "/healthz"
    grace_period = "15s"
    interval = "30s"
    timeout = "5s"

[[vm]]
  size = "shared-cpu-1x"
  memory = "512mb"
```

Then create the app and deploy one machine:

```sh
fly apps create my-quaso
fly deploy --ha=false
fly logs
```

Keep `--ha=false`: without it, Fly.io starts a second machine.

## Run it on Railway

This recipe is **not tested**. Create a service from the image `explodi/quaso:latest`, add a volume at
`/data` and a public domain, and set these variables:

```dotenv
PORT=8000
PUBLIC_URL=https://${{RAILWAY_PUBLIC_DOMAIN}}
TRUST_PROXY=X-Real-IP
RAILWAY_RUN_UID=0
RAILWAY_DEPLOYMENT_DRAINING_SECONDS=30
```

Railway gives volumes to the root user, so `RAILWAY_RUN_UID=0` runs the server as root. Use one copy of
the service.

## Run it without Docker

You need Git and Node.js at the version in the repository's `.nvmrc` file. Build the website, then start
the server:

```sh
git clone https://github.com/explodi/quaso.git && cd quaso
npm ci
npm run build:web
DATA_DIR=./data node packages/server/main.ts
```

Run it under a service manager such as systemd that starts it again after a crash.

## Hosts that do not work

Quaso needs one process that keeps running and a disk that lasts. These hosts lack one of them:

- Google Cloud Run, AWS App Runner and DigitalOcean App Platform lose their local files.
- Vercel, Netlify, AWS Lambda and Deno Deploy run code for each request only.
- Azure App Service and Container Apps keep files on a network share, which SQLite cannot use safely.

A virtual machine from the same companies works: use [Docker Compose](deploy-docker.md). For Cloudflare,
use [its own guide](deploy-cloudflare.md): Quaso uses other storage there.

## Next steps

- **[Translate with your team](quickstart-team.md).** Connect your game to the new server.
- **[Back up, restore and move](backups.md).** Keep a copy on another machine.
- **[Server settings](configuration.md).** Email, sign-in buttons and logs.
- **[Fix common problems](troubleshooting.md#server).** What the server's messages mean.
