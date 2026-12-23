# Translate in CI

Quaso runs in every continuous integration (CI) system that has Node.js 22.13 or later. Copy a
workflow from this page, and each change to your source text opens a pull request with the new
translations. The first two sections need no server.

The commands on this page are tested. The workflow files are checked for errors, but they have not run
on GitHub or GitLab yet.

Before you start, commit `quaso.config.json`, `quaso.lock.json`, your `package.json` file with the
`@quaso-i18n/cli` package, and your npm lock file.

## Translate without a server

Add your LLM key as the repository secret `GEMINI_API_KEY`. Then save this file as
`.github/workflows/translate.yml`, and change `src/locales/en/` to your source folder:

```yaml
name: Translate
on:
  push:
    branches: [main]
    paths: ["src/locales/en/**", "quaso.config.json"]
  workflow_dispatch:
permissions:
  contents: write
  pull-requests: write
concurrency: translate
jobs:
  translate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 24
      - run: npm ci
      - run: npx quaso translate
        env:
          GEMINI_API_KEY: ${{ secrets.GEMINI_API_KEY }}
      - uses: peter-evans/create-pull-request@v8
        with:
          branch: quaso/translations
          title: Update translations
          commit-message: Update translations
```

In the settings of your repository, open **Actions → General** and select **Allow GitHub Actions to
create and approve pull requests**.

The pull request contains the translation files and `quaso.lock.json`. **Merge both together.** Without
the lock file, the next run cannot tell which translations are old. Merge soon: until then, each run
translates the same strings again and uses tokens.

If one string fails the quality checks, the command ends with exit code 6 and the job stops before the
pull request. To open the pull request with the finished translations, replace the `translate` step
with this one:

```yaml
- run: npx quaso translate || [ $? -eq 6 ]
  env:
    GEMINI_API_KEY: ${{ secrets.GEMINI_API_KEY }}
```

The next run tries the failed strings again. The check in the next section finds them too.

GitHub does not start your other workflows for this pull request until a person with write access
chooses **Approve workflows to run** in it. See
[GitHub's guide to workflow triggers](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow).

## Check a pull request

The `status` command compares your source files, your translation files and the lock file. It needs no
server and no key, so it also works for pull requests from forks. Add this step after `npm ci`:

```yaml
- run: npx quaso status --fail-on untranslated,outdated
```

The step fails with exit code 7 and names the languages:

```text
--fail-on untranslated,outdated: met (de: 1 outdated, fr: 1 outdated, ja: 1 outdated)
```

When your config file names a server in `hostname`, add the `--local` option.

## Translate with a server

Create a key with the **upload** scope in **Account → API keys**, signed in as an administrator. Save
it as the repository secret `QUASO_API_KEY`, and save your server's address as the repository variable
`QUASO_HOSTNAME`. Then use this workflow:

```yaml
name: Translate
on:
  push:
    branches: [main]
    paths: ["src/locales/en/**", "quaso.config.json"]
  workflow_dispatch:
permissions:
  contents: write
  pull-requests: write
concurrency: translate
env:
  QUASO_HOSTNAME: ${{ vars.QUASO_HOSTNAME }}
  QUASO_API_KEY: ${{ secrets.QUASO_API_KEY }}
jobs:
  translate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 24
      - run: npm ci
      - run: npx quaso upload --wait
      - run: npx quaso download --overwrite-local
      - uses: peter-evans/create-pull-request@v8
        with:
          branch: quaso/translations
          title: Update translations
          commit-message: Update translations
          add-paths: src/locales/**
```

The upload starts a translation job on the server, and `--wait` waits for its end. The download then
replaces the translation files in the checkout.

**The `--overwrite-local` option replaces edits that you made in the translation files.** A new
checkout has no record of earlier downloads, so the CLI cannot tell your edits from old translations.
Send such edits to the server first: see
[Protect edits in your repository](add-to-your-game.md#protect-edits-in-your-repository).

To pick up what people proofread since the last change, start the workflow by hand: open **Actions →
Translate → Run workflow**.

## Hold a release

Add this step to your release job. It stops the release while a string is untranslated or was
translated from older source text:

```yaml
- run: npx quaso status --fail-on untranslated,outdated
```

The `--fail-on` option does not check quality problems. See
[`quaso status`](cli.md#quaso-status) for what it counts.

## Use GitLab CI

Add your LLM key as the masked CI/CD variable `GEMINI_API_KEY`. This job translates after each change
on the default branch and keeps the changed files as an artifact:

```yaml
translate:
  image: node:24
  rules:
    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH
      changes: ["src/locales/en/**/*", "quaso.config.json"]
  script:
    - npm ci
    - npx quaso translate
  artifacts:
    paths: ["src/locales/", "quaso.lock.json"]
```

GitLab has no built-in step that opens a merge request from a job. Download the artifact and commit it,
or push a branch from the job with a project access token.

## Work in a subfolder

If your game is not at the root of the repository, set the folder for every `run` step:

```yaml
defaults:
  run:
    working-directory: apps/game
```

The `paths` and `add-paths` values still start at the root of the repository.

## Next steps

- **[Exit codes](cli.md#exit-codes).** What each code means for your job.
- **[What translation costs](cost.md).** Estimate a run before you turn on the workflow.
- **[Connect your repository to a server](add-to-your-game.md).** Paths, languages and local edits.
