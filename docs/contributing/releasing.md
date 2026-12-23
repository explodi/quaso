# Release Quaso

Every push to `main` that passes all checks becomes a Quaso version. This page says what the numbers mean,
how to publish a version, and how to set up publishing for a fork.

To raise the minor number, run this command and merge the change:

```sh
npm version minor --no-git-tag-version
```

## What the numbers mean

A version has three numbers, such as `1.0.120`:

| Number | Example | Changes when                                                                |
| ------ | ------- | --------------------------------------------------------------------------- |
| Major  | `1`     | A maintainer raises it, because something that people use works differently |
| Minor  | `0`     | A maintainer raises it, to announce a set of new features                   |
| Patch  | `120`   | Every commit. It is the number of commits in the history of `main`.         |

The patch number never goes back to zero: `1.1.121` can follow `1.0.120`. A push with several commits
publishes only the last one, so some numbers do not exist.

A higher patch number can add a feature as well as fix a bug. While the major number stays the same,
config files, commands, API requests and stored data keep working.

The root `package.json` holds the major and minor numbers, followed by `.0`. A build that says `1.0.0` was
made by hand from the source.

## Find a version

The CLI, the image and the Git tag of a version come from one commit:

| What    | Where                                                          |
| ------- | -------------------------------------------------------------- |
| CLI     | `npm install --save-dev @quaso-i18n/cli@1.0.120`               |
| Image   | `explodi/quaso:1.0.120`                                        |
| Source  | `git checkout v1.0.120`                                        |
| Changes | `https://github.com/explodi/quaso/compare/v1.0.110...v1.0.120` |

`npx quaso version` prints the version of the CLI. A server shows its version at `/healthz` and on the
**Instance** page.

The image has three more tags, which move. The tag `1.0` is the newest `1.0` version, `1` is the newest
version 1, and `latest` is the newest of all.

## Publish a version

1. Describe the changes that users or operators notice in `CHANGELOG.md`, in the same pull request.
2. Merge the pull request into `main`.
3. Open the **Release** workflow on GitHub and wait until it is green.

The workflow `.github/workflows/release.yml` counts the commits and runs every check. Then it pushes the
image to Docker Hub, publishes the CLI to npm, and tags the commit. The tag `v1.0.120` means that the image
and the CLI of that version exist.

The workflow also publishes what the [Cloudflare guide](../deploy-cloudflare.md) needs. If only that part
fails, the version still gets its tag and the run is red.

### If a run fails

- **A check failed.** Nothing was published. Correct the problem in a new commit, which gets the next number.
- **Docker Hub or npm failed.** Choose **Re-run failed jobs**. The run does not publish an npm version
  again. It stops if a later version that contains this commit is already published.

### Raise the major or minor number

Run one of these commands and merge the change to the root `package.json` and `package-lock.json`:

```sh
npm version minor --no-git-tag-version
npm version major --no-git-tag-version
```

### Announce a version

The workflow makes no GitHub release, because a release sends an email to everyone who watches the
repository. To announce a version that is already published:

```sh
gh release create v1.1.140 --verify-tag --title "Quaso 1.1" --generate-notes
```

### Update the sample game

Quaso Quest in `examples/demo-game` uses one fixed version of the CLI and the image. To change it:

1. Run `npm install --save-dev --save-exact @quaso-i18n/cli@1.0.120` in `examples/demo-game`.
2. Set the same number for the image in its `compose.yaml`.
3. Run `npm run test:demo` in the root folder, then play the game.

## Publish the first version

The maintainer of `explodi/quaso` does these steps by hand, one time.

Before the merge into `main`:

1. Check that the secrets `DOCKERHUB_USERNAME` and `DOCKERHUB_TOKEN` are still valid. Check too that npm
   still trusts `release.yml` for `@quaso-i18n/cli`.
2. Turn publishing on:

   ```sh
   gh variable set PUBLISH --body true --repo explodi/quaso
   ```

   If you set it after the merge, run the **Release** workflow again. Leave no time between the two: until
   the first version is out, `npm install @quaso-i18n/cli` installs an old test build.

The first **Release** run ends red, because npm does not know `@quaso-i18n/cloudflare` yet. The image, the
CLI and the tag are published by then, but not the website. Create the package from the files that the run built. You need npm
11.15 or later:

```sh
gh run download <run-id> --repo explodi/quaso --name cloudflare-npm --dir cloudflare-npm
cd cloudflare-npm
npm publish --access public
npm trust github @quaso-i18n/cloudflare --file release.yml --repo explodi/quaso --allow-publish
```

Then choose **Re-run failed jobs**. npm cancels the trust if the workflow publishes nothing within two days,
so merge another change in that time. Until this step is done, the Cloudflare guide does not work.

Test the [Cloudflare guide](../deploy-cloudflare.md) on a real account before you announce the version.

After that, in this order. Replace `1.0.N` with its number:

1. Check the npm package, the image and the new tag `v1.0.N`:

   ```sh
   npm view @quaso-i18n/cli dist-tags
   docker run --rm explodi/quaso:latest version
   git ls-remote --tags https://github.com/explodi/quaso v1.0.N
   ```

2. [Update the sample game](#update-the-sample-game) and merge the change. Do this before you delete image
   tags, because the game still uses an old one.
3. Remove the old npm tags:

   ```sh
   npm dist-tag rm @quaso-i18n/cli main
   npm dist-tag rm @quaso-i18n/cli next
   ```

4. Mark the old npm versions as deprecated. Do not do this before the first version is out: npm hides a
   package from its search when all its versions are deprecated.

   ```sh
   npm deprecate "@quaso-i18n/cli@<1.0.1" "Pre-release build. Install the latest version."
   ```

5. Delete the old Docker Hub tags that start with `sha-` or `1.0.0-rc.`.
6. Delete the old GitHub release and its tag:

   ```sh
   gh release delete v1.0.0-rc.2 --cleanup-tag --repo explodi/quaso
   ```

7. On the day of the launch, announce the version:

   ```sh
   gh release create v1.0.N --verify-tag --title "Quaso 1.0" --notes "Your text"
   ```

Two settings do not depend on the version. Turn on private vulnerability reporting in the GitHub
repository, because `SECURITY.md` sends people there. Write a contact address in `CODE_OF_CONDUCT.md`.

## Set up publishing for a fork

In a fork, the workflow runs the checks and publishes nothing until you turn publishing on.

1. In `packages/cli/package.json` and `packages/cloudflare/package.json`, set `name` to an npm package name
   that you own. Run `npm install`, and commit `package-lock.json` too.
2. Publish each package one time by hand, because npm trusts a workflow only for a package that exists. You
   need npm 11.15 or later:

   ```sh
   node scripts/stamp_version.ts
   GITHUB_REPOSITORY=yourname/quaso npm run build:cli
   cd packages/cli/dist
   npm publish --access public
   npm trust github @yourname/quaso-cli --file release.yml --repo yourname/quaso --allow-publish
   ```

   For the Cloudflare package, use `QUASO_IMAGE=yourname/quaso npm run build:cloudflare` and the folder
   `packages/cloudflare/dist`. Then undo the change to the root `package.json`.

3. On the npm website, open **Settings → Publishing access** for the package. Choose **Require two-factor
   authentication and disallow tokens**.
4. Add the repository secrets `DOCKERHUB_USERNAME` and `DOCKERHUB_TOKEN`. The token needs permission to read
   and write the image. The image is `<GitHub owner>/quaso`, or the value of the repository variable
   `DOCKERHUB_IMAGE`.
5. Set the repository variable `PUBLISH` to `true`. Remove it to stop publishing.

### Publish the website

The **Release** workflow publishes the project website to GitHub Pages after it publishes a version, so the
pages never name a version that does not exist. In a private repository it only builds the site. To publish
the website alone, run the **Website** workflow.

In the **Pages** settings of the repository, choose **GitHub Actions** as the source. The workflow gets the
address from these settings. To build for another host, set `SITE_URL` to the public address of the site, and
`SITE_REPOSITORY_URL` to the address of your repository.

## Next steps

- **[Set up a development environment](README.md).** Run Quaso from source.
- **[Test a change](testing.md).** The checks that the workflow runs, and how to run them yourself.
