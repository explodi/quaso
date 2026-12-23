# Quaso on Cloudflare

Run [Quaso](https://github.com/explodi/quaso) in your own Cloudflare account. This package holds the Worker, the
website and example files. You deploy them with Wrangler, which npm installs with it.

**Anyone who can open your server's address can read its text.** Only people you approve can change it.

You need Node.js 22.19 or later, and a Cloudflare account on the Workers Paid plan with R2 turned on:

```sh
mkdir quaso && cd quaso
npm init -y
npm install --save-exact @quaso-i18n/cloudflare
cp node_modules/@quaso-i18n/cloudflare/example/* .
mv gitignore .gitignore
echo "SETUP_KEY=$(openssl rand -hex 16)" > setup.env
npx wrangler deploy --secrets-file setup.env
```

Open the address that Wrangler prints, and enter the setup key from `setup.env`.

To update, install the new version, put the same number on the `"image"` line in `wrangler.jsonc`, and run
`npx wrangler deploy`. Do not copy the example files again: they would replace your settings.

[Deploy on Cloudflare](https://github.com/explodi/quaso/blob/main/docs/deploy-cloudflare.md) explains each step,
the cost and your own domain.
