# Security policy

## Report a vulnerability

Report it privately, not in a public issue: open the repository's **Security** tab and choose
**Report a vulnerability**. Include the Quaso version, how you run it (only the CLI, Cloudflare,
Docker Compose, or somewhere else), and the steps to reproduce the problem.

Maintainers answer in the report, and publish the fix together with an advisory. They credit you if
you want it.

## Supported versions

Only the newest version gets fixes. If you can, update before you report, and check that the problem
is still there.

## Before you put an instance online

Quaso instances are public: anyone who can open the address can read the source text, the
translations, and their history. Only people you approve can change them. To keep unreleased text
private, use the CLI without a server, or put the instance behind a VPN or an access proxy.
