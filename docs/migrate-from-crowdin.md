# Migrate from Crowdin

Quaso reads your `crowdin.yml` file and the translations in your repository. With a server, it also keeps
the difference between approved and unapproved translations. Your Crowdin project does not change.

Work on a copy or a branch of your repository until you have compared the result.

## Without a server

If your translations are in your repository, three commands are enough. Run them in the folder with
`crowdin.yml`:

```sh
npm install --save-dev @quaso-i18n/cli
npx quaso init --from-crowdin
npx quaso status
```

The second command writes `quaso.config.json` and prints it. The third one counts what you have:

```text
Language       Untranslated  Green  Blue  Outdated  Pending  QA  Translated • Proofread
de     German             1      1     0         0        0   0  66% • 0%
```

Crowdin writes the source text where a translation is missing. Quaso counts such a value as untranslated.
To translate the rest, set your LLM key and run `npx quaso translate`, as in
[Translate your first language](quickstart.md).

The rest of this page is for a team with a server.

## Compare the words

| Crowdin         | Quaso                                                   |
| --------------- | ------------------------------------------------------- |
| Translated      | Green: translated                                       |
| Approved        | Blue: proofread                                         |
| Pre-translate   | **Auto-translate**                                      |
| Suggestion      | Suggestion, until a manager approves it                 |
| Obsolete source | A full upload hides the file and keeps its translations |

The import does not bring comments, tasks, accounts, history, screenshots or translation memory.

## Convert the config file

Set up a server and connect the CLI: see [Translate with your team](quickstart-team.md). Before you upload,
clear **Automatically translate on upload** in **Settings → AI translation**, so that the LLM does not
translate what you are about to import. Then convert the file:

```sh
npx quaso init --from-crowdin
```

Check these points in `quaso.config.json`:

- **Languages.** Quaso finds them in your translation folders. If there are none, name them, such as
  `--languages es,fr,zh-Hans`.
- **Folder names.** If the folder for Simplified Chinese is `zh`, use
  `--language-mapping zh-Hans=zh`.
- **Paths.** The pattern `**/%original_file_name%` keeps the folders under your source folder.
  `%original_path%` needs `preserve_hierarchy: true`.
- **Warnings.** Quaso reports a pattern that it cannot convert and leaves it out. Write that entry by
  hand: see [`files`](config-file.md#files).

The command needs `base_path: .` in `crowdin.yml`, or no `base_path`. It never copies your Crowdin token.

## Upload the source files

Check the list of files, then upload them:

```sh
npx quaso upload --dry-run
npx quaso upload
```

## Export from Crowdin twice

Export the approved translations and all translations into two new folders. These are commands of the
Crowdin CLI:

```sh
mkdir -p /tmp/crowdin-approved /tmp/crowdin-all
crowdin download translations --base-path /tmp/crowdin-approved --all --preserve-hierarchy --export-only-approved --skip-untranslated-strings
crowdin download translations --base-path /tmp/crowdin-all --all --preserve-hierarchy
```

Check one path. If `translation` in your config file is `src/locales/{lang}/{path}`, the first folder must
hold a file such as `/tmp/crowdin-approved/src/locales/es/common.json`.

See the [Crowdin CLI reference](https://crowdin.github.io/crowdin-cli/commands/crowdin-download-translations)
for these options.

## Import approved translations first

Import the approved ones as blue, then the rest as green:

```sh
npx quaso import --as blue --from /tmp/crowdin-approved
npx quaso import --as green --from /tmp/crowdin-all
```

To see the numbers first, add `--dry-run` to each command. The second import keeps every blue translation.
Do not add `--overwrite`.

Quaso refuses values that fail its [quality checks](checks.md), such as a Polish plural without its `few`
form. It lists them, imports the rest, and ends with exit code 6. To import them too, add
`--allow-qa-errors`, then translate the green ones again with `npx quaso translate --qa`.

Values that are the same as the source text are left out. If a name such as "Quaso" must stay the same,
import its file again with `--keep-identical`.

## Compare the result

Download the translations and look at the difference:

```sh
npx quaso status
npx quaso download --overwrite-local
git diff
```

Check one approved string, one unapproved string, one plural and one file in a subfolder. The first
download can change the formatting of a file, because Quaso follows the format of the source file. Then
test your game.

The numbers can differ from Crowdin: Quaso counts a plural with all its forms as one string.

## Bring your AI prompt

Do not copy a Crowdin prompt as it is. Keep Quaso's default prompt, and put your own text in these
settings:

| In your Crowdin prompt   | In Quaso                                                                                        |
| ------------------------ | ----------------------------------------------------------------------------------------------- |
| Project description      | **Settings → Project details**                                                                  |
| Rules for tone and style | **Settings → AI translation → Project instructions**                                            |
| Rules for one language   | **Settings → Languages → Language instructions**                                                |
| File context             | A [context file](context-files.md), or **Settings → Context**                                   |
| Glossary                 | The **Glossary** page. Enter the terms again.                                                   |
| Other languages          | **Settings → AI translation → Reference languages**                                             |
| Translation memory       | **Include identical proofread strings**, and **Reuse translations of identical source strings** |
| Screenshots              | Not available. Describe the screen in a description or a context file.                          |

If you do need your own prompt, open **Advanced: prompt and performance** and then
**Prompt placeholders**. The list shows every placeholder, such as `%glossary%`. The `%strings%`
placeholder is required.

## Switch the team

1. Translate one file into one language, and ask a person who speaks it to check the result.
2. Select **Automatically translate on upload** again.
3. Invite your translators: see [Manage people and API keys](manage-team.md).
4. Replace the Crowdin steps in your CI: see [Translate in CI](ci.md).
5. Stop editing in Crowdin. Keep the two exports until everyone is happy with the result.

## Next steps

- **[Translate and review](website.md).** Show your translators the editor.
- **[Run translation jobs](manage-project.md).** Translate every language at once.
- **[How translation works](concepts.md).** What green and blue mean for a download.
