// SPDX-License-Identifier: MIT
import {
  Button,
  Label,
  Input,
  Select,
  H1,
  H2,
  Dialog,
  EmptyState,
  ClockIcon,
  HourglassIcon,
  SearchIcon,
  UploadIcon,
  WarningIcon,
  Loading,
  ChevronRightIcon,
  ChevronDownIcon,
  CheckIcon,
  Details as Disclosure,
  Summary,
} from "@quaso/design-system";
import { languageName, type LanguageProgress, type ProjectInfo } from "@quaso/core";
import { useState } from "react";
import { ErrorMessage } from "../components/ErrorMessage.tsx";
import { ProgressBar } from "../components/ProgressBar.tsx";
import { VolunteerDialog } from "../components/VolunteerDialog.tsx";
import {
  count,
  formatDateTime,
  formatNumber,
  formatRelative,
  progressText,
} from "../lib/format.ts";
import { lastLanguage, useDocumentTitle, useProject } from "../lib/hooks.ts";
import { fillPattern, href, Link, useRoute } from "../lib/router.tsx";
import { useSession } from "../lib/session.tsx";
import { LanguageRequests } from "../components/LanguageRequests.tsx";
import { AutoTranslateButton } from "../components/AutoTranslate.tsx";
import { ButtonLink } from "../components/Button.tsx";
import { editorHref } from "./LanguagePage.tsx";

export function Dashboard() {
  const session = useSession();
  const project = useProject(session.user ? 30_000 : undefined);
  const data = project.data;
  useDocumentTitle("Help translate");

  if (!data && project.error !== undefined) {
    return (
      <ErrorMessage
        error={project.error}
        title="The project couldn't be loaded"
        onRetry={() => project.refresh()}
      />
    );
  }
  if (!data) return <Loading label="Loading the project…" />;

  return (
    <div className="page dashboard" data-palette={data.homePalette}>
      <Invitation project={data} />
      <div className="community-home">
        <Leaderboard leaders={data.topProofreaders ?? []} />
        <LanguageList project={data} />
        <ProjectDetails project={data} />
      </div>
      {data.languageRequestsEnabled && <LanguageRequests />}
    </div>
  );
}

function Invitation({ project }: { project: ProjectInfo }) {
  const { query, setQuery } = useRoute();
  const session = useSession();
  const [guide, setGuide] = useState(false);
  const languages = project.languages;
  const remembered = lastLanguage();
  const editable = languages.filter((language) => session.can("suggest", language.tag));
  const recent = languages.find((language) => language.tag === remembered);
  const resume =
    editable.find((language) => language.tag === remembered) ??
    editable.find((language) => language.green || language.untranslated || language.outdated) ??
    editable[0];
  const pending = session.user?.volunteerRequest?.status === "pending";
  const visitor = !session.user || session.can("volunteer");
  const canJoin = session.accounts && visitor && !pending && languages.length > 0;
  const selected = languages.find((language) => language.tag === query.join);
  const welcome =
    project.welcomeMessage?.trim() ||
    `Speak ${project.sourceLanguageName} and another language? Help players feel at home. Check a translation or write a missing line.`;

  return (
    <section className="invitation" aria-labelledby="invitation-title">
      <div className="invitation-copy">
        <H1 id="invitation-title">
          Help translate <bdi>{project.name}</bdi>
        </H1>
        {pending ? (
          <p role="status">
            Your volunteer request is pending. You can browse translations and leave comments while
            the team reviews it.
          </p>
        ) : (
          <p>{welcome}</p>
        )}
        <div className="page-actions">
          {canJoin && (
            <Button
              variant="primary"
              className="join-team"
              onClick={() => setQuery({ join: recent?.tag ?? "team" })}
            >
              Join the team <ChevronRightIcon />
            </Button>
          )}
          {resume && (
            <ButtonLink variant="primary" className="workspace-resume" to={editorHref(resume.tag)}>
              Continue in {resume.name} <ChevronRightIcon />
            </ButtonLink>
          )}
          <Button variant="plain" className="guide-button" onClick={() => setGuide(true)}>
            How it works
          </Button>
          {!resume && recent && <Link to={editorHref(recent.tag)}>Continue in {recent.name}</Link>}
        </div>
      </div>
      {guide && <Guide project={project} onClose={() => setGuide(false)} />}
      {canJoin &&
        query.join &&
        (session.user ? (
          <VolunteerDialog
            open
            initialLanguage={selected?.tag}
            onClose={() => setQuery({ join: undefined })}
          />
        ) : (
          <JoinTeam
            languages={languages}
            initialLanguage={selected?.tag}
            onClose={() => setQuery({ join: undefined })}
          />
        ))}
    </section>
  );
}

function JoinTeam({
  languages,
  initialLanguage,
  onClose,
}: {
  languages: LanguageProgress[];
  initialLanguage?: string;
  onClose(): void;
}) {
  const [tag, setTag] = useState(initialLanguage ?? "");
  const next = href("/", { join: tag || "team" });
  return (
    <Dialog open title="Join the translation team" onClose={onClose}>
      <div className="form">
        <p>
          Sign in and send a volunteer request. Once an administrator approves it, you can suggest
          translations and proofread.
        </p>
        <Label className="field">
          Which language would you like to help with?
          <Select value={tag} onChange={(event) => setTag(event.target.value)} data-autofocus>
            <option value="">Choose after signing in</option>
            {languages.map((language) => (
              <option key={language.tag} value={language.tag}>
                {language.name} · {languageName(language.tag, language.tag)}
              </option>
            ))}
          </Select>
        </Label>
        <div className="page-actions">
          <ButtonLink variant="primary" to={href("/signup", { next })}>
            Create an account
          </ButtonLink>
          <ButtonLink to={href("/signin", { next })}>Sign in</ButtonLink>
        </div>
      </div>
    </Dialog>
  );
}

function Guide({ project, onClose }: { project: ProjectInfo; onClose(): void }) {
  const session = useSession();
  const manager = session.can("edit");
  const { prefix, suffix } = project.syntax;
  const placeholder = project.syntax.icu ? "{name}" : `${prefix}name${suffix}`;
  return (
    <Dialog open title="How to proofread your first line" onClose={onClose}>
      <div className="form">
        <p>
          {project.llmAvailable
            ? "The team can translate with AI or import existing translations."
            : "The team writes or imports translations."}{" "}
          These can already appear in the game. Players help make them sound natural.
        </p>
        <ol className="guide-steps">
          {!session.can("suggest") && (
            <li>
              <strong>Join the team.</strong> Sign in and request access to your languages. You can
              read along while an administrator reviews your request.
            </li>
          )}
          <li>
            <strong>Pick a line.</strong> Choose “to proofread” beside your language. Compare the
            translation with the {project.sourceLanguageName} text and read the notes. Would you say
            it that way?
          </li>
          <li>
            <strong>Check the meaning.</strong> If it sounds right, choose{" "}
            <strong>{manager ? "Approve" : "Looks good"}</strong>. Otherwise, edit the text and
            choose <strong>{manager ? "Save" : "Suggest"}</strong>. Keep placeholders like{" "}
            <code>{placeholder}</code> intact.
          </li>
          <li>
            <strong>Write a missing line.</strong> Choose “to translate” to start from scratch.{" "}
            {manager
              ? "Saving marks your translation as proofread."
              : "A manager reviews your suggestions before they go into the game."}
          </li>
        </ol>
        <Button variant="primary" onClick={onClose}>
          Got it
        </Button>
      </div>
    </Dialog>
  );
}

function Leaderboard({ leaders }: { leaders: ProjectInfo["topProofreaders"] }) {
  const [startOpen] = useState(() => matchMedia("(min-width: 60rem)").matches);
  return (
    <Disclosure className="card leaderboard" open={startOpen}>
      <Summary>
        <H2>Top proofreaders</H2>
        <ChevronDownIcon />
      </Summary>
      {leaders.length ? (
        <ol>
          {leaders.map((person, i) => {
            const rank = leaders.findIndex((entry) => entry.proofread === person.proofread) + 1;
            return (
              <li key={i}>
                <span className="proof-rank" data-rank={rank}>
                  {rank}
                </span>
                <bdi>{person.displayName}</bdi>
                <strong>{formatNumber(person.proofread)}</strong>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="board-empty">
          The first spot is open. Proofread a line to get the board started!
        </p>
      )}
      <p className="board-note">
        You earn one point per line in each language. Corrections and “Looks good” count when a
        manager approves them.
      </p>
    </Disclosure>
  );
}

const SORTS = {
  name: "By name",
  most: "Most translated",
  least: "Least translated",
  review: "Most to proofread",
};
type Sort = keyof typeof SORTS;

function sortedLanguages(languages: LanguageProgress[], search: string, sort: Sort) {
  const needle = search.trim().toLowerCase();
  const matching = languages.filter(
    ({ name, tag }) =>
      !needle ||
      [name, tag, languageName(tag, tag)].some((text) => text.toLowerCase().includes(needle)),
  );
  return matching.sort((a, b) => {
    const byName = a.name.localeCompare(b.name, "en");
    if (sort === "name") return byName;
    if (sort === "review") return b.green - a.green || byName;
    const progress =
      a.translatedPercent - b.translatedPercent || a.proofreadPercent - b.proofreadPercent;
    return (sort === "most" ? -progress : progress) || byName;
  });
}

function LanguageList({ project }: { project: ProjectInfo }) {
  const { query, setQuery } = useRoute();
  const search = query.q ?? "";
  const sort: Sort = Object.hasOwn(SORTS, query.sort ?? "") ? (query.sort as Sort) : "name";
  const languages = sortedLanguages(project.languages, search, sort);
  const total = project.languages.length;
  const empty = `No language matches “${search}”.`;
  return (
    <section className="card languages-card" id="languages" aria-labelledby="languages-heading">
      <div className="card-head">
        <H2 id="languages-heading">Choose a language</H2>
        <AutoTranslateButton />
        <div className="toolbar">
          <div className="search">
            <SearchIcon className="search-icon" />
            <Label htmlFor="language-search" className="sr-only">
              Search languages
            </Label>
            <Input
              id="language-search"
              className="search-input"
              type="search"
              placeholder="Search"
              value={search}
              onChange={(event) => setQuery({ q: event.target.value || undefined })}
            />
          </div>
          <Label className="inline-field">
            <span className="sr-only">Sort by</span>
            <Select
              value={sort}
              onChange={(event) =>
                setQuery({ sort: event.target.value === "name" ? undefined : event.target.value })
              }
            >
              {Object.entries(SORTS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Label>
        </div>
      </div>
      <p className="sr-only" role="status">
        {!search.trim()
          ? count(total, "language")
          : languages.length === 0
            ? empty
            : `${formatNumber(languages.length)} of ${count(total, "language")} match “${search}”.`}
      </p>
      {total === 0 ? (
        <EmptyState icon={<UploadIcon size={24} />} title="No languages yet">
          <p>Languages will appear when the team uploads the {project.sourceLanguageName} files.</p>
        </EmptyState>
      ) : languages.length === 0 ? (
        <p className="muted pad" aria-hidden="true">
          {empty}
        </p>
      ) : (
        <ul className="language-list" aria-label="Languages">
          {languages.map((language) => (
            <LanguageRow key={language.tag} language={language} />
          ))}
        </ul>
      )}
      {languages.length > 0 && (
        <ul className="legend language-legend" aria-label="Translation progress legend">
          <li>
            <span className="legend-swatch bar-blue" aria-hidden="true" />
            Proofread
          </li>
          <li>
            <span className="legend-swatch bar-green" aria-hidden="true" />
            Needs proofreading
          </li>
          <li>
            <span className="legend-swatch bar-rest" aria-hidden="true" />
            Untranslated
          </li>
        </ul>
      )}
    </section>
  );
}

function LanguageRow({ language }: { language: LanguageProgress }) {
  const { tag, name, green, untranslated, outdated, pending, qa } = language;
  const nativeName = languageName(tag, tag);
  const canReview = useSession().can("review", tag);
  const done = green + untranslated + outdated === 0;
  return (
    <li className="language-row">
      <Link to={fillPattern("/languages/:lang", { lang: tag })} className="language-link">
        <span className="language-name">
          {name}
          <bdi className="language-tag" lang={tag}>
            {nativeName === name ? tag : nativeName}
          </bdi>
        </span>
        <ProgressBar progress={language} />
        <span className="language-stats">{progressText(language)}</span>
      </Link>
      <div className="language-work">
        {green > 0 && (
          <Link
            to={editorHref(tag, { state: "green" })}
            aria-label={`${name} · ${green} to proofread`}
          >
            <strong>{formatNumber(green)}</strong> to proofread
          </Link>
        )}
        {untranslated > 0 && (
          <Link
            to={editorHref(tag, { state: "untranslated" })}
            aria-label={`${name} · ${untranslated} to translate`}
          >
            <strong>{formatNumber(untranslated)}</strong> to translate
          </Link>
        )}
        {outdated > 0 && (
          <Link to={editorHref(tag, { state: "outdated" })}>
            <ClockIcon />
            {formatNumber(outdated)} outdated
          </Link>
        )}
        {canReview && pending > 0 && (
          <Link to={editorHref(tag, { state: "pending" })}>
            <HourglassIcon />
            {formatNumber(pending)} pending
          </Link>
        )}
        {canReview && qa > 0 && (
          <Link to={editorHref(tag, { state: "qa" })}>
            <WarningIcon />
            {count(qa, "QA problem")}
          </Link>
        )}
        {done &&
          (language.strings > 0 ? (
            <span className="language-done">
              <CheckIcon /> All proofread
            </span>
          ) : (
            "No lines yet"
          ))}
      </div>
      <ButtonLink
        className="language-open"
        variant="plain"
        to={editorHref(tag)}
        aria-label={`Open ${name} editor`}
        title={`Open ${name} editor`}
      >
        <ChevronRightIcon />
      </ButtonLink>
    </li>
  );
}

/** The description as plain text with its line breaks: links stay text. */
function Description({ text }: { text: string }) {
  if (text.trim() === "") return null;
  return <p className="description">{text}</p>;
}

function ProjectDetails({ project }: { project: ProjectInfo }) {
  const { details } = project;
  return (
    <Disclosure className="card project-details">
      <Summary>About {project.name}</Summary>
      <div className="details-card">
        <Description text={project.description} />
        <dl className="details">
          <div>
            <dt>Source language</dt>
            <dd>{project.sourceLanguageName}</dd>
          </div>
          <div>
            <dt>Strings</dt>
            <dd>{formatNumber(details.strings)}</dd>
          </div>
          <div>
            <dt>Words</dt>
            <dd>{formatNumber(details.words)}</dd>
          </div>
          <div>
            <dt>Files</dt>
            <dd>{formatNumber(details.files)}</dd>
          </div>
          <div>
            <dt>Languages</dt>
            <dd>{formatNumber(project.languages.length)}</dd>
          </div>
          <div>
            <dt>Members</dt>
            <dd>{formatNumber(details.members)}</dd>
          </div>
          <div>
            <dt>Last activity</dt>
            <dd>
              {details.lastActivity === null ? (
                "None yet"
              ) : (
                <time
                  dateTime={new Date(details.lastActivity).toISOString()}
                  title={formatDateTime(details.lastActivity)}
                >
                  {formatRelative(details.lastActivity)}
                </time>
              )}
            </dd>
          </div>
        </dl>
      </div>
    </Disclosure>
  );
}
