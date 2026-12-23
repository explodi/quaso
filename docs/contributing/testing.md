# Testing

Quaso's unit tests need no account, key or Docker. They use local data and a fake translator. This page says
which test to run for a change, and what the larger tests need.

Before you open a pull request, run this command:

```sh
npm run check
```

While you work, run one file at a time. Tests are next to the code and end in `.test.ts`:

```sh
npx vitest run packages/service/src/upload.test.ts
```

## Choose a test

| Command                | What it tests                                                      | What it needs                              |
| ---------------------- | ------------------------------------------------------------------ | ------------------------------------------ |
| `npm test`             | All packages, the scripts and the project website                  | Nothing                                    |
| `npm run check`        | Format, lint rules, types, licenses, and `npm test`                | Nothing                                    |
| `npm run e2e`          | The real website and server in a browser                           | Chrome: run `npm run e2e:browser` one time |
| `npm run test:server`  | The server, started from another folder                            | `npm run build`                            |
| `npm run test:demo`    | The setup and the CLI of Quaso Quest                               | The packages of the game                   |
| `npm run cf:check`     | The Cloudflare package, in the Cloudflare runtime on your computer | Nothing                                    |
| `npm run docker:smoke` | The Docker image: start, upload, restart, and check the data       | Docker                                     |
| `npm run site:build`   | Every page of the documentation, and its links                     | Nothing                                    |
| `npm run check:config` | That the documentation names every server variable                 | Nothing                                    |
| `npm run test:llm`     | Real translations by an LLM                                        | An API key. It costs money.                |

Most tests of the service use a database in memory. For a change to shared database code, also run
`npm run cf:test`, which runs the same cases on D1.

These files cover features that touch many parts of the code:

| Feature                                      | Tests                                                                             |
| -------------------------------------------- | --------------------------------------------------------------------------------- |
| Markdown documents                           | `packages/core/src/documents.test.ts`, `packages/service/src/documents.test.ts`   |
| API keys and roles                           | `packages/service/src/tokens.test.ts`, `packages/service/src/permissions.test.ts` |
| LLM suggestions in the editor                | `packages/service/src/llm_suggestion_async.test.ts`                               |
| Reuse of translations                        | `packages/service/src/jobs/memory.test.ts`                                        |
| Checks that compare strings                  | `packages/service/src/contextual_checks.test.ts`                                  |
| Descriptions and unclear source text         | `packages/service/src/source_context.test.ts`                                     |
| Meaning checks, glossary terms, instructions | `packages/service/src/quality_jobs.test.ts`                                       |

## Write a test

- Check what a user can notice, such as a file, a message or a permission.
- Write no conditions or loops in a test. A mistake there can hide a bug.
- Use the fake translator in `packages/service/src/llm/fake.ts`. It gives the same result each time, and can
  wait, fail a check or return an error.
- For each bug that you correct, add a test that fails without the correction.

## Test the CLI

Build the CLI, then run it against a real server that the script starts:

```sh
npm run build:cli
node scripts/cli_e2e.ts
```

The tests run every command and compare the source files byte for byte before and after. They also check
paths that lead out of the project folder. The build stops if the bundle contains code that can start another
program.

To test with another version of Node.js, add `--node` and the path of its program.

## Test in a browser

Download Chrome one time, then run all browser tests or one file:

```sh
npm run e2e:browser
npm run e2e
npx vitest run e2e/editor.test.ts
```

Each test starts a server with a database in memory. It fails on console errors, failed requests and content
that the security headers block. If the website is not up to date, the test builds it first.

`e2e/workflow.test.ts` does the whole work of a team: import, upload, translate, proofread and download. It
needs `npm run build:cli` first.

### Make the pictures of the documentation

These commands take new screenshots of the website and the game, and make the picture for social media:

```sh
npm ci --prefix examples/demo-game
node site/screenshots.ts
node site/social_card.ts
```

The scripts use a server with sample data in memory. They do not change the translation files of the game.

## Test the demo game

This command runs the real setup of Quaso Quest and its CLI against a server in a temporary folder:

```sh
npm ci --prefix examples/demo-game
npm run test:demo
```

It needs macOS or Linux. Only the Docker command is replaced, so a server that you already have for the game
does not change.

## Test real translations

This command sends sample texts to an LLM and writes the results to a file. **It uses your API key and
costs money:**

```sh
npm run test:llm -- --models claude-haiku-5-5 --languages de,pl,ja
```

Set `GEMINI_API_KEY` for Gemini models and `ANTHROPIC_API_KEY` for Claude models.

A second set of texts tests gender and plurals in ICU messages:

```sh
npm run test:llm -- --icu --project packages/service/src/testing/fixtures/mayor-project --models gemini-flash-latest --languages es,fr,de --out .quaso/mayor-evaluation.json
```

The checks find broken messages. They cannot tell whether a pronoun is right, so ask a person who speaks the
language to read the results.

## Test a running server

The acceptance tests use the API, the built CLI and a browser against a server that already runs. **Never use
your real server:** the tests add files, translations and accounts, and leave them there.

With `npm run dev` running in another terminal:

```sh
npm run build:cli
npm run acceptance -- --url http://localhost:8000
```

For a server that is already set up, put the administrator's email and password in `QUASO_ADMIN_EMAIL` and
`QUASO_ADMIN_PASSWORD`. For a new server, also set `QUASO_SETUP_KEY`.

### Test the Docker image

These commands build the image, start it with a test key, run the acceptance tests and delete everything:

```sh
export COMPOSE_FILE="$PWD/deploy/compose.yaml:$PWD/deploy/compose.acceptance.yaml"
export COMPOSE_PROJECT_NAME=quaso-acceptance-local
export QUASO_ACCEPTANCE_PORT=8134
export QUASO_DOMAIN=acceptance.invalid
docker compose build quaso
docker compose up -d --wait --wait-timeout 120 quaso
QUASO_SETUP_KEY=acceptance-only-setup-key-not-for-deployment npm run acceptance -- --url http://127.0.0.1:8134 --compose-dir deploy
docker compose down -v --remove-orphans
```

To run the whole work of a team on the image, with a fake Gemini server:

```sh
npm run docker:smoke
npm run docker:workflow
```

### Test each release on Cloudflare

The workflow `staging.yml` can test every published version on a Cloudflare server that you keep for tests.
Deploy that server by hand, as [Run a second server](../cloudflare-reference.md#run-a-second-server)
shows, with `quaso-staging` as its three names, and create its administrator. Then add these settings to the GitHub repository:

| Setting                                                    | Meaning                              |
| ---------------------------------------------------------- | ------------------------------------ |
| Variable `STAGING_URL`                                     | The HTTPS address of the test server |
| Secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` | The Cloudflare account               |
| Secrets `STAGING_ADMIN_EMAIL` and `STAGING_ADMIN_PASSWORD` | The administrator of the test server |

Without `STAGING_URL`, the workflow does not run.

## Test large projects

This command adds a test with 50,000 strings in 30 languages to the unit tests:

```sh
QUASO_SMOKE=1 npm test
```

To measure how fast a server answers, give its address and an API key. The script only reads:

```sh
node scripts/measure.ts --url https://translate.example.com --key "$QUASO_API_KEY"
```

No GitHub workflow runs on a schedule.

## Test upgrades

Quaso must open the database of every released version. The folder `packages/service/testdata/upgrade/`
holds databases that older versions made:

```sh
npx vitest run packages/service/src/upgrade.test.ts
```

The files `v1.sqlite` and `v3.sqlite` are from before the first public version, with a schema that Quaso no
longer supports. The test checks that Quaso refuses them and does not change them. Never edit or delete a
file in this folder.

To add the database of a released version:

1. Get the source of that version in a new folder, such as
   `git worktree add --detach ../quaso-previous v1.0.120`.
2. Run `npm ci` and `npm run dev:reset` there. Upload a changed source file, import translations, and add
   people, suggestions and jobs. Use only invented data.
3. Save the answers of `/api/v1/export` and `/api/v1/status` as `vN-export.json` and `vN-status.json`.
4. Stop the server and copy `quaso.sqlite` to `packages/service/testdata/upgrade/vN.sqlite`. Describe where
   the file is from in `provenance.json`.
5. Add the file to `upgrade.test.ts`. Compare the data and the downloads after the upgrade, then test an
   upload, a job and an edit.
6. Run the upgrade test and `npm run cf:check`, then remove the folder with
   `git worktree remove ../quaso-previous`.

The scenario for the Cloudflare tests is a generated file. `npm run cf:fixtures -- --check` fails if it is
out of date, and `npm run cf:fixtures` writes it again.

## Accessibility review

Quaso aims to meet the Web Content Accessibility Guidelines (WCAG) 2.2 at level AA. Run these tests after a
change to the website:

```sh
npx vitest run packages/design-system
npx vitest run e2e/accessibility.test.ts e2e/editor.test.ts e2e/design_system.test.ts
```

They check contrast, keyboard use, focus, labels, status messages and narrow screens. They cannot find every
problem, so also check the changed page yourself:

1. Use only the keyboard. Check that you always see the focus, and that it goes to a useful place after you
   close a dialog or delete something.
2. Look at the light and the dark theme, text at 200%, a narrow screen and long text.
3. Try a language that is written from right to left, plurals and placeholders.
4. Turn on reduced motion in your system.
5. Use a screen reader, such as VoiceOver or NVDA, to translate and review a string.

## Next steps

- **[Design system](design-system.md).** Rules for components, colors and text.
- **[Release Quaso](releasing.md).** What runs after a merge into `main`.
