# Quaso on Cloudflare

This package holds the parts that run Quaso on Cloudflare: the Worker, which serves the website, community
reads and published files, and the Durable Object, which starts and stops the server's container. It is not on npm. Wrangler builds it
from this folder when someone deploys.

- **[Deploy on Cloudflare](../../docs/deploy-cloudflare.md).** Run your own server.
- **[Work on this package](../../docs/contributing/cloudflare.md).** Run it on your computer, test a change, and learn
  the rules to keep.
