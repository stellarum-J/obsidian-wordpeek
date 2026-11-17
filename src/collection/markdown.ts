import { UsageRecord } from "./model";
import { dateStr, escapeInlineValue, escapeYamlValue, hash8, timeStr } from "../util";

/** Frontmatter + skeleton for a fresh per-source collection file. */
export function newFileContent(rec: UsageRecord, firstBlock: string): string {
  const lines = [
    "---",
    "wordpeek: true",
    `wordpeek_schema: ${rec.schema}`,
    `source: "${escapeYamlValue(rec.source.title)}"`,
  ];
  if (rec.source.url) lines.push(`source_url: "${escapeYamlValue(rec.source.url)}"`);
  lines.push(`date: ${dateStr()}`);
  lines.push("tags:");
  lines.push("  - WordPeek");
  lines.push("---", "");
  lines.push(`# 词汇采集：${rec.source.title}`, "");
  lines.push("## 采集", "");
  lines.push(firstBlock);
  return lines.join("\n");
}

/** One usage record as a markdown list block ending with its stable block id. */
export function renderBlock(rec: UsageRecord, includeDate: boolean): string {
  const senseSuffix = includeDate ? `（${dateStr()}）` : "";
  const lines: string[] = [];
  const sense = rec.sense || "（未取得释义）";
  lines.push(`- **${escapeInlineValue(rec.selected)}** — ${escapeInlineValue(sense)}${senseSuffix}`);
  lines.push(`\t- 原句：${rec.sentence ? escapeInlineValue(rec.sentence) : "未取得原句"}`);
  lines.push(
    `\t- 释义：${rec.senseConfirmed ? "用户确认" : "词典释义，语境义未确认"}（${escapeInlineValue(rec.dictSource)}）`
  );
  const lemmaLine = rec.lemmas.length ? rec.lemmas.join("/") : "—";
  lines.push(`\t- 查询：${escapeInlineValue(rec.query)}（原形候选：${lemmaLine}）`);
  if (rec.source.kind === "web" && rec.source.url) {
    lines.push(`\t- 来源：[${escapeInlineValue(rec.source.title)}](${rec.source.url})`);
  } else if (rec.source.kind === "note" && rec.source.path) {
    lines.push(`\t- 来源：[[${rec.source.path}|${escapeInlineValue(rec.source.title)}]]`);
  }
  lines.push(`\t- 采集：${timeStr(new Date(rec.capturedAt))}`);
  lines.push("\t- 备注：");
  lines.push(`  ^${rec.id}`);
  return lines.join("\n");
}

export interface IndexedWord {
  word: string;
  id: string;
  /** vault path of the record file */
  file: string;
}

/**
 * Loose scan for `^wp-xxxxxxxx` ids and their entry lines. Records are the
 * source of truth; the index is derived and can always be rebuilt.
 */
export function parseWords(content: string, file: string): IndexedWord[] {
  const out: IndexedWord[] = [];
  const lines = content.split("\n");
  let lastWord: string | null = null;
  const entryRe = /^[-*]\s\*\*(.+?)\*\*\s—\s/;
  const idRe = /^\s*\^wp-[0-9a-f]{8}\s*$/;
  for (const raw of lines) {
    const line = raw.replace(/\t/g, "  ");
    const entry = entryRe.exec(line);
    if (entry) lastWord = entry[1];
    const id = idRe.exec(line);
    if (id && lastWord) {
      const blockId = id[0].trim().slice(1); // strip leading ^
      if (!out.some((w) => w.id === blockId)) out.push({ word: lastWord, id: blockId, file });
    }
  }
  return out;
}

/**
 * Resolve the record file for a source. File identity is the URL/path
 * fingerprint (§4: URL identity is independent of the filename), so a page
 * whose <title> changed keeps writing to its existing file; the slug part is
 * readability only and is assigned when the file is first created.
 */
export function resolveSourceFile(files: string[], dir: string, keyHash: string, slug: string): string {
  const prefix = dir ? dir + "/" : "";
  const suffix = `--${keyHash}.md`;
  const hit = files.find((f) => f.startsWith(prefix) && f.endsWith(suffix));
  if (hit) return hit;
  return `${prefix}${slug}--${keyHash}.md`;
}

export function sourceKeyHash(source: Pick<SourceRefLike, "kind" | "url" | "path">): string {
  const key = source.kind === "web" ? source.url ?? "" : source.path ?? "";
  return hash8(key);
}

interface SourceRefLike {
  kind: "web" | "note";
  url?: string;
  path?: string;
}

/**
 * Remove an exact, untouched record block. Returns `removed: false` when the
 * block is absent or has been edited since — callers must not report success.
 */
export function removeBlock(content: string, block: string): { content: string; removed: boolean } {
  const needle = block.trimEnd();
  const idx = content.indexOf(needle);
  if (idx < 0) return { content, removed: false };
  let start = idx;
  if (start > 0 && content[start - 1] === "\n" && content[start - 2] === "\n") start -= 1;
  let end = idx + needle.length;
  while (end < content.length && content[end] === "\n") end += 1;
  return { content: content.slice(0, start) + content.slice(end), removed: true };
}

/** Render the rebuildable cross-article vocabulary index. */
export function renderIndex(words: IndexedWord[], generatedAt: string): string {
  const byWord = new Map<string, IndexedWord[]>();
  for (const w of words) {
    const list = byWord.get(w.word) ?? [];
    list.push(w);
    byWord.set(w.word, list);
  }
  const lines: string[] = [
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
  const wordsSorted = [...byWord.keys()].sort((a, b) => a.localeCompare(b, "en"));
  if (!wordsSorted.length) {
    lines.push("（还没有收录任何词。在阅读时选中单词 → 查词 → 收录原句。）");
  }
  for (const word of wordsSorted) {
    const links = byWord
      .get(word)!
      .map((w) => `[[${w.file}#^${w.id}|${w.file.replace(/\.md$/, "")}]]`)
      .join("、");
    lines.push(`- **${word}** — ${links}`);
  }
  lines.push("");
  return lines.join("\n");
}
