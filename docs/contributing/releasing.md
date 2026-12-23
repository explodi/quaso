# Release Quaso

A pull request merged into `main` becomes a Quaso version when all checks pass. This page says what the numbers mean,
how to publish a version, and how to set up publishing for a fork.

To raise the major or minor number, see [the steps](#raise-the-major-or-minor-number).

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

1. Write the pull request's description for people who use or host Quaso. Say when operators must add something
   to their own `wrangler.jsonc` or `compose.yaml`.
2. Merge the pull request into `main`.
3. Open the **Release** workflow on GitHub and wait until it is green.

The workflow `.github/workflows/release.yml` counts the commits and runs every check. Then it pushes the
image to Docker Hub, publishes the CLI to npm, tags the commit, and publishes the website.

Each version gets a GitHub release. Its notes are the descriptions of the pull requests since the last version:
GitHub squashes a pull request into one commit, with the title and the description as the message. To correct
the notes later, edit the release.

The tag `v1.0.120` means that the image and the CLI of that version exist. The
[Cloudflare guide](../deploy-cloudflare.md) uses the source and the image of the newest tag, so it needs no
package of its own.

### Merge without a release

Leave the pull request's description empty. The checks run, but nothing is published, not even the website. The
change is part of the next version, whose notes do not mention it.

### If a run fails

- **A check failed.** Nothing was published. Correct the problem in a new commit, which gets the next number.
- **Docker Hub or npm failed.** Choose **Re-run failed jobs**. The run does not publish an npm version
  again. It stops if a later version that contains this commit is already published.

### Raise the major or minor number

Run one of these commands and merge the change to `package.json` and `package-lock.json`. In the description, say
what is new since the last number:

```sh
npm version minor --no-git-tag-version
npm version major --no-git-tag-version
```

### Update the sample game

Quaso Quest in `examples/demo-game` uses one fixed version of the CLI and the image. To change it:

1. Run `npm install --save-dev --save-exact @quaso-i18n/cli@1.0.120` in `examples/demo-game`.
2. Set the same number for the image in its `compose.yaml`.
3. Run `npm run test:demo` in the root folder, then play the game.

## Publish the first version

Version `1.0.118` of `explodi/quaso` is published. Its maintainer still does these steps by hand, one time:

1. Test the [Cloudflare guide](../deploy-cloudflare.md) on a real account.
2. Remove the old npm tags:

   ```sh
   npm dist-tag rm @quaso-i18n/cli main
   npm dist-tag rm @quaso-i18n/cli next
   ```

3. Mark the old npm versions as deprecated:

   ```sh
   npm deprecate "@quaso-i18n/cli@<1.0.1" "Pre-release build. Install the latest version."
   ```

4. Delete the old Docker Hub tags that start with `sha-` or `1.0.0-rc.`.

## Set up publishing for a fork

In a fork, the workflow runs the checks and publishes nothing until you turn publishing on.

1. In `packages/cli/package.json`, set `name` to an npm package name that you own. Run `npm install`, and
   commit `package-lock.json` too.
2. Publish the package one time by hand, because npm trusts a workflow only for a package that exists. You
   need npm 11.15 or later:

   ```sh
   node scripts/stamp_version.ts
   GITHUB_REPOSITORY=yourname/quaso npm run build:cli
   cd packages/cli/dist
   npm publish --access public
   npm trust github @yourname/quaso-cli --file release.yml --repo yourname/quaso --allow-publish
   ```

   Then undo the change to the root `package.json`.

3. On the npm website, open **Settings → Publishing access** for the package. Choose **Require two-factor
   authentication and disallow tokens**.
4. Add the repository secrets `DOCKERHUB_USERNAME` and `DOCKERHUB_TOKEN`. The token needs permission to read
   and write the image. The image is `<GitHub owner>/quaso`, or the value of the repository variable
   `DOCKERHUB_IMAGE`. Write its name in `deploy/cloudflare/wrangler.example.jsonc` too.
5. In **Settings → General → Pull Requests**, allow only squash merging, with **Pull request title and
   description** as the default message. The release notes come from it.
6. Set the repository variable `PUBLISH` to `true`. Remove it to stop publishing.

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
