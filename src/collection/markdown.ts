import { UsageRecord } from "./model";
import {
  dateStr,
  escapeInlineValue,
  escapeYamlValue,
  hasConflictMarkers,
  hash8,
  markdownLinkUrl,
  normalizeSourceUrl,
  timeStr,
} from "../util";

export type AppendOutcome = "saved" | "duplicate" | "conflict";

/**
 * Decide what appending `record` (id `id`) to a record file does — the pure
 * core of a save:
 * - the same spot again → nothing is written;
 * - a file with unresolved git conflict markers → nothing is written;
 * - otherwise the record goes at the end, separated by a blank line.
 */
export function appendRecord(
  content: string,
  record: string,
  id: string
): { content: string; outcome: AppendOutcome } {
  if (content.includes(`^${id}`)) return { content, outcome: "duplicate" };
  if (hasConflictMarkers(content)) return { content, outcome: "conflict" };
  const sep = content.endsWith("\n") ? "" : "\n";
  return { content: content + sep + "\n" + record, outcome: "saved" };
}

/**
 * Frontmatter + skeleton for a fresh per-source collection file.
 * `firstRecord` is a complete record, as returned by renderRecord().
 */
export function newFileContent(rec: UsageRecord, firstRecord: string): string {
  const url = rec.source.kind === "web" ? normalizeSourceUrl(rec.source.url ?? "") : "";
  const lines = [
    "---",
    "wordpeek: true",
    `wordpeek_schema: ${rec.schema}`,
    `source: "${escapeYamlValue(rec.source.title)}"`,
  ];
  if (url) lines.push(`source_url: "${escapeYamlValue(url)}"`);
  lines.push(`date: ${dateStr()}`);
  lines.push("tags:");
  lines.push("  - WordPeek");
  lines.push("---", "");
  lines.push(`# 词汇采集：${escapeInlineValue(rec.source.title)}`, "");
  lines.push("## 采集", "");
  lines.push(firstRecord);
  return lines.join("\n");
}

/** The list item of one usage record (its block-id line is appended by renderRecord). */
function renderRecordList(rec: UsageRecord, includeDate: boolean): string {
  const senseSuffix = includeDate ? `（${dateStr()}）` : "";
  const status = rec.senseConfirmed ? "用户确认" : "词典释义，语境义未确认";
  const lemmas = rec.lemmas.map((x) => escapeInlineValue(x)).join("/");
  const lines = [`- **${escapeInlineValue(rec.selected)}** — ${escapeInlineValue(rec.sense || "（未取得释义）")}${senseSuffix}`];
  lines.push(`\t- 原句：${rec.sentence ? escapeInlineValue(rec.sentence) : "未取得原句"}`);
  lines.push(`\t- 释义：${status}（${escapeInlineValue(rec.dictSource)}）`);
  lines.push(`\t- 查询：${escapeInlineValue(rec.query)}（原形候选：${lemmas || "—"}）`);
  if (rec.source.kind === "web") {
    const url = normalizeSourceUrl(rec.source.url ?? "");
    const title = escapeInlineValue(rec.source.title).replace(/\]/g, "\\]");
    lines.push(url ? `\t- 来源：[${title}](${markdownLinkUrl(url)})` : `\t- 来源：${title}`);
  } else if (rec.source.path) {
    const alias = escapeInlineValue(rec.source.title).replace(/\|/g, "/");
    lines.push(`\t- 来源：[[${rec.source.path}|${alias}]]`);
  }
  lines.push(`\t- 采集：${timeStr(new Date(rec.capturedAt))}`);
  lines.push("\t- 备注：");
  return lines.join("\n");
}

export function blockIdLine(rec: UsageRecord): string {
  return `  ^${rec.id}`;
}

/**
 * One usage record as markdown: the list item, a blank line, then the block
 * id on its own line. Obsidian binds a block id to a list item only when the
 * id sits on a separate line with a blank line before it — see
 * help.obsidian.md/links, "Link to a block in a note".
 */
export function renderRecord(rec: UsageRecord, includeDate: boolean): string {
  return `${renderRecordList(rec, includeDate)}\n\n${blockIdLine(rec)}\n`;
}

export interface IndexedWord {
  word: string;
  id: string;
  /** vault path of the record file */
  file: string;
}

const ENTRY_RE = /^[-*] \*\*(.+?)\*\* — /;
const ID_RE = /^\s{0,4}\^wp-[0-9a-f]{8}\s*$/;

/**
 * Scan for record entries and their `^wp-xxxxxxxx` ids. Records are the
 * source of truth; the index is derived and can always be rebuilt. User
 * edits elsewhere in the file are irrelevant to this scan.
 */
export function parseWords(content: string, file: string): IndexedWord[] {
  const out: IndexedWord[] = [];
  let lastWord: string | null = null;
  for (const raw of content.split("\n")) {
    const line = raw.replace(/\t/g, "  ");
    const entry = ENTRY_RE.exec(line);
    if (entry) {
      lastWord = entry[1];
      continue;
    }
    const id = ID_RE.exec(line);
    if (id && lastWord) {
      const blockId = id[0].trim().slice(1);
      if (!out.some((w) => w.id === blockId)) out.push({ word: lastWord, id: blockId, file });
      lastWord = null;
    }
  }
  return out;
}

/** True when the file holds no record entry at all (frontmatter and headings may remain). */
export function recordListIsEmpty(content: string): boolean {
  return !/^[-*] \*\*.+?\*\* — /m.test(content);
}

/**
 * Resolve the record file for a source. File identity is the URL/path
 * fingerprint (design doc §4: URL identity is independent of the filename),
 * so a page whose <title> changed keeps writing to its existing file; the
 * slug part is readability only and is assigned when the file is created.
 */
export function resolveSourceFile(files: string[], dir: string, keyHash: string, slug: string): string {
  const prefix = dir ? dir + "/" : "";
  const suffix = `--${keyHash}.md`;
  const hit = files.find((f) => f.startsWith(prefix) && f.endsWith(suffix));
  if (hit) return hit;
  return `${prefix}${slug}--${keyHash}.md`;
}

interface SourceKey {
  kind: "web" | "note";
  url?: string;
  path?: string;
}

export function sourceKeyHash(source: SourceKey): string {
  const key = source.kind === "web" ? normalizeSourceUrl(source.url ?? "") : source.path ?? "";
  return hash8(key);
}

/**
 * Remove an exact, untouched record (as written by renderRecord). Returns
 * `removed: false` when the record is absent or has been edited since —
 * callers must not report success in that case. The blank line that preceded
 * the record is kept, so neighbours stay separated.
 */
export function removeBlock(content: string, record: string): { content: string; removed: boolean } {
  const needle = record.trimEnd();
  if (!needle) return { content, removed: false };
  const idx = content.indexOf(needle);
  if (idx < 0) return { content, removed: false };
  let end = idx + needle.length;
  while (end < content.length && content[end] === "\n") end += 1;
  const out = content.slice(0, idx) + content.slice(end);
  return { content: out.replace(/\n{2,}$/, "\n"), removed: true };
}

/** Render the rebuildable cross-article vocabulary index. */
export function renderIndex(words: IndexedWord[], generatedAt: string): string {
  const byWord = new Map<string, IndexedWord[]>();
  for (const w of words) {
    const list = byWord.get(w.word) ?? [];
    list.push(w);
    byWord.set(w.word, list);
  }
  const lines = [
    "---",
    "wordpeek: true",
    "tags:",
    "  - WordPeek",
    "---",
    "",
    "# 词汇索引",
    "",
    "> 由 WordPeek 重建（命令：WordPeek: 重建词汇索引）。本文件可随时重建，记录正文才是原始数据。",
    `> 最近重建：${generatedAt}`,
    "",
  ];
  const sorted = [...byWord.keys()].sort((a, b) => {
    const la = a.toLowerCase();
    const lb = b.toLowerCase();
    return la < lb ? -1 : la > lb ? 1 : a < b ? -1 : a > b ? 1 : 0;
  });
  if (!sorted.length) {
    lines.push("（还没有收录任何词。在阅读时选中单词 → 查词 → 收录原句。）");
  }
  for (const word of sorted) {
    const links = byWord
      .get(word)!
      .map((w) => `[[${w.file}#^${w.id}|${w.file.split("/").pop()!.replace(/\.md$/, "")}]]`)
      .join("、");
    lines.push(`- **${word}** — ${links}`);
  }
  lines.push("");
  return lines.join("\n");
}
