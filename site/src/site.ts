// SPDX-License-Identifier: MIT
/**
 * The site's one script. Every page reads and links without it; it adds copy buttons, search,
 * tabs that remember a choice, and the reader's place in the sidebar and in the page.
 */
import { search, type SearchEntry } from "./search.ts";

/** The script is served from assets/, one folder below the site's root. */
const SITE_ROOT = new URL("../", import.meta.url);
const TABS_KEY = "quaso.docs.tabs";

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const created = document.createElement(tag);
  created.className = className;
  created.append(...children);
  return created;
}

// --- Copy buttons

const announcer = element("p", "sr-only");
announcer.setAttribute("role", "status");
document.body.append(announcer);

function copiesCode(button: HTMLButtonElement, code: Element) {
  button.addEventListener("click", async () => {
    const copy = code.cloneNode(true) as Element;
    for (const extra of copy.querySelectorAll(".prompt, .command-output")) extra.remove();
    await navigator.clipboard.writeText(copy.textContent!.trim());
    button.textContent = "Copied";
    announcer.textContent = "Copied to the clipboard";
    setTimeout(() => {
      button.textContent = "Copy";
      announcer.textContent = "";
    }, 2000);
  });
}

function addCopyButtons() {
  for (const block of document.querySelectorAll(".code-block")) {
    const code = block.querySelector("code")!;
    // A block marked as text shows what a command prints.
    if (code.classList.contains("language-text")) continue;
    const button = element("button", "copy-button", "Copy");
    button.type = "button";
    copiesCode(button, code);
    block.append(button);
  }
  for (const terminal of document.querySelectorAll(".terminal")) {
    const button = terminal.querySelector<HTMLButtonElement>(".copy-button");
    if (button) copiesCode(button, terminal.querySelector("code")!);
  }
}

/** Safari doesn't let the keyboard into a box that scrolls sideways unless it can be focused. */
function focusScrollingBoxes() {
  for (const box of document.querySelectorAll<HTMLElement>(".code-block > pre, .table-scroll")) {
    if (box.scrollWidth > box.clientWidth) box.tabIndex = 0;
  }
}

// --- Tabs

const tabs = [...document.querySelectorAll<HTMLInputElement>(".doc-tab-input")];
const nameOf = (tab: HTMLInputElement) => tab.labels![0].textContent!;

/** The names of the tabs the reader chose, the latest first. */
function chosenTabs(): string[] {
  try {
    return JSON.parse(localStorage.getItem(TABS_KEY) ?? "[]");
  } catch {
    return [];
  }
}

function rememberTab(name: string) {
  const names = [name, ...chosenTabs().filter((other) => other !== name)];
  try {
    localStorage.setItem(TABS_KEY, JSON.stringify(names.slice(0, 20)));
  } catch {
    // Browsers can refuse storage; the tab still opens.
  }
}

function openChosenTabs() {
  // The latest choice is checked last, so it wins in a group that has several.
  for (const name of chosenTabs().reverse()) {
    for (const tab of tabs) if (nameOf(tab) === name) tab.checked = true;
  }
}

/** A link to a heading inside a closed tab opens the tab. */
function openTabOfHash() {
  const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
  const panel = target?.closest(".doc-tab-panel");
  if (!target || !panel) return;
  const label = panel.previousElementSibling as HTMLLabelElement;
  (label.control as HTMLInputElement).checked = true;
  target.scrollIntoView();
}

function startTabs() {
  openChosenTabs();
  openTabOfHash();
  addEventListener("hashchange", openTabOfHash);
  for (const tab of tabs) {
    tab.addEventListener("change", () => {
      rememberTab(nameOf(tab));
      const top = tab.labels![0].getBoundingClientRect().top;
      openChosenTabs();
      // Tabs above this one may have changed their height too: stay where the reader clicked.
      scrollBy({ top: tab.labels![0].getBoundingClientRect().top - top, behavior: "instant" });
    });
  }
}

// --- The reader's place

/** Scrolls a list to one of its links, and never the page, as `scrollIntoView` could. */
function scrollListTo(list: Element, link: Element) {
  const offset = link.getBoundingClientRect().top - list.getBoundingClientRect().top;
  const isVisible = offset > 0 && offset < list.clientHeight * 0.8;
  if (!isVisible) list.scrollTop += offset - list.clientHeight / 2;
}

function showCurrentPageInSidebar() {
  const sidebar = document.querySelector(".docs-nav");
  const current = sidebar?.querySelector('[aria-current="page"]');
  if (sidebar && current) scrollListTo(sidebar, current);
}

/** Marks the section being read in "On this page". */
function followHeadings() {
  const list = document.querySelector(".docs-toc");
  if (!list) return;
  const links = [...list.querySelectorAll("a")];
  const sections = links.flatMap((link) => {
    const heading = document.getElementById(decodeURIComponent(link.hash.slice(1)));
    return heading ? [{ link, heading }] : [];
  });
  const markCurrent = () => {
    const passed = sections.filter(
      ({ heading }) => heading.getBoundingClientRect().top < innerHeight * 0.3,
    );
    const current = passed.at(-1);
    for (const { link } of sections) link.removeAttribute("aria-current");
    if (!current) return;
    current.link.setAttribute("aria-current", "true");
    scrollListTo(list, current.link);
  };
  // Fires each time a heading crosses the line below which a section counts as read.
  const observer = new IntersectionObserver(markCurrent, { rootMargin: "0px 0px -70% 0px" });
  for (const { heading } of sections) observer.observe(heading);
}

// --- Search

let index: Promise<SearchEntry[]> | undefined;

function loadIndex(): Promise<SearchEntry[]> {
  return (index ??= fetch(new URL("search.json", SITE_ROOT)).then((response) => {
    if (!response.ok) throw new Error(`search.json: ${response.status}`);
    return response.json();
  }));
}

function resultItem(result: ReturnType<typeof search>[number]): HTMLLIElement {
  const link = element(
    "a",
    "search-result",
    element("strong", "", result.heading || result.page),
    element("span", "search-page", result.heading ? result.page : ""),
    element(
      "span",
      "search-excerpt",
      ...result.excerpt.map((part) => (part.match ? element("mark", "", part.text) : part.text)),
    ),
  );
  link.href = new URL(result.href, SITE_ROOT).href;
  return element("li", "", link);
}

function startSearch(openers: NodeListOf<HTMLButtonElement>) {
  const input = element("input", "input");
  input.type = "search";
  input.placeholder = "Search the documentation";
  input.setAttribute("aria-label", "Search the documentation");
  input.autocomplete = "off";
  input.spellcheck = false;
  const results = element("ul", "search-results");
  const status = element("p", "search-status");
  status.setAttribute("role", "status");
  const close = element("button", "btn btn-secondary btn-small", "Close");
  close.type = "button";
  const dialog = element(
    "dialog",
    "search-dialog",
    element("div", "search-bar", input, close),
    status,
    results,
  );
  dialog.setAttribute("aria-label", "Search");
  document.body.append(dialog);

  const show = async () => {
    const query = input.value.trim();
    const entries = await loadIndex().catch(() => undefined);
    // The reader typed on while the index was loading; that keystroke shows its own results.
    if (query !== input.value.trim()) return;
    const found = entries ? search(entries, query) : [];
    results.replaceChildren(...found.map(resultItem));
    if (!entries) {
      index = undefined;
      status.textContent = "The search could not load. Check your connection and try again.";
    } else if (query === "") status.textContent = "Search every guide, command and setting.";
    else if (found.length === 0) status.textContent = `Nothing found for “${query}”.`;
    else status.textContent = `${found.length} ${found.length === 1 ? "result" : "results"}`;
  };
  const open = () => {
    if (dialog.open) return;
    dialog.showModal();
    input.select();
    void show();
  };

  input.addEventListener("input", () => void show());
  close.addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => {
    const isBackdrop = event.target === dialog;
    const isResult = (event.target as Element).closest("a") !== null;
    if (isBackdrop || isResult) dialog.close();
  });
  dialog.addEventListener("keydown", (event) => {
    const links = [...results.querySelectorAll("a")];
    if (event.key === "Enter" && event.target === input) {
      links[0]?.click();
      return;
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step === undefined || links.length === 0) return;
    event.preventDefault();
    const stops = [input, ...links];
    const at = stops.indexOf(document.activeElement as HTMLInputElement);
    stops[(at + step + stops.length) % stops.length].focus();
  });
  for (const opener of openers) opener.addEventListener("click", open);
  document.addEventListener("keydown", (event) => {
    const isTyping = (event.target as Element).closest("input, textarea, select") !== null;
    const isSlash = event.key === "/" && !isTyping;
    const isCommandK = event.key === "k" && (event.metaKey || event.ctrlKey);
    if (!isSlash && !isCommandK) return;
    event.preventDefault();
    open();
  });
}

addCopyButtons();
focusScrollingBoxes();
startTabs();
showCurrentPageInSidebar();
followHeadings();
const searchButtons = document.querySelectorAll<HTMLButtonElement>(".search-open");
if (searchButtons.length > 0) startSearch(searchButtons);
