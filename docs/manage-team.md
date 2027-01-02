# Manage people and API keys

An administrator decides who can translate, in which languages, and which programs can use the server.
This page covers roles, invitations, API keys and lost passwords.

**Everyone who can open your Quaso server can read its text without an account.** Roles control who can
change it. See [Security and privacy](security.md).

## Choose a role

| Role          | Can do                                                                                       |
| ------------- | -------------------------------------------------------------------------------------------- |
| No role       | Read the project, ask to become a volunteer, ask for a language                              |
| Contributor   | Suggest translations and corrections, and comment                                            |
| Manager       | Save and proofread translations, review suggestions, run jobs, keep the glossary and context |
| Administrator | Everything, including settings, people, uploads, downloads and backups                       |

You can limit contributors and managers to some languages. An administrator works in every language.

## Invite people

![The Team page](../site/public/screenshots/team.webp)

1. Open **Team** and choose **Invite someone**.
2. Choose a role and the languages.
3. Choose **Create invite link** and copy the link.
4. Send the link to one person in a private message.

Each link works once and expires after seven days. Quaso does not send the link by email. To cancel a
link, choose **Revoke invite**.

## Answer volunteer requests

Share your Quaso home page with players. To write your own invitation or change its colors, open
**Settings → Project details** and set **Welcome message** and **Home page colors**.

Players can choose **Join the team**, pick a language and sign in to send a request. To answer one,
open **Team**, choose **Review volunteer access** and check the role and languages. Then choose
**Approve volunteer** or **Reject request**.

## Change or remove a person

On **Team**, choose **Manage access** next to the person. Change the role or the languages and choose
**Save member**, or choose **Remove member**. Accepted translations stay. You cannot remove the last
administrator.

## API keys

The CLI and CI jobs sign in with an API key. To create one:

1. Sign in as an administrator.
2. Open **Account → API keys**.
3. Enter a name, such as `GitHub Actions`, and choose the **upload** or **read** scope.
4. Choose **Create API key** and copy the key. Quaso shows it only once.

A key can do what its scope allows **and** what the role of the person who created it allows:

| Scope    | With an administrator's key                                                             |
| -------- | --------------------------------------------------------------------------------------- |
| `read`   | `quaso status` and `quaso download`                                                     |
| `upload` | The same, and `quaso upload`, `quaso import`, `quaso translate`, `quaso convert-to-icu` |

A key from a manager can start translation jobs in the manager's languages. It cannot upload or
download. If you change the role of a person or delete the account, the keys of that person change too.

Give each program its own key. To stop a key, choose **Revoke key**. An administrator sees the keys of
all people in **Settings → API keys**.

You can also create a key without the website, on a server that runs with Docker Compose. Stop the server
first:

```sh
docker compose stop quaso
docker compose run --rm quaso token create --name ci --scope upload
docker compose up -d
```

The second command prints the key once. A key from this command depends only on its scope, not on a
person.

## Help a person who cannot sign in

If your server sends email, the person can use the reset link on the sign-in page. Without email:

1. Open **Team** and choose **Manage access** next to the person.
2. Choose **Create reset link** and copy the link.
3. Send it in a private message. The link works for seven days.

A new password ends the person's open sessions. For an account whose email address was never verified,
the reset also removes linked GitHub and Discord sign-ins. The person can link them again in
**Account**.

## Change your own account

Open **Account** to change your name, email address or password, and to link GitHub or Discord. To
delete your account, choose **Delete my account**. Your accepted translations stay, with the author
**Deleted user**.

## Next steps

- **[Connect your repository to a server](add-to-your-game.md).** Use the key with the CLI.
- **[Translate in CI](ci.md).** Use the key in a workflow.
- **[Run translation jobs](manage-project.md).** Translate every language, then proofread.
