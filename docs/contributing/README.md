# Set up a development environment

Run Quaso from source, find the code for a change, and prepare a pull request. You need Git and
[Node.js](https://nodejs.org/) at the version in `.nvmrc`. You do not need Docker, an account or an API
key.

```sh
git clone https://github.com/explodi/quaso.git
cd quaso
npm ci
npm run dev
```

The last command creates the `.quaso` folder with a database of sample data. It then starts the website on
port 5173 and the API server on port 8000. Open the address that it prints, which ends in
`/auth/dev-login`. It signs you in as the administrator.

The server uses a fake translator until you save a Gemini or Claude key in **Settings → AI translation**.

## Run commands and tests

Leave the server running. In a second terminal, show the progress of the sample project and run the tests:

```sh
npm run cli -- status
npm test
```

`npm run cli --` runs the `quaso` command from source. It uses the key in `.quaso/dev-api-key`, unless you
set `QUASO_API_KEY`.

To start again with new sample data, stop the server and run `npm run dev:reset`. **This deletes the
`.quaso` folder**, with its accounts and translations.

If port 5173 or 8000 is in use, choose other ports:

```sh
QUASO_WEB_PORT=5390 QUASO_SERVER_PORT=8123 npm run dev
```

Then tell the CLI where the server is:

```sh
QUASO_HOSTNAME=http://localhost:8123 npm run cli -- status
```

The sample data comes from a
[small test project](../../packages/server/src/testing/fixtures/translation-project/README.md). For a game
that you can play, see [Quaso Quest](../../examples/demo-game/README.md).

## Tasks

| Command                             | What it does                                                                                 |
| ----------------------------------- | -------------------------------------------------------------------------------------------- |
| `npm run dev`                       | Starts Quaso and loads your changes as you save them                                         |
| `npm test`                          | Runs the unit tests                                                                          |
| `npm run check`                     | Checks the format, lint rules, types, license headers and licenses, then runs the unit tests |
| `npm run build`                     | Builds the website of the server into `packages/web/dist`                                    |
| `npm run build:cli`                 | Builds the npm package of the CLI into `packages/cli/dist`                                   |
| `npm run docker`                    | Builds the Docker image                                                                      |
| `npm run e2e`                       | Runs the browser tests                                                                       |
| `npm run site`                      | Starts the landing page of the project website                                               |
| `npm run site:preview`              | Builds the project website with the documentation, and serves it                             |
| `npm run cf:dev`, `npm run cf:test` | Runs the Cloudflare package on your computer, or its tests: see [Cloudflare](cloudflare.md)  |

[Testing](testing.md) lists the other tests and what they need.

## Where the code is

| Folder                   | Contents                                                                                           |
| ------------------------ | -------------------------------------------------------------------------------------------------- |
| `packages/core`          | File formats, plural rules, placeholders and quality checks. It does not use files or the network. |
| `packages/service`       | The logic and the data: uploads, downloads, review, accounts, permissions and jobs                 |
| `packages/server`        | The Node.js server: HTTP routes, sign-in, local storage and website files                          |
| `packages/web`           | The React website of the server                                                                    |
| `packages/design-system` | Shared React components, themes, fonts and icons                                                   |
| `packages/cli`           | The `quaso` command                                                                                |
| `packages/cloudflare`    | The parts that run Quaso on Cloudflare                                                             |
| `deploy/`                | The Dockerfile, and example files for Compose, Kubernetes and Cloudflare                           |
| `examples/`              | A playable game with ICU messages                                                                  |
| `docs/`                  | This documentation                                                                                 |
| `site/`                  | The project website                                                                                |

[Architecture](architecture.md) explains how the parts work together.

## Conventions

- **Types.** Node.js runs the TypeScript files directly and removes the types. Use no enums, namespaces or
  constructor parameter properties, and write `import type` for types.
- **License headers.** Start each code file with `// SPDX-License-Identifier: MIT`, or the same text in the
  comment style of the file.
- **Portable packages.** `core` and `service` also run in browsers and in the Cloudflare runtime. They
  import no `node:` modules outside their tests.
- **SQL.** The service sends SQL through the `Sql` port with `read()` and `commit()`. Do not write `BEGIN`,
  `COMMIT` or `PRAGMA`. Use at most 100 parameters in one statement.
- **React state.** Calculate values while you render. Change state in event handlers or subscriptions, not
  in an effect that copies props.
- **Dependencies.** Give the reason for a new dependency in the pull request. Its license must be MIT, BSD,
  ISC or Apache-2.0.
- **Comments.** Explain why, not what.

`npm run check` tests most of these rules.

### Change the Node.js version

The version in `.nvmrc` is also in the image names in `deploy/Dockerfile` and
`scripts/docker_workflow.ts`. Find them:

```sh
git grep -e node:26 -e nodejs26
```

Change each image name together with its digest. Get the digest with
`docker buildx imagetools inspect <image>:<tag>`: use the first one that it prints.

Quaso supports the current LTS version of Node.js, and the checks use only that one. When a new major version
becomes LTS, also change `engines` in the `package.json` files and in `scripts/build_cli.ts`, the `node 26`
checks in `ci.yml` and in the branch protection, and the version in the guides.

## Adding a migration

A migration changes the database of a server that is already in use. Never edit a released migration or
change its number.

1. Add `packages/service/src/migrations/NNN_description.ts`. Use the last migration as an example.
2. Import it in `packages/service/src/migrations.ts` and add it to the end of `MIGRATIONS`.
3. Write a test that starts with data in the previous schema. Check that translations, history, roles and
   settings are still there, and that the new behavior works.
4. Update the Cloudflare test data, look at the difference, and run the Cloudflare tests:

   ```sh
   npm run cf:fixtures
   npm run cf:test
   ```

5. Run `npm run check`. Say in the pull request's description what operators notice.

[Test upgrades](testing.md#test-upgrades) explains how to keep a database of a released version.

## Prepare a pull request

1. Keep the change small. Add a test for each bug that you correct.
2. Run `npm run check`. For a change to the website, also run `npm run e2e`. For a change to the
   documentation, run `npm run site:build`.
3. Write the description for people who use or host Quaso: what changes, and anything they must do. It becomes
   the commit message and the release notes. Leave it empty if the change needs no release.
4. Say in a comment how you tested the change. Add screenshots of visible changes there too.

CI runs the same checks on every pull request. In a fork, turn on branch protection for `main` to make a
failed check block the merge.

Everyone who takes part follows the [code of conduct](../../CODE_OF_CONDUCT.md).

## Next steps

- **[Architecture](architecture.md).** How the packages work together, and where the data is.
- **[Testing](testing.md).** Which test to run for your change.
- **[Design system](design-system.md).** Rules for components, colors and text.
- **[Release Quaso](releasing.md).** How a merged change becomes a version.
