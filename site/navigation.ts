// SPDX-License-Identifier: MIT
/**
 * The documentation's sidebar: groups of Markdown files in docs/, in reading order. Each
 * page is listed by its path relative to docs/ and named by its first heading.
 *
 * Every page in docs/ must appear here exactly once: the build fails otherwise, so a new
 * page can't end up unreachable from the sidebar.
 */
export interface NavigationGroup {
  title: string;
  sources: string[];
  /** Closed in the sidebar until the reader opens it, and ranked last in the search. */
  collapsed?: boolean;
}

export const NAVIGATION: NavigationGroup[] = [
  {
    title: "Start",
    sources: [
      "README.md",
      "choose-how-to-run.md",
      "quickstart.md",
      "quickstart-team.md",
      "concepts.md",
    ],
  },
  {
    title: "Translate your game",
    sources: [
      "frameworks.md",
      "translate-with-the-cli.md",
      "add-to-your-game.md",
      "ci.md",
      "context-files.md",
      "variants.md",
      "cost.md",
    ],
  },
  { title: "Work as a team", sources: ["website.md", "manage-project.md", "manage-team.md"] },
  {
    title: "Host Quaso",
    sources: [
      "deploy-cloudflare.md",
      "cloudflare-reference.md",
      "deploy-docker.md",
      "deploy-anywhere.md",
      "backups.md",
      "operations.md",
      "security.md",
    ],
  },
  { title: "Move to Quaso", sources: ["migrate-from-crowdin.md", "move-to-icu.md"] },
  {
    title: "Reference",
    sources: [
      "cli.md",
      "config-file.md",
      "file-formats.md",
      "checks.md",
      "configuration.md",
      "api.md",
    ],
  },
  { title: "Help", sources: ["troubleshooting.md", "faq.md"] },
  {
    title: "Contribute",
    collapsed: true,
    sources: [
      "contributing/README.md",
      "contributing/architecture.md",
      "contributing/testing.md",
      "contributing/cloudflare.md",
      "contributing/design-system.md",
      "contributing/releasing.md",
    ],
  },
];

/**
 * Guides that moved, so published links keep working: the old Markdown file to the new one,
 * both relative to docs/. The new one may name a heading. The build writes a page at the old
 * address that leads to the new one, and fails when the new one is missing.
 */
export const MOVED: Record<string, string> = {
  "move-from-crowdin.md": "migrate-from-crowdin.md",
  "releasing.md": "contributing/releasing.md",
  "translate-without-an-instance.md": "translate-with-the-cli.md",
  "workflow.md": "quickstart-team.md",
};
