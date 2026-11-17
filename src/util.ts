/* WordPeek — shared pure helpers (no Obsidian imports; unit-testable) */

export const SCHEMA_VERSION = 1;
export const MAX_SELECTION_TOKENS = 12;

export function cleanText(s: string): string {
  return String(s ?? "")
    .replace(/<\/?(em|b)>/g, "")
    .replace(/\s+/g, " ")
    .trim();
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

const WIN_INVALID = /[\\/:*?"<>|#^\[\]]/g;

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

/**
 * Expand a selection into its containing sentence inside `blockText`
 * (the flattened text of the enclosing block element / editor line).
 * Returns null when the selection cannot be located in the block text —
 * callers must show "no sentence captured" instead of inventing one.
 */
/**
 * Locate `needle` inside `block`; return -1 when it is absent OR ambiguous
 * (multiple occurrences — we cannot know which one the user selected, and
 * guessing would fabricate the wrong sentence).
 * Falls back to a shorter prefix only while it stays unique.
 */
function locateUnique(block: string, needle: string): number {
  for (const probe of [needle, needle.slice(0, 60), needle.slice(0, 30)]) {
    if (!probe) break;
    const first = block.indexOf(probe);
    if (first < 0) continue;
    const second = block.indexOf(probe, first + probe.length);
    if (second >= 0) return -1;
    return first;
  }
  return -1;
}

export function expandSentence(blockText: string, selected: string): string | null {
  const block = normalizeSpaces(blockText);
  const needle = normalizeSpaces(selected);
  if (!block || !needle) return null;
  const idx = locateUnique(block, needle);
  if (idx < 0) return null;
  const before = block.slice(0, idx);
  const after = block.slice(idx + needle.length);
  // boundaries: sentence punctuation followed by space, so abbreviations like
  // "e.g." inside a running sentence are still best-effort (editable in UI)
  const m1 = before.match(/[^.!?。！？;；]{0,300}$/);
  const m2 = after.match(/^[^.!?。！？;；]{0,300}/);
  let afterPart = m2 ? m2[0] : "";
  // keep the terminating punctuation itself (". " boundary ate the period)
  const stopChar = after[afterPart.length] ?? "";
  if (/[.!?。！？;；]/.test(stopChar)) afterPart += stopChar;
  const sentence = ((m1 ? m1[0] : "") + needle + afterPart).trim();
  return sentence || null;
}

export function normalizeSpaces(s: string): string {
  return String(s ?? "").replace(/\s+/g, " ").trim();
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

/**
 * Escape a dynamic value used after "：" inside a markdown list item.
 * Covers list markers, headings, quotes, block refs, wikilinks and inline code.
 */
export function escapeInlineValue(s: string): string {
  return String(s ?? "")
    .replace(/`/g, "'")
    .replace(/\[\[/g, "\\[\\[")
    .replace(/\\u0000/g, " ")
    .replace(/^\s*([-*+]\s+)/, "")
    .replace(/\s*\^wp-[0-9a-f]{8}\s*$/g, "");
}

/** Escape a value used inside YAML frontmatter (single-line, quote-wrapped by caller). */
export function escapeYamlValue(s: string): string {
  return String(s ?? "").replace(/[\r\n]+/g, " ").replace(/"/g, "'");
}
