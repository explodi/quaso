# Cloudflare

The `packages/cloudflare` package runs the Quaso server on Cloudflare. This page covers how to run it on your
computer, how to test it, and which rules to keep. You need it only for a change to this package or to shared
database code. To deploy Quaso, see [Deploy on Cloudflare](../deploy-cloudflare.md).

## Run it on your computer

You need the [development environment](README.md) and Docker, but no Cloudflare account. Copy the file with the
local settings, then start:

```sh
cp packages/cloudflare/.dev.vars.example packages/cloudflare/.dev.vars
npm run cf:dev
```

Wrangler builds the container from `deploy/Dockerfile`, and runs D1 and R2 on your computer. Open
<http://localhost:8787/setup> and enter the setup key from `.dev.vars`.

The file `packages/cloudflare/wrangler.jsonc` is only for this work. People who deploy Quaso copy
`deploy/cloudflare/wrangler.example.jsonc`. If you change a binding or a compatibility setting, change both files: a
test compares them. An update does not change the copies that people already have, so describe the new lines in
the pull request's description, which becomes the release notes.

## Test a change

Run one test file while you work, and all checks before you open a pull request. Neither needs Docker or an
account:

```sh
npm run cf:test -- test/controller.test.ts
npm run cf:check
```

`npm run cf:check` compares the generated files, checks the types, and runs the tests in Cloudflare's runtime. After
some changes, you must write a generated file again:

| You changed                                          | Run this              |
| ---------------------------------------------------- | --------------------- |
| `packages/cloudflare/wrangler.jsonc`                 | `npm run cf:types`    |
| Shared behavior that `test/scenario.ts` goes through | `npm run cf:fixtures` |

Look at the difference before you commit it. The tests run a stand-in for the container, so they do not cover the
real start, sleep and image download on Cloudflare. The [staging server](testing.md#test-each-release-on-cloudflare)
covers these.

## Test the deploy

People deploy from a clone of a published version: Wrangler builds the Worker and the website from the source. To
follow the same steps with your change, commit it, clone your repository, and give the clone a version of its own:

```sh
git clone . /tmp/quaso
cd /tmp/quaso
git tag v0.0.1
npm ci
cd deploy/cloudflare
sed 's/:VERSION/:0.0.1/' wrangler.example.jsonc > wrangler.jsonc
npx wrangler deploy --dry-run
```

The last command shows what a deploy would upload, and uploads nothing. The workflow `cloudflare.yml` does the same
for each pull request.

The build starts with `scripts/check_cloudflare_version.ts`. It stops the deploy if the version on the `"image"` line
is not the version of the checked-out commit, because the Worker and the server must match.

## How a request travels

The Worker in `src/worker.ts` receives every request and chooses who answers:

| Path                                               | Who answers                                                                     |
| -------------------------------------------------- | ------------------------------------------------------------------------------- |
| `/files/…`                                         | The Worker, from D1 and R2 (`src/files.ts`)                                     |
| Community reads under `/api/v1`                    | The Worker, from D1 (`src/community.ts`)                                        |
| Other API requests, `/auth`, `/healthz`, `/schema` | The server in the container                                                     |
| `/wake?start=false`                                | The controller reports an ongoing start or pause without starting the container |
| `/wake`                                            | The controller starts a sleeping server for the CLI and reports progress        |
| Every other page                                   | The Worker, from the built website (`src/website.ts`)                           |

The Worker and the container share the HTTP handler, routes and service. On an empty or outdated database,
the Worker hands the request to the container for setup or migration. The container also handles all edits
because saving one translation can schedule a quality check or publish a new file.

The Worker caches anonymous API responses briefly. Requests with cookies or API keys bypass this cache.
A read can still renew a session or record when an API key was used. These updates pass through the controller
so a pause for maintenance also stops updates from an older deployment.

The server has no Cloudflare key. It reaches its storage through two addresses that exist only inside the container:
`d1.quaso.internal` (`src/d1_handler.ts`) and `r2.quaso.internal` (`src/r2_handler.ts`).

`QuasoContainer` in `src/container.ts` is the Durable Object that starts and stops the container. It holds no project
data.

## Rules to keep

- **A sleeping server must wake for its work.** Before the controller stops the server, it asks `/healthz` whether
  the server is busy and when its next work is due. Translation jobs and the nightly backup depend on this.
- **A deploy must not interrupt work.** The controller stops a server from an earlier deploy only when no other
  request is open and the server is not busy.
- **Two versions run at the same time during a deploy.** The new Worker is active before the container updates. The
  D1 and R2 handlers must accept requests from the previous version.
- **A failed write is sent again only when that is safe.** The adapter in
  `packages/service/src/adapters/d1_sql.ts` sends each change as one group, and the database's revision number
  protects it. Use `Sql.read`, `Sql.commit` and `packages/service/src/write.ts`.
- **`core` and `service` import no `node:` modules**, because the Worker runs them too.

## Use a server from the `cf:setup` script

The `npm run cf:setup` command in earlier versions of the repository chose other names. To keep such a server,
[copy the example file](../deploy-cloudflare.md#deploy), and set these values before you deploy:

| Setting in `wrangler.jsonc`        | Production                                   | Staging                                |
| ---------------------------------- | -------------------------------------------- | -------------------------------------- |
| `name`                             | `quaso-production`                           | `quaso-staging`                        |
| `database_name`                    | `quaso-production`                           | `quaso-staging`                        |
| `bucket_name`                      | `quaso-production-store`                     | `quaso-staging-store`                  |
| `name` in `containers`, a new line | `quaso-production-quasocontainer-production` | `quaso-staging-quasocontainer-staging` |

Also set your domain in `routes`. If you used the `--name` option, your file `quaso.cloudflare.jsonc` holds the
real names. Without the last line in the table, the deploy stops at the container.

## Next steps

- **[Testing](testing.md).** The other tests, and what they need.
- **[Architecture](architecture.md).** How the service, the server and the storage work together.
- **[Cloudflare reference](../cloudflare-reference.md).** The settings, as people who deploy Quaso see them.
