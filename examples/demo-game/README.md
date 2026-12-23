# Quaso Quest

Quaso Quest is a small browser game for trying Quaso. You are a cat shaped like a croissant: collect twelve
pieces of butter, avoid the bees, and return to Biscotte before the time runs out.

The game is in French. Spanish is complete, and **English and German are empty**, so that you can translate
them.

![The character choices of Quaso Quest, and the picnic newspaper](screenshots/quaso-quest.png)

## Play

Install [Node.js](https://nodejs.org/) 22.13 or later. Then run these commands in the Quaso repository:

```sh
cd examples/demo-game
npm ci
npm run dev
```

Open `http://127.0.0.1:5173`. Choose a cat and how the newspaper talks about it, then start. Move with the
arrow keys, press <kbd>Space</kbd> to dash and <kbd>Esc</kbd> to pause. You can also click the meadow to move.

## Translate your first string

You also need Docker with Docker Compose. In the same folder, run:

```sh
npm run quaso:setup
```

The command starts a Quaso server on `http://127.0.0.1:8000`, uploads the French texts and imports the Spanish
translations. It prints an email address and a password, and saves them with an API key in `.env.quaso`. Git
ignores this file.

1. Open `http://127.0.0.1:8000` and sign in with the email address and the password.
2. Open **English**, and find `welcome.start` in `game.json`.
3. Translate `C'est parti !` to `Let's go!` and save it.
4. Download the translation:

   ```sh
   npm run quaso -- download
   ```

5. Load the game again and choose **English**. Your words are on the start button. Texts without a translation
   are still in French.

To translate everything with an LLM, save a Gemini or Claude key in **Settings → AI translation**. Then run:

```sh
npm run quaso -- translate --language en
npm run quaso -- download
```

`npm run quaso --` runs the CLI with the address and the key from `.env.quaso`. See the
[CLI reference](../../docs/cli.md) for other commands.

## See what ICU messages do

Choose **Español** in the game, then change the pronouns. The newspaper changes the whole sentence:

| Choice    | Newspaper                                                        |
| --------- | ---------------------------------------------------------------- |
| She/her   | «La alcaldesa del pícnic está lista…»                            |
| He/him    | «El alcalde del pícnic está listo…»                              |
| They/them | «La persona en la alcaldía del pícnic tiene una primera misión…» |

All three are one string, `newspaper.ready` in `game.json`:

```text
{gender, select,
  female {La alcaldesa del pícnic está lista para su primera misión: ¡mantequilla para todo el mundo!}
  male {El alcalde del pícnic está listo para su primera misión: ¡mantequilla para todo el mundo!}
  other {La persona en la alcaldía del pícnic tiene una primera misión: ¡mantequilla para todo el mundo!}
}
```

Open **Voir le message ICU** under the newspaper to see the current message and its values. To translate such a
string, keep the words `female`, `male` and `other`, and translate the text in each case. See
[Gender, plurals and other variants](../../docs/variants.md).

## Where the code is

| File                                    | Contents                                                           |
| --------------------------------------- | ------------------------------------------------------------------ |
| `quaso.config.json`                     | The source files, the languages, the `gender` argument and a limit |
| `src/locales/fr/`                       | The French source files                                            |
| `src/locales/fr/game.descriptions.json` | Descriptions for translators and the LLM                           |
| `src/locales/es/`                       | The complete Spanish translation                                   |
| `src/i18n.js`                           | Loads the files, and uses French for a missing text                |
| `src/game.js`                           | The rules of the game                                              |
| `src/main.js`                           | Drawing, controls and the places that show text                    |
| `scripts/setup.mjs`                     | The steps of `npm run quaso:setup`                                 |
| `.github/workflows/`                    | Example workflows that upload and download                         |

The game never contacts Quaso. It reads the JSON files that the CLI writes. The config file has
`"untranslated": "omit"`, so a missing text stays out of the file and the game shows the French one with French
plural rules.

`npm test` checks the rules and the translations. `npm run build` writes a website to `dist/`.

## Stop or reset the server

To stop the server and keep your translations:

```sh
docker compose down
```

To start it again, run `docker compose up -d`. You can run `npm run quaso:setup` again at any time: it keeps your
translations.

To delete the server's data, with **all translations and accounts**:

```sh
docker compose down -v
```

The server is only for your own computer, and everyone knows its setup key. For a real server, follow
[Deploy with Docker Compose](../../docs/deploy-docker.md).

## Next steps

- **[Connect your repository to a server](../../docs/add-to-your-game.md).** Use Quaso in your own repository.
- **[Choose how to run Quaso](../../docs/choose-how-to-run.md).** With or without a server.
- **[Translate in CI](../../docs/ci.md).** Upload and download with every change.
