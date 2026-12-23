// SPDX-License-Identifier: MIT
import {
  A,
  AnchorButton,
  Button,
  CheckIcon,
  ColourLabel,
  Details,
  FileIcon,
  GitHubIcon,
  H1,
  H2,
  H3,
  PixelPattern,
  Summary,
} from "@quaso/design-system";
import type { ReactNode } from "react";
import type { SiteInfo } from "./Layout.tsx";
import { docPagePath, DOCS_HOME, relativeHref, repositoryFileUrl } from "./paths.ts";

export interface LandingProps {
  /** The page's output path; links are relative to it. */
  page: string;
  site: SiteInfo;
}

/** Each feature's art is a game inventory item that plays on its headline, in the mascot's pixel style. */
const FEATURES = [
  {
    art: "treasure-chest",
    title: "Open source. All yours.",
    text: "MIT licensed, with no paid tier and no limits to unlock. Read it, run it, and change it to fit your project.",
    note: "Free. Your LLM and host bill you directly.",
  },
  {
    art: "scroll",
    title: "Made for game strings.",
    text: "Translate JSON strings or whole Markdown documents. Quaso protects placeholders, writes the plural forms each language needs, and keeps text inside your length limits.",
    note: "i18next JSON v4 · ICU MessageFormat · Markdown",
  },
  {
    art: "magic-key",
    title: "Your LLM key. Your call.",
    text: "Bring a Gemini or Claude key. Choose the model, set the tone for each language, and tell the LLM what a file is for with a short note beside it.",
    note: "The notes live in your repository.",
  },
  {
    art: "coin-stack",
    title: "Know the cost first.",
    text: "A dry run counts your strings and estimates the tokens before you spend any. After that, Quaso sends only the text that is new or changed.",
    note: "You pay the provider directly.",
  },
  {
    art: "campfire",
    title: "Room for your community.",
    text: "On a server, managers edit and proofread, and players suggest better lines for review. Anyone can read along without an account.",
    note: "The text on a server is public.",
  },
  {
    art: "sailboat",
    title: "Ship files. Keep your freedom.",
    text: "Translations are ordinary files in your repository. Your game runs on its own, with no connection to Quaso.",
    note: "Fits your build. Works in CI.",
  },
];

/** Example release plans with proofreading before or after the first release. */
const USUAL_RELEASE = [
  { when: "Week 1", text: "Freeze the strings and send them to translators." },
  { when: "Weeks 2–4", text: "Translate and proofread the text." },
  { when: "Week 5", text: "Release the finished languages." },
];

const QUASO_RELEASE = [
  { when: "Monday", text: "Write the new strings and run one command." },
  { when: "Monday", text: "Release every language with the build." },
  { when: "All week", text: "Your team and community proofread, whenever suits them." },
  { when: "Friday", text: "The next build picks up their fixes." },
];

/** Works through src/site.ts, and the styles hide it where scripts don't run. */
function CopyButton() {
  return (
    <Button variant="plain" className="copy-button">
      Copy
    </Button>
  );
}

/** Commands to select or copy, in a small window. */
function Terminal({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="terminal">
      <div className="terminal-bar">
        <span className="window-mark" aria-hidden="true">
          ■ ■ ■
        </span>
        <span>{title}</span>
        <CopyButton />
      </div>
      <pre tabIndex={0} aria-label={`${title}: commands`}>
        <code>{children}</code>
      </pre>
    </div>
  );
}

function Command({ children }: { children: ReactNode }) {
  return (
    <span className="command">
      <span className="prompt" aria-hidden="true">
        ${" "}
      </span>
      {children}
    </span>
  );
}

/** What a command prints; it isn't copied with the command. */
function Output({ children }: { children: string }) {
  return <span className="command-output">{"\n" + children}</span>;
}

/**
 * One way to run Quaso: the command that starts it, and what it costs. The command has no copy
 * button, because it needs the files that its guide sets up first.
 */
function Way({
  art,
  title,
  summary,
  command,
  cost,
  link,
  page,
  children,
}: {
  art: string;
  title: string;
  summary: string;
  command: string;
  cost: string;
  link: ReactNode;
  page: string;
  children: ReactNode;
}) {
  return (
    <li className="way">
      <div className="way-title">
        <img src={relativeHref(page, `art/${art}.svg`)} width="48" height="48" alt="" />
        <H3>{title}</H3>
      </div>
      <p className="way-summary">{summary}</p>
      <div className="terminal way-command">
        <pre tabIndex={0} aria-label={`${title}: command`}>
          <code>{command}</code>
        </pre>
      </div>
      <p>{children}</p>
      <p className="way-cost">{cost}</p>
      {link}
    </li>
  );
}

function Screenshot({
  page,
  name,
  alt,
  caption,
  width = 1440,
  height = 960,
}: {
  page: string;
  /** The file in public/screenshots/, which site/screenshots.ts writes. */
  name: string;
  alt: string;
  caption: string;
  width?: number;
  height?: number;
}) {
  const src = relativeHref(page, `screenshots/${name}`);
  return (
    <figure className="product-shot">
      <A href={src} aria-label={`View full-size screenshot: ${caption}`}>
        <img src={src} width={width} height={height} alt={alt} loading="lazy" />
      </A>
      <figcaption>
        {caption}
        <span aria-hidden="true"> ↗</span>
      </figcaption>
    </figure>
  );
}

/** One way to plan a release, as a short timeline that ends with when players get their language. */
function ReleaseLane({
  title,
  steps,
  outcome,
  className,
}: {
  title: string;
  steps: { when: string; text: string }[];
  outcome: string;
  className: string;
}) {
  return (
    <div className={`release-lane ${className}`}>
      <H3>{title}</H3>
      <ol className="release-steps">
        {steps.map(({ when, text }) => (
          <li key={text}>
            <span className="release-when">{when}</span>
            <span>{text}</span>
          </li>
        ))}
      </ol>
      <p className="release-outcome">{outcome}</p>
    </div>
  );
}

export function Landing({ page, site }: LandingProps) {
  const { repositoryUrl } = site;
  const guide = (title: string, source: string) => (
    <A className="text-link" href={relativeHref(page, docPagePath(source))}>
      {title} <span aria-hidden="true">→</span>
    </A>
  );
  const quickStart = docPagePath("quickstart.md");

  return (
    <div className="landing">
      <section className="hero" aria-labelledby="hero-title">
        <div className="container">
          <div className="hero-grid">
            <div className="hero-copy">
              <H1 display id="hero-title">
                Ship every
                <br />
                language <span className="hero-highlight">today.</span>
                <br />
                Proofread
                <br />
                tomorrow.
              </H1>
              <p className="lead">
                Quaso translates your game’s text with Gemini or Claude and writes the JSON or
                Markdown files your build already reads. Run it from the command line, or host it
                when people want to proofread. Free and open source.
              </p>
              <Terminal title="your game">
                <Command>npm install --save-dev @quaso-i18n/cli</Command>
                {"\n"}
                <Command>npx quaso init --languages de,fr,ja</Command>
                {"\n"}
                <Command>
                  export GEMINI_API_KEY=<span className="code-string">'your key'</span>
                </Command>
                {"\n"}
                <Command>npx quaso translate</Command>
              </Terminal>
              <div className="actions">
                <AnchorButton variant="primary" href={relativeHref(page, quickStart)}>
                  Read the quick start <span aria-hidden="true">→</span>
                </AnchorButton>
                <A className="text-link" href="#ways-to-run">
                  Host it for your team <span aria-hidden="true">↓</span>
                </A>
              </div>
            </div>
            <div className="hero-scene">
              <PixelPattern tone="mint" className="hero-weave" />
              <div className="mascot-greeting">
                <span className="speech-bubble">Bonjour, world!</span>
                <img
                  src={relativeHref(page, "art/traveller-cat.png")}
                  width="212"
                  height="180"
                  alt="A cat in a red beret, holding a suitcase covered in flag stickers"
                />
              </div>
              <div className="translation-window">
                <div className="translation-bar">
                  <span className="window-mark" aria-hidden="true">
                    ■ ■ ■
                  </span>
                  <span>QUASO QUEST</span>
                  <FileIcon />
                </div>
                <div className="translation-body">
                  <div className="string-meta">
                    <code>game.json</code>
                    <span>lose.kicker</span>
                  </div>
                  <div className="language-label">
                    <span>FR</span> French <span className="language-role">Source</span>
                  </div>
                  <p className="example-string" lang="fr">
                    ÇA SENT LE PAIN GRILLÉ
                  </p>
                  <div className="translation-divider">
                    <span aria-hidden="true">↓</span>
                    <span>English, one build apart.</span>
                  </div>
                  <ol className="build-history">
                    <li>
                      <div className="build-label">
                        <ColourLabel colour="green">Translated by the LLM</ColourLabel>
                        <span>Monday’s build</span>
                      </div>
                      <p className="example-string">IT SMELLS LIKE TOAST</p>
                    </li>
                    <li>
                      <div className="build-label">
                        <ColourLabel colour="blue">Proofread by Alex</ColourLabel>
                        <span>Friday’s build</span>
                      </div>
                      <p className="example-string">YOU’RE TOAST</p>
                    </li>
                  </ol>
                  <p className="translation-proof">
                    <CheckIcon /> Players had the game in English all week.
                  </p>
                </div>
              </div>
              <span className="scene-caption">An example, with a line from our little game.</span>
            </div>
          </div>
          <ul className="format-strip" aria-label="Supported formats">
            <li>
              <CheckIcon /> i18next JSON v4
            </li>
            <li>
              <CheckIcon /> ICU MessageFormat
            </li>
            <li>
              <CheckIcon /> Markdown
            </li>
          </ul>
        </div>
      </section>

      <section className="section ways-section" id="ways-to-run" aria-labelledby="ways-title">
        <div className="container">
          <div className="section-heading">
            <H2 display id="ways-title">
              Start with a command.
              <br />
              Host it when you need to.
            </H2>
            <p>
              The config file and the translation files are the same everywhere, so you can start
              with the CLI and add a server later.
            </p>
          </div>
          <ul className="ways">
            <Way
              page={page}
              art="scroll"
              title="Just the CLI"
              summary="No server and no database."
              command="npx quaso translate"
              cost="You pay only your LLM provider."
              link={guide("Translate with the CLI", "quickstart.md")}
            >
              One command translates what is new or changed and writes the files into your
              repository. Run it by hand or in CI.
            </Way>
            <Way
              page={page}
              art="campfire"
              title="Cloudflare"
              summary="A website where your team proofreads."
              command="npx wrangler deploy"
              cost="About $6.50 a month for a small team, with Cloudflare’s $5 plan included. LLM use is extra."
              link={guide("Deploy on Cloudflare", "deploy-cloudflare.md")}
            >
              Clone the repository and copy one example config file. Cloudflare’s own tool deploys
              it to your account, and the server sleeps while nobody uses it.
            </Way>
            <Way
              page={page}
              art="sailboat"
              title="Anywhere else"
              summary="One container and one disk."
              command="docker compose up -d"
              cost="You pay your host. LLM use is extra."
              link={guide("Deploy with Docker", "deploy-docker.md")}
            >
              Any machine that runs Docker can run Quaso. Download one Compose file and set your
              domain: it brings HTTPS along.
            </Way>
          </ul>
          <p className="ways-note">
            <strong>A server is public.</strong> Anyone who can open its address can read your
            game’s text and translations. If that is a problem, use the CLI, which has no server.
          </p>
        </div>
      </section>

      <section className="section why-section" id="why-quaso" aria-labelledby="why-title">
        <div className="container">
          <div className="section-heading">
            <H2 display id="why-title">
              Choose when
              <br />
              to release.
            </H2>
            <p>
              Players get their language in this build. Your team’s fixes arrive in the next one.
              Two example plans:
            </p>
          </div>
          <div className="release-compare">
            <ReleaseLane
              className="release-usual"
              title="Proofread first"
              steps={USUAL_RELEASE}
              outcome="Players wait five weeks."
            />
            <ReleaseLane
              className="release-quaso"
              title="With Quaso"
              steps={QUASO_RELEASE}
              outcome="Players read it on Monday."
            />
          </div>
          <ul className="safeguards" aria-label="Checks and controls">
            <li>
              <H3>Proofread text stays put.</H3>
              <p>
                The LLM leaves a proofread translation alone until its source text changes. Then
                Quaso translates the new text. On a server, if the old text comes back, so does its
                proofread translation.
              </p>
            </li>
            <li>
              <H3>Checked before it’s written.</H3>
              <p>
                Every LLM result must pass checks for placeholders, plural forms and length. A
                result that fails is not used, and the command tells you. Meaning and tone still
                deserve a person.
              </p>
            </li>
            <li>
              <H3>Strict where it counts.</H3>
              <p>
                Want one language fully proofread before launch day? With a server, add{" "}
                <code>quaso status --fail-on untranslated,outdated,green</code> to your build, and
                it stops until people are done.
              </p>
            </li>
          </ul>
        </div>
      </section>

      <section
        className="section workflow-section"
        id="how-it-works"
        aria-labelledby="workflow-title"
      >
        <div className="container">
          <div className="section-heading">
            <H2 display id="workflow-title">
              Four steps.
              <br />
              From text to build.
            </H2>
            <p>The first three need no server. The last one is for when people want to join in.</p>
          </div>
          <ol className="workflow-steps">
            <li className="workflow-step">
              <div className="step-copy">
                <span className="step-number" aria-hidden="true">
                  01
                </span>
                <H3>Point it at your files.</H3>
                <p>
                  <code>quaso init</code> writes one config file that says where your source text is
                  and where translations go. Commit it, and your whole team shares it.
                </p>
                <div className="step-links">
                  {guide("Match your project’s folders", "frameworks.md")}
                </div>
              </div>
              <Terminal title="your game">
                <Command>npx quaso init --languages de,fr,ja</Command>
                <Output>
                  {`
  Source language: en
  Languages:       de, fr, ja
  Source files:    src/locales/en/**/*.json (1 file found)
  Translations:    src/locales/{lang}/{path}`}
                </Output>
              </Terminal>
            </li>
            <li className="workflow-step">
              <div className="step-copy">
                <span className="step-number" aria-hidden="true">
                  02
                </span>
                <H3>Translate.</H3>
                <p>
                  <code>quaso translate</code> sends only new and changed strings to the LLM, checks
                  what comes back, and writes the files. Run it again whenever the story grows.
                </p>
                <div className="step-links">{guide("Run it in CI", "ci.md")}</div>
              </div>
              <Terminal title="your game">
                <Command>npx quaso translate</Command>
                <Output>
                  {`
  created  src/locales/de/common.json
  created  src/locales/fr/common.json
  created  src/locales/ja/common.json
Wrote 3 files, 0 unchanged.`}
                </Output>
              </Terminal>
            </li>
            <li className="workflow-step">
              <div className="step-copy">
                <span className="step-number" aria-hidden="true">
                  03
                </span>
                <H3>Build and ship.</H3>
                <p>
                  The files are ordinary JSON or Markdown in your repository, so your game loads
                  them as it always has. It never connects to Quaso.
                </p>
                {repositoryUrl && (
                  <div className="step-links">
                    <A
                      className="text-link"
                      href={repositoryFileUrl(repositoryUrl, "examples/demo-game", true)}
                    >
                      Play and translate Quaso Quest <span aria-hidden="true">↗</span>
                    </A>
                  </div>
                )}
              </div>
              <Screenshot
                page={page}
                name="quaso-quest.png"
                width={964}
                height={624}
                alt="Quaso Quest, a pixel-art game about a croissant cat collecting butter, with its welcome message in English"
                caption="Our example game, running with English files downloaded from Quaso."
              />
            </li>
            <li className="workflow-step step-translate">
              <div className="step-copy">
                <span className="step-number" aria-hidden="true">
                  04
                </span>
                <H3>Proofread when you’re ready.</H3>
                <p>
                  Host Quaso, and your team and community can improve the text in the browser, with
                  the source, placeholders and plural forms beside it. Your next build includes
                  their fixes.
                </p>
                <ul className="translation-states">
                  <li>
                    <ColourLabel colour="red">Untranslated</ColourLabel>
                    <span>The game shows the source text.</span>
                  </li>
                  <li>
                    <ColourLabel colour="green">Translated</ColourLabel>
                    <span>Written by the LLM and ready to ship.</span>
                  </li>
                  <li>
                    <ColourLabel colour="blue">Proofread</ColourLabel>
                    <span>Checked by a person.</span>
                  </li>
                </ul>
                <div className="step-links">
                  {guide("See how your team works in Quaso", "website.md")}
                </div>
              </div>
              <Screenshot
                page={page}
                name="editor-en.webp"
                alt="Quaso’s editor, with a French game string, its description and its English translation, with the placeholders kept"
                caption="Quaso’s editor, translating from French to English."
              />
              <Details className="workspace-gallery">
                <Summary>
                  Take a closer look at the website{" "}
                  <span className="gallery-hint">Progress, reviews & dark mode</span>
                </Summary>
                <div className="screenshots">
                  <Screenshot
                    page={page}
                    name="dashboard.webp"
                    alt="Quaso’s overview, with translation and proofreading progress for English, German and Spanish"
                    caption="See how much is translated, and how much is proofread."
                  />
                  <Screenshot
                    page={page}
                    name="review.webp"
                    alt="Quaso’s review queue, with English suggestions that wait for a manager"
                    caption="Give community suggestions a second pair of eyes."
                  />
                  <Screenshot
                    page={page}
                    name="editor-dark.webp"
                    alt="The same editor in dark mode"
                    caption="Late-night proofreading? Make yourself comfortable."
                  />
                </div>
              </Details>
              <p className="sample-note">
                These pictures show the real app with a sample project. We wrote its English text
                and its people for the pictures.
              </p>
            </li>
          </ol>
        </div>
      </section>

      <section className="section features-section" aria-labelledby="features-title">
        <div className="container">
          <div className="section-heading">
            <H2 display id="features-title">
              Small team?
              <br />
              Big world.
            </H2>
            <p>
              Translation should feel like part of making your game. Six ways Quaso keeps it that
              way.
            </p>
          </div>
          <ul className="features">
            {FEATURES.map(({ art, title, text, note }, index) => (
              <li key={title} className={index === 0 ? "feature feature-lime" : "feature"}>
                <div className="feature-top">
                  <img
                    className="feature-art"
                    src={relativeHref(page, `art/${art}.svg`)}
                    width="48"
                    height="48"
                    alt=""
                  />
                  <span>0{index + 1}</span>
                </div>
                <H3>{title}</H3>
                <p>{text}</p>
                <span className="feature-note">{note}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="closing-section" aria-labelledby="start-title">
        <PixelPattern className="closing-pattern" />
        <div className="container closing-inner">
          <div>
            <H2 display id="start-title">
              Your next player
              <br />
              is out there.
            </H2>
            <p>Ship their language with your next build. Make it better with every one after.</p>
          </div>
          <div className="closing-actions">
            <div className="terminal way-command">
              <pre tabIndex={0} aria-label="Install command">
                <code>npm install --save-dev @quaso-i18n/cli</code>
              </pre>
              <CopyButton />
            </div>
            <AnchorButton variant="primary" href={relativeHref(page, quickStart)}>
              Read the quick start <span aria-hidden="true">→</span>
            </AnchorButton>
            {repositoryUrl && (
              <A href={repositoryUrl}>
                <GitHubIcon size={20} /> Explore the source on GitHub
              </A>
            )}
          </div>
        </div>
      </section>
      <section className="resource-section" aria-label="More to read">
        <div className="container resource-links">
          <div>
            <A className="text-link" href={relativeHref(page, DOCS_HOME)}>
              All documentation <span aria-hidden="true">→</span>
            </A>
            <p>Guides, commands and settings.</p>
          </div>
          <div>
            {guide("How translation works", "concepts.md")}
            <p>What happens to a string, from source to build.</p>
          </div>
          <div>
            {guide("Coming from Crowdin?", "migrate-from-crowdin.md")}
            <p>Bring your translations along.</p>
          </div>
        </div>
      </section>
    </div>
  );
}
