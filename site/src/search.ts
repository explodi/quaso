// SPDX-License-Identifier: MIT
/** The documentation's search: ranks the sections in search.json, in the reader's browser. */

/** One section of a guide: the text from one heading to the next. */
export interface SearchEntry {
  /** The section's address, relative to the site's root, such as `docs/cli.html#upload`. */
  href: string;
  page: string;
  /** Empty for the text under the page's title. */
  heading: string;
  text: string;
  /** For contributors rather than for people who use Quaso: ranked last. */
  secondary?: true;
}

/** A piece of a result's excerpt; `match` marks the words the reader looks for. */
export interface ExcerptPart {
  text: string;
  match: boolean;
}

export interface SearchResult extends SearchEntry {
  excerpt: ExcerptPart[];
}

const MAX_RESULTS = 12;
const EXCERPT_LENGTH = 140;

/** Words of a question that say nothing about its subject. */
const FILLER = new Set(
  (
    "a an and are be can could did do does for from get has have how i if in instead is it its many " +
    "me much my of on or our should so that the their them there they this to was we what when where " +
    "which who why will with would you your"
  ).split(" "),
);

/** The best sections: those with the most of the query's words, then by how telling the words are. */
export function search(entries: SearchEntry[], query: string): SearchResult[] {
  const patterns = wordsOf(query).map((word) => new RegExp(`(?<![a-z0-9])${escaped(word)}`, "gi"));
  const scored = entries.map((entry) => ({
    entry,
    scores: patterns.map((pattern) => scoreOfWord(entry, pattern)),
  }));
  const weights = patterns.map((_pattern, index) => {
    const found = scored.filter(({ scores }) => scores[index] > 0).length;
    return Math.log(1 + entries.length / Math.max(1, found));
  });
  return scored
    .map(({ entry, scores }) => ({
      entry,
      wordsFound: scores.filter((score) => score > 0).length,
      score: totalScore(entry, scores, weights),
    }))
    .filter(({ wordsFound }) => wordsFound > 0)
    .sort((a, b) => b.wordsFound - a.wordsFound || b.score - a.score)
    .slice(0, MAX_RESULTS)
    .map(({ entry }) => ({ ...entry, excerpt: excerpt(entry.text, patterns) }));
}

/** The query's words, without filler and plural endings, so that "languages" finds "language". */
function wordsOf(query: string): string[] {
  const words = query
    .toLowerCase()
    .split(/\s+/)
    .map((word) => word.replace(/[?!.,;:]+$/, ""))
    .filter(Boolean);
  const telling = words.filter((word) => !FILLER.has(word));
  return (telling.length > 0 ? telling : words).map((word) => word.replace(/(?<=[a-z]{3})s$/, ""));
}

function escaped(word: string): string {
  return word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function scoreOfWord(entry: SearchEntry, pattern: RegExp): number {
  const inHeading = countOf(entry.heading, pattern) > 0 ? 10 : 0;
  const inTitle = countOf(entry.page, pattern) > 0 ? 4 : 0;
  return inHeading + inTitle + Math.min(4, countOf(entry.text, pattern));
}

function totalScore(entry: SearchEntry, scores: number[], weights: number[]): number {
  let total = 0;
  for (const [index, score] of scores.entries()) total += score * weights[index];
  // A page's opening is the best answer to a search for its title.
  if (entry.heading === "") total += 3;
  return entry.secondary ? total / 100 : total;
}

function countOf(text: string, pattern: RegExp): number {
  return text.match(pattern)?.length ?? 0;
}

/** The text around the first word found, with every word found in it marked. */
function excerpt(text: string, patterns: RegExp[]): ExcerptPart[] {
  const firsts = patterns.map((pattern) => text.search(pattern)).filter((at) => at >= 0);
  const first = firsts.length > 0 ? Math.min(...firsts) : 0;
  const start = first < 40 ? 0 : text.lastIndexOf(" ", first - 30) + 1;
  const isCut = text.length > start + EXCERPT_LENGTH;
  const end = isCut ? text.lastIndexOf(" ", start + EXCERPT_LENGTH) : text.length;
  const shown = (start > 0 ? "…" : "") + text.slice(start, end) + (isCut ? "…" : "");
  const any = new RegExp(`(${patterns.map((pattern) => pattern.source).join("|")})`, "gi");
  // Splitting by a group keeps the matches, at the odd places.
  return shown
    .split(any)
    .map((part, index) => ({ text: part, match: index % 2 === 1 }))
    .filter((part) => part.text !== "");
}
