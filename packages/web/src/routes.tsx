// SPDX-License-Identifier: MIT
/**
 * The website's pages, by path. Pages in the navigation are also in `NAV_ITEMS`
 * (components/Layout.tsx), with the permission they need.
 */
import { lazy, type ReactNode } from "react";
import { Redirect, useRoute } from "./lib/router.tsx";
import { fillPattern, href, type Params } from "./lib/match.ts";
import { ActivityPage } from "./pages/ActivityPage.tsx";
import { ForgotPassword } from "./pages/auth/ForgotPassword.tsx";
import { ResetPassword } from "./pages/auth/ResetPassword.tsx";
import { Setup } from "./pages/auth/Setup.tsx";
import { SignIn } from "./pages/auth/SignIn.tsx";
import { SignInLink } from "./pages/auth/SignInLink.tsx";
import { SignUp } from "./pages/auth/SignUp.tsx";
import { VerifyEmail } from "./pages/auth/VerifyEmail.tsx";
import { GlossaryPage } from "./pages/GlossaryPage.tsx";
import { IssuesPage } from "./pages/IssuesPage.tsx";
import { SourcesPage } from "./pages/SourcesPage.tsx";
import { Dashboard } from "./pages/Dashboard.tsx";
import { LanguagePage } from "./pages/LanguagePage.tsx";
import { AdminPage } from "./pages/Admin.tsx";

// Visiting the invitation shouldn't download the editor or the team management tools.
const EditorPage = lazy(async () => ({
  default: (await import("./pages/editor/EditorPage.tsx")).EditorPage,
}));
const ContributionsPage = lazy(async () => ({
  default: (await import("./pages/ReviewPage.tsx")).ContributionsPage,
}));
const ReviewPage = lazy(async () => ({
  default: (await import("./pages/ReviewPage.tsx")).ReviewPage,
}));
const TeamPage = lazy(async () => ({ default: (await import("./pages/TeamPage.tsx")).TeamPage }));
const AccountPage = lazy(async () => ({
  default: (await import("./pages/AccountPage.tsx")).AccountPage,
}));
const JobsPage = lazy(async () => ({ default: (await import("./pages/JobsPage.tsx")).JobsPage }));
const UsagePage = lazy(async () => ({
  default: (await import("./pages/UsagePage.tsx")).UsagePage,
}));
const SettingsPage = lazy(async () => ({
  default: (await import("./pages/Settings.tsx")).SettingsPage,
}));

export interface RouteDefinition {
  path: string;
  render(params: Params): ReactNode;
  /** The editor fills the window, without the footer. */
  fill?: boolean;
}

/**
 * A file in the path, as in /translate/de/menus/main.json?id=4: the editor with ?file=,
 * keeping the rest of the query (the string, the filters) and the fragment.
 */
function FileRedirect({ lang, file }: { lang: string; file: string }) {
  const { query, location } = useRoute();
  return (
    <Redirect
      to={href(fillPattern("/translate/:lang", { lang }), { ...query, file }) + location.hash}
    />
  );
}

export const ROUTES: RouteDefinition[] = [
  { path: "/", render: () => <Dashboard /> },
  { path: "/sources", render: () => <SourcesPage /> },
  { path: "/languages/:lang", render: () => <LanguagePage /> },
  { path: "/translate/:lang", render: () => <EditorPage />, fill: true },
  {
    // A file in the path, as in /translate/de/menus/main.json: the same as ?file=.
    path: "/translate/:lang/*file",
    render: (params) => <FileRedirect lang={params.lang} file={params.file} />,
  },
  { path: "/glossary", render: () => <GlossaryPage /> },
  { path: "/issues", render: () => <IssuesPage /> },
  { path: "/activity", render: () => <ActivityPage /> },
  { path: "/review", render: () => <ReviewPage /> },
  { path: "/contributions", render: () => <ContributionsPage /> },
  { path: "/team", render: () => <TeamPage /> },
  { path: "/account", render: () => <AccountPage /> },
  { path: "/jobs", render: () => <JobsPage /> },
  { path: "/usage", render: () => <UsagePage /> },
  { path: "/settings", render: () => <SettingsPage /> },
  { path: "/admin", render: () => <AdminPage /> },
  { path: "/signin", render: () => <SignIn /> },
  { path: "/signin/link", render: () => <SignInLink /> },
  { path: "/signup", render: () => <SignUp /> },
  { path: "/forgot-password", render: () => <ForgotPassword /> },
  { path: "/reset-password", render: () => <ResetPassword /> },
  { path: "/verify-email", render: () => <VerifyEmail /> },
  { path: "/setup", render: () => <Setup /> },
];
