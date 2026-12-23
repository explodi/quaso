# Run translation jobs

A manager or an administrator starts translation jobs on the website, follows them, and keeps the terms
and instructions that the LLM reads. This page is about the project. For accounts, roles and keys, see
[Manage people and API keys](manage-team.md).

## Connect an LLM

Jobs need an API key for Gemini or Claude. As an administrator:

1. Open **Settings → AI translation**.
2. Enter the key for Google Gemini or Anthropic Claude, and choose **Set key**.
3. Choose **Test Gemini key** or **Test Anthropic Claude key**.
4. Choose a **Model**, or keep the default. Then choose **Save AI settings**.

![The AI translation settings](../site/public/screenshots/settings-ai.webp)

People can also translate by hand without an LLM key.

## Start a job

1. Choose **Auto-translate** on **Overview**, on a language page or in the editor.
2. Select languages and files. The dialog starts with the page you came from.
3. Under **Which strings**, keep **Untranslated only**, or choose **Also re-translate green
   translations**.
4. Keep **Update outdated translations** selected to translate changed source text again.
5. Read the estimate of strings, words, requests and tokens.
6. Choose **Start translation**.

The LLM writes green translations, and the next download includes them. A job never changes a proofread
translation of the current source text.

**A job also rewrites an outdated proofread translation.** People proofread it for source text that no
longer exists. Quaso keeps the old translation, and it comes back as proofread if that source text
returns. To leave outdated translations alone, clear **Update outdated translations**.

## Translate after each upload

An upload starts a job for new and changed strings when a key is set. Two settings in
**Settings → AI translation** control this:

- **Automatically translate on upload** starts the job for new strings.
- **Update outdated translations** includes the strings whose source text changed.

Both are on by default. The settings do not change the jobs that you start by hand.

## Follow a job

Open **Jobs** to see the current and recent jobs:

![The Jobs page](../site/public/screenshots/jobs.webp)

Open a job to see how many strings it translated, and why the others failed. **Cancel job** stops the
rest and keeps the finished translations. To try failed strings again, start a new job for the same
languages.

A job pauses when the provider refuses the key, or when the project reaches its token budget. It goes on
after an administrator corrects the key or raises the budget.

## Watch the cost

The **Usage** page shows requests and tokens for each day or month, language and model. To set a limit,
enter a **Monthly token budget** in **Settings → AI translation**. Quaso counts the tokens of both
providers together. See [What translation costs](cost.md) for prices.

## Keep terms the same

The **Glossary** page holds the words that must be the same everywhere:

![The glossary](../site/public/screenshots/glossary.webp)

1. Choose **Add term** and enter the term in the source language.
2. Choose **Use a translation** and enter it, or choose **Never translate**.
3. Choose **Save term**.

The LLM and the editor both show matching terms. A translation without the term gets a warning.

To find terms in your files, choose **Suggest glossary terms**, then **Start analysis**. Accept or
dismiss each candidate in the report. After you accept a term, use the **Re-translate** button to update
the green translations that do not use it.

## Give the LLM instructions

As an administrator, tell the LLM about the project in three places:

- **Settings → Project details**: what the game is.
- **Settings → AI translation → Project instructions**: rules for every language.
- **Settings → Languages → Language instructions**: rules for one language, such as how to address the
  player.

On a language page, **Draft style guide** writes language instructions from your proofread translations.
Check them, then choose **Save language instructions**.

For notes about files and folders, see [Give the LLM context](context-files.md). If your repository keeps
these settings, change them there: the next upload replaces the values on the website.

## Compare the meaning

Quality checks find broken placeholders, not wrong words. To ask the LLM to compare translations with the
source text, choose **Check meaning**, then **Start analysis**. Each finding becomes a warning on the
string. The check changes no translation.

To run the check after each save, select **Automatically compare translation meaning** in
**Settings → AI translation**. It is off by default and uses tokens.

## Add a language

Add the language to `languages` in `quaso.config.json` and upload. You can also add it in
**Settings → Languages**, but `quaso download` writes only the languages in the config file.

To let people ask for languages, select **Let members request and vote for languages** in
**Settings → Language requests**.

## Next steps

- **[Manage people and API keys](manage-team.md).** Invite translators and create keys for CI.
- **[Give the LLM context](context-files.md).** Get better translations with short notes.
- **[Server settings](configuration.md).** Every setting and its default value.
