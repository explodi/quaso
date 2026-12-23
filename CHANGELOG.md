# Changelog

What people who use or host Quaso notice, newest first, by major and minor number. Every commit is a
version of its own, such as 1.0.120: to see all the changes between two of them, compare their tags
on GitHub.

## 1.0

The first public version.

- Translate a game from the command line with your own Gemini or Anthropic key. No server needed.
- Or run a small server where a team translates, reviews and proofreads: on Cloudflare, with Docker
  Compose, or anywhere that runs a container.
- i18next JSON v4, ICU MessageFormat, and whole Markdown documents.
- Machine translation leaves proofread text alone until its source text changes. Then it writes a new
  translation, for people to proofread again.
- Checks for placeholders, plurals, length limits, and Markdown structure.
- Context for the model: file and folder notes, a glossary, and a style guide per language.
- Move an existing project from Crowdin, or from i18next to ICU.
