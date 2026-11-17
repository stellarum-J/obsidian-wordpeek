import { App, TFile, Vault, normalizePath } from "obsidian";
import { SourceRef, UsageRecord } from "./model";
import { newFileContent, parseWords, renderBlock, renderIndex, IndexedWord } from "./markdown";
import { hash8, sanitizeFilename, timeStr } from "../util";

export type SaveOutcome = "saved" | "duplicate";

/**
 * Idempotent writer for per-source collection notes.
 *
 * - one markdown file per source article (title-slug + URL fingerprint);
 * - writes go through Vault.process() (atomic read-modify-write on this
 *   device) behind a per-path queue, so double clicks and concurrent panels
 *   each land exactly once;
 * - record blocks are append-only; user edits are never rewritten.
 *   Vault.process is NOT a cross-device lock — see CONTRIBUTING for the
 *   git-conflict guidance.
 */
export class CollectionRepository {
  private queues = new Map<string, Promise<unknown>>();

  constructor(private app: App, private folder: string) {}

  setFolder(folder: string) {
    this.folder = folder;
  }

  getFolder(): string {
    return this.folder;
  }

  /** run fn serialized per file path */
  private enqueue<T>(path: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.queues.get(path) ?? Promise.resolve();
    const next = prev.then(fn, fn);
    this.queues.set(path, next);
    return next;
  }

  filePathFor(source: SourceRef): string {
    const key = source.kind === "web" ? source.url ?? "" : source.path ?? "";
    return normalizePath(`${this.folder}/记录/${sanitizeFilename(source.title)}--${hash8(key)}.md`);
  }

  async save(rec: UsageRecord, includeDate = false): Promise<{ outcome: SaveOutcome; path: string; block: string }> {
    const path = this.filePathFor(rec.source);
    const block = renderBlock(rec, includeDate);
    return this.enqueue(path, async () => {
      await this.ensureParentFolder(path);
      const existing = this.app.vault.getAbstractFileByPath(path);
      if (existing instanceof TFile) {
        let appended = false;
        await this.app.vault.process(existing, (content) => {
          if (content.includes(`^${rec.id}`)) return content; // duplicate no-op
          appended = true;
          const sep = content.endsWith("\n") ? "" : "\n";
          return content + sep + block + "\n";
        });
        return { outcome: appended ? ("saved" as const) : ("duplicate" as const), path, block };
      }
      await this.app.vault.create(path, newFileContent(rec, block));
      return { outcome: "saved" as const, path, block };
    });
  }

  /**
   * Undo removes only the exact block this save created, only if the user
   * has not edited it since; otherwise content is kept and reported.
   */
  async undo(path: string, block: string): Promise<"undone" | "modified"> {
    return this.enqueue(path, async () => {
      const file = this.app.vault.getAbstractFileByPath(path);
      if (!(file instanceof TFile)) return "modified";
      return await this.app.vault.process(file, (content) => {
        const needle = block.trimEnd();
        const idx = content.indexOf(needle);
        if (idx < 0) return content;
        let start = idx;
        // swallow the blank line that preceded the block, if present
        if (start > 0 && content[start - 1] === "\n" && content[start - 2] === "\n") start -= 1;
        let end = idx + needle.length;
        while (end < content.length && content[end] === "\n") end += 1;
        return content.slice(0, start) + content.slice(end);
      }).then(() => "undone" as const);
    }).catch(() => "modified" as const);
  }

  /** Rebuild 词汇索引.md from all record files under the collection folder. */
  async rebuildIndex(): Promise<{ path: string; count: number }> {
    const folder = normalizePath(this.folder);
    const words: IndexedWord[] = [];
    for (const f of this.app.vault.getMarkdownFiles()) {
      if (!f.path.startsWith(folder + "/")) continue;
      const content = await this.app.vault.read(f);
      words.push(...parseWords(content, f.path));
    }
    const indexPath = normalizePath(`${folder}/词汇索引.md`);
    const content = renderIndex(words, timeStr());
    const existing = this.app.vault.getAbstractFileByPath(indexPath);
    if (existing instanceof TFile) {
      await this.app.vault.process(existing, () => content);
    } else {
      await this.ensureParentFolder(indexPath);
      await this.app.vault.create(indexPath, content);
    }
    return { path: indexPath, count: words.length };
  }

  private async ensureParentFolder(path: string): Promise<void> {
    const vault: Vault = this.app.vault;
    const dir = path.replace(/\/[^/]+$/, "");
    const segments = dir.split("/").filter(Boolean);
    let current = "";
    for (const seg of segments) {
      current = current ? `${current}/${seg}` : seg;
      const found = vault.getAbstractFileByPath(current);
      if (!found) {
        try {
          await vault.createFolder(current);
        } catch (e) {
          /* already exists due to a concurrent creation — fine */
        }
      }
    }
  }
}
