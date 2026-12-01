/* WordPeek — shared pure helpers (no Obsidian imports; unit-testable) */

export const SCHEMA_VERSION = 1;
export const MAX_SELECTION_TOKENS = 12;
/** how far each side of the selected span is scanned for sentence boundaries */
const SENTENCE_SCAN = 700;
/** never keep more than this many characters on one side of the selection */
const SENTENCE_KEEP = 500;

export function cleanText(s: string): string {
  return String(s ?? "")
    .replace(/<\/?(em|b)>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeSpaces(s: string): string {
  return String(s ?? "").replace(/\s+/g, " ").trim();
}

export function wordCount(s: string): number {
  return String(s ?? "").trim().split(/\s+/).filter(Boolean).length;
}

export function dateStr(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function timeStr(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${dateStr(d)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** FNV-1a 32-bit, hex — stable content fingerprint used for record ids & filenames. */
export function hash8(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

const WIN_INVALID = /[\\/:*?"<>|#^[\]]/g;

/** Sanitize a page title into a safe, short filename fragment. */
export function sanitizeFilename(title: string, fallback = "untitled"): string {
  let s = String(title ?? "")
    .replace(WIN_INVALID, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!s) s = fallback;
  if (s.length > 60) s = s.slice(0, 60).trim();
  // Windows forbids trailing dots/spaces on file names
  return s.replace(/[. ]+$/g, "") || fallback;
}

/** Simple rule-based lemmatizer: candidate base forms for an inflected token. */
export function lemmaCandidates(w: string): string[] {
  const out: string[] = [];
  const add = (x: string) => {
    if (x && out.indexOf(x) === -1) out.push(x);
  };
  const word = w.toLowerCase();
  if (/ies$/.test(word)) add(word.slice(0, -3) + "y");
  if (/ves$/.test(word)) {
    add(word.slice(0, -3) + "f");
    add(word.slice(0, -3) + "fe");
  }
  if (/es$/.test(word)) {
    add(word.slice(0, -2));
    add(word.slice(0, -1));
  }
  if (/s$/.test(word) && !/ss$/.test(word)) add(word.slice(0, -1));
  if (/ied$/.test(word)) add(word.slice(0, -3) + "y");
  if (/ed$/.test(word)) {
    add(word.slice(0, -1));
    add(word.slice(0, -2));
    const stem = word.slice(0, -2);
    if (stem.length > 2 && stem[stem.length - 1] === stem[stem.length - 2]) add(stem.slice(0, -1));
  }
  if (/ing$/.test(word)) {
    const stem = word.slice(0, -3);
    add(stem);
    add(stem + "e");
    if (stem.length > 2 && stem[stem.length - 1] === stem[stem.length - 2]) add(stem.slice(0, -1));
  }
  if (/er$/.test(word)) {
    add(word.slice(0, -2));
    add(word.slice(0, -1));
  }
  if (/est$/.test(word)) {
    add(word.slice(0, -3));
    add(word.slice(0, -2));
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Sentence extraction                                                 */
/* ------------------------------------------------------------------ */

/** A run of sentence terminators plus any closing quotes/brackets. */
const TERMINATORS = /[.!?。！？]+["'”’）)\]」』]*/g;
/** Tokens that end with a period without ending a sentence. */
const ABBREVIATIONS =
  /^(e\.g|i\.e|etc|vs|mr|mrs|ms|dr|prof|sr|jr|st|no|fig|figs|approx|cf|al|inc|ltd|co|corp|dept|est|min|max|sec|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|u\.s|u\.k|u\.n|e\.u|a\.m|p\.m|ph\.d|b\.a|m\.a|m\.d|d\.c|v\.i|x\.i)$/i;
/** CJK text may follow a terminator without a space. */
const CJK = /[\u3000-\u303f\u3040-\u30ff\u3400-\u9fff\uff00-\uffef]/;
/** What follows a terminator when a new sentence starts there. */
const SENTENCE_START = /^\s+["'“‘([A-Z0-9\u3000-\u303f\u3040-\u30ff\u3400-\u9fff\uff00-\uffef]/;

/** Type guard for untrusted parsed data (JSON from a page or an API). */
export function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * Whether the word right before a terminator at `end` looks like an
 * abbreviation or an initial ("e.g", "Dr", "U.S", "J.") rather than the last
 * word of a sentence.
 */
function endsWithAbbreviation(text: string, end: number): boolean {
  const m = /(?:^|[^A-Za-z])([A-Za-z][A-Za-z.]*)$/.exec(text.slice(0, end));
  if (!m) return false;
  const token = m[1];
  return token.includes(".") || token.length === 1 || ABBREVIATIONS.test(token);
}

export interface Boundary {
  index: number;
  /** true when no boundary was found within the scan window */
  open: boolean;
}

/** Where, in `before`, the sentence containing the selection starts. */
export function sentenceStartIndex(before: string): Boundary {
  const win = before.length > SENTENCE_SCAN ? before.slice(-SENTENCE_SCAN) : before;
  let best = 0;
  for (const m of win.matchAll(TERMINATORS)) {
    const at = m.index ?? 0;
    const end = at + m[0].length;
    if (end >= win.length) break; // the selection follows a terminator with no gap
    if (CJK.test(win[end])) {
      best = end; // CJK text starts the next sentence without a space
      continue;
    }
    if (!/\s/.test(win[end])) continue; // "3.5", "e.g.x" — not a boundary
    if (endsWithAbbreviation(win, at)) continue;
    const rest = win.slice(end);
    if (!/^\s*$/.test(rest) && !SENTENCE_START.test(rest)) continue;
    best = end;
  }
  return { index: before.length - win.length + best, open: best === 0 && win.length < before.length };
}

/** How much of `after` belongs to the sentence (terminator included). */
export function sentenceEndIndex(after: string): Boundary {
  const win = after.length > SENTENCE_SCAN ? after.slice(0, SENTENCE_SCAN) : after;
  for (const m of win.matchAll(TERMINATORS)) {
    const at = m.index ?? 0;
    const end = at + m[0].length;
    const next = win[end];
    if (next !== undefined && !/\s/.test(next) && !CJK.test(next)) continue;
    if (endsWithAbbreviation(win, at)) continue;
    return { index: end, open: false };
  }
  return { index: win.length, open: win.length < after.length };
}

/**
 * Locate `needle` inside `block`; return -1 when it is absent OR ambiguous
 * (multiple occurrences — we cannot know which one the user selected, and
 * guessing would capture the wrong sentence). Falls back to a shorter prefix
 * only while it stays unique.
 */
function locateUnique(block: string, needle: string): number {
  for (const probe of [needle, needle.slice(0, 60), needle.slice(0, 30)]) {
    if (!probe) break;
    const first = block.indexOf(probe);
    if (first < 0) continue;
    if (block.indexOf(probe, first + probe.length) >= 0) return -1;
    return first;
  }
  return -1;
}

export interface SelectionOffsets {
  start: number;
  end: number;
}

/**
 * Expand a selection into its containing sentence.
 *
 * `offsets` (when present and consistent with the text) pinpoint the
 * selection, so a word that occurs several times is still resolved exactly.
 * Without offsets the selection is located by search and an ambiguous match
 * yields null. A null result always means "no sentence captured" — callers
 * must never invent one. Boundaries ignore decimals ("3.5") and common
 * abbreviations ("e.g.", "Dr.").
 */
export function extractSentence(
  blockText: string,
  selected: string,
  offsets?: SelectionOffsets
): string | null {
  const needle = normalizeSpaces(selected);
  if (!blockText || !needle) return null;

  let text: string;
  let start: number;
  let end: number;
  const o = offsets;
  if (
    o &&
    Number.isInteger(o.start) &&
    Number.isInteger(o.end) &&
    o.start >= 0 &&
    o.end > o.start &&
    o.end <= blockText.length &&
    normalizeSpaces(blockText.slice(o.start, o.end)) === needle
  ) {
    text = blockText;
    start = o.start;
    end = o.end;
  } else {
    text = normalizeSpaces(blockText);
    const idx = locateUnique(text, needle);
    if (idx < 0) return null;
    start = idx;
    end = idx + needle.length;
  }

  const from = sentenceStartIndex(text.slice(0, start));
  const to = sentenceEndIndex(text.slice(end));
  const lead = text.slice(from.index, start);
  const trail = text.slice(end, end + to.index);
  const leadKept = lead.length > SENTENCE_KEEP ? "…" + lead.slice(-SENTENCE_KEEP) : lead;
  const trailKept = trail.length > SENTENCE_KEEP ? trail.slice(0, SENTENCE_KEEP) + "…" : trail;
  return normalizeSpaces(leadKept + text.slice(start, end) + trailKept) || null;
}

/* ------------------------------------------------------------------ */
/* Markdown / URL safety                                               */
/* ------------------------------------------------------------------ */

/**
 * Make a dynamic value safe as inline text inside a markdown list item:
 * single line, no backticks, no emphasis markers, no raw HTML, no wikilinks,
 * no list or block-id syntax smuggled in from page content.
 */
export function escapeInlineValue(s: string): string {
  return normalizeSpaces(s)
    .replace(/`/g, "'")
    .replace(/\*/g, "\\*")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\[\[/g, "\\[\\[")
    .replace(/\]\]/g, "\\]\\]")
    .replace(/\^wp-[0-9a-f]{8}/g, "")
    .replace(/^[-+]\s+/, "")
    .trim();
}

/** Safe inside a double-quoted YAML scalar. */
export function escapeYamlValue(s: string): string {
  return String(s ?? "")
    .replace(/[\r\n]+/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/"/g, "'")
    .trim();
}

const TRACKING_PARAMS =
  /^(utm_[a-z0-9_]+|fbclid|gclid|dclid|_ga|_gl|mc_cid|mc_eid|igshid|msclkid|yclid|twclid|oly_anon_id|oly_enc_id)$/i;

/**
 * Keep only usable http(s) URLs and drop well-known tracking parameters, so
 * the same article opened with and without a campaign tag is one source.
 * Returns "" for anything that is not an http(s) URL.
 */
export function normalizeSourceUrl(raw: string): string {
  let u: URL;
  try {
    u = new URL(String(raw ?? "").trim());
  } catch {
    return "";
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return "";
  for (const key of Array.from(u.searchParams.keys())) {
    if (TRACKING_PARAMS.test(key)) u.searchParams.delete(key);
  }
  return u.href;
}

/** Markdown-link-safe form of a URL (spaces and parentheses percent-encoded). */
export function markdownLinkUrl(url: string): string {
  return String(url ?? "")
    .replace(/ /g, "%20")
    .replace(/\(/g, "%28")
    .replace(/\)/g, "%29");
}

/** Unresolved git conflict markers — never write into such a file automatically. */
export function hasConflictMarkers(content: string): boolean {
  return /^(?:<{7} |>{7} |\|{7} )|^={7}[ \t]*$/m.test(content);
}
