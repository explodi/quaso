# Contributing to Quaso

You need Git and Node.js, at the version in `.nvmrc`. You do not need Docker, an account, or an API
key.

```sh
git clone https://github.com/explodi/quaso.git && cd quaso
npm ci
npm run dev     # Quaso with sample data. Open the address it prints to sign in.
npm run check   # Formatting, lint, types, and tests: run it before you open a pull request.
```

The [development guide](docs/contributing/README.md) says where things are and which conventions the
code follows. The [testing guide](docs/contributing/testing.md) lists the browser and Cloudflare tests.

## Pull requests

- Keep each change small. Write the description for people who use or host Quaso: it becomes the commit
  message and the release notes. Leave it empty if the change needs no release.
- Say in a comment how you checked the change, with screenshots if people can see it.
- Add a test for a bug you fix.
- Give a reason for each new dependency.
- Never edit a released database migration. Follow
  [Adding a migration](docs/contributing/README.md#adding-a-migration) to add one.

Report a security problem [privately](SECURITY.md), not in an issue or a pull request.

## Code of conduct

Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).
