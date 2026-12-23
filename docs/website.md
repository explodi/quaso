# Translate and review

The Quaso website is where people translate, suggest corrections and proofread. Anyone who can open it
can read the project without an account. To change something, you need an account with a role.

This page is for translators and reviewers. If you run the project, see
[Run translation jobs](manage-project.md) and [Manage people and API keys](manage-team.md).

## Join a project

Open an invite link, or create an account and choose **Become a volunteer**. Select your languages, write
a message, and choose **Send volunteer request**. An administrator reviews the request.

Your role decides what you can do:

- **Contributors** suggest translations. A manager reviews each suggestion.
- **Managers** save translations directly and review suggestions.
- **Administrators** do both, and change the project's settings.

A role can be limited to some languages.

## Pick a language

The **Overview** page lists the languages with their progress:

![The Overview page with the progress of each language](../site/public/screenshots/dashboard.webp)

Each language shows how much is translated and how much is proofread, counted in words of the source
text. Select a language to see its files, or choose **Open editor** to start. On the language page,
**Translate all** opens the whole language, and **Hide completed** hides finished files.

## Know the states

Every string has one of three states:

| State        | Color | Sign               | Meaning                                                      |
| ------------ | ----- | ------------------ | ------------------------------------------------------------ |
| Untranslated | Red   | Empty square       | There is no translation. The game gets the source text.      |
| Translated   | Green | Half-filled square | The LLM or an import wrote it. No person has proofread it.   |
| Proofread    | Blue  | Checked square     | A person saved it, approved it, or imported it as proofread. |

Three more signs can appear next to a state:

| Sign             | Name        | Meaning                                                    |
| ---------------- | ----------- | ---------------------------------------------------------- |
| Clock            | Outdated    | The source text changed after the translation was written. |
| Hourglass        | Pending     | A suggestion waits for review.                             |
| Warning triangle | QA problems | The translation fails a [quality check](checks.md).        |

The game gets green and blue translations. It never gets a suggestion that waits for review.

## Translate a string

The editor shows the files, the strings, and the string you work on:

![The editor with a string and its translation](../site/public/screenshots/editor-en.webp)

1. Select a string.
2. Read the source text, its description, and the glossary terms.
3. Enter the translation. For a plural string, fill in each form.
4. Correct the errors shown below the input. Warnings do not stop you.
5. Choose **Save** as a manager, or **Suggest** as a contributor.

The editor then opens the next string to do. It starts with untranslated strings, then outdated ones,
then the rest. To follow the order of the source files instead, change **To do first** to
**File order**.

To find a string, search for its key, its source text or its translation. Open the **All strings**
filter to see one state only. The address of the page holds your selection, so you can send it to
another person.

### Placeholders

A placeholder, such as `{{count}}` or `{name}`, is text that the game fills in. Do not translate it.
Click its chip above the input to insert it. A missing placeholder turns its chip red.

A chip such as `⟦1⟧` stands for the text of another string. Point at it to read that text.

### Plurals and other cases

In a project with ICU MessageFormat, one string can hold several cases, such as one coin and many
coins, or a woman and a man. The editor shows one field for each case, with the source text of that
case:

![The editor with one field for each grammatical case](../site/public/screenshots/editor-gender.webp)

- Your language decides the number of plural cases. The line above the fields gives example numbers for
  each one.
- Type braces and apostrophes as usual. Quaso adds the quoting that ICU needs.
- **Preview in each case** shows the finished sentence for every case.
- **Edit as text** shows the whole message with its ICU syntax.

A string can also change with a value that the source text does not show, such as the gender of a
player. The line **Can vary by** names the value. If your language needs it, select the words that
change and choose the **Vary by** button with the name of that value. Then correct each case. If your
language does not need it, write one text.

### Documents

A Markdown file is one string. Choose a view:

- **Whole file** has one input for the document.
- **Side by side** has one input next to each source paragraph.
- **Preview** shows the result with its headings, lists and links.

Keep the number and the kind of the paragraphs. Keep code and link addresses as they are.

### Suggestions from the LLM

Managers can select the **LLM suggestions** switch above the input. The LLM then writes a suggestion
below the input for each untranslated or outdated string. Click it to use it, change what you want, and
choose **Save**. These suggestions use tokens.

## Update an outdated translation

An outdated string shows what changed in the source text. You have three choices:

- Change the translation and save it.
- Choose **Approve** if the translation still fits.
- Choose **Translate with the LLM** to get a new green translation.

Quaso keeps a proofread translation that the LLM replaced. If the old source text comes back, the
proofread translation comes back too.

## Proofread translations

To proofread a language, open the editor, select **To review** in the **All strings** filter, and
choose **Approve** for each good translation. To approve several at once, select their checkboxes.

**Unapprove** makes a blue translation green again. **Delete** removes the translation.

If you are a contributor, choose **Looks good** on a green translation. A manager sees your answer in
the review queue.

## Review suggestions

Managers open **Review queue** to see every pending suggestion:

![The review queue with pending suggestions](../site/public/screenshots/review.webp)

Filter by language, file, person or status. Compare the source text, the current translation and the
suggestion, then choose **Approve** or **Reject**. You can add a comment to a rejection. To review
several suggestions together, select their checkboxes.

An approved suggestion becomes the blue translation. Other pending suggestions for the string close.

Contributors follow their own suggestions in **My contributions**, and can choose **Withdraw** there.

If another person changes a translation while you edit it, the editor shows both versions. Choose
**Use their version** or **Save mine over it**.

## Ask a question

Open the **Comments** tab of a string to discuss it. Everyone who can open the website can read the
comments. If the source text itself is wrong or unclear,
select **Problem in the source text** before you post. Managers find these
reports in **Source issues**.

On **Overview**, choose **Request a language** or **Vote for this language** if the project accepts
language requests.

## Keyboard shortcuts

Press <kbd>?</kbd> outside an input to see this list in the editor. On a Mac, use <kbd>⌘</kbd> for
<kbd>Ctrl</kbd> and <kbd>⌥</kbd> for <kbd>Alt</kbd>, except in the placeholder shortcut.

| Keys                                                                                                   | Action                                           |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------------ |
| <kbd>Ctrl</kbd>+<kbd>Enter</kbd>                                                                       | Save or suggest, then open the next string to do |
| <kbd>Alt</kbd>+<kbd>↓</kbd> or <kbd>Alt</kbd>+<kbd>↑</kbd>                                             | Open the next or previous string                 |
| <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>↓</kbd> or <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>↑</kbd>           | Open the next or previous string to do           |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>C</kbd>                                                          | Copy the source text into the input              |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Enter</kbd>                                                      | Put the LLM suggestion into the input            |
| <kbd>Alt</kbd>+<kbd>1</kbd> to <kbd>9</kbd>; on a Mac, <kbd>Control</kbd>+<kbd>1</kbd> to <kbd>9</kbd> | Insert the placeholder with that number          |
| <kbd>↑</kbd>, <kbd>↓</kbd>, <kbd>Home</kbd>, <kbd>End</kbd>                                            | Move in the string list                          |
| <kbd>Space</kbd>                                                                                       | Select the string in the list, to change several |
| <kbd>Esc</kbd>                                                                                         | Close a dialog                                   |

To change the colors of the website, choose **Light theme**, **Dark theme** or **System theme** in the
header.

## Next steps

- **[Quality checks](checks.md).** What each error and warning means, and how to correct it.
- **[Gender, plurals and other variants](variants.md).** How strings with several cases work.
- **[How translation works](concepts.md).** What happens when the source text changes.
