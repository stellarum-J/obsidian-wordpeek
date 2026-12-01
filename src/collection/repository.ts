import { App, TFile, TFolder, Vault, normalizePath } from "obsidian";
import { SourceRef, UsageRecord } from "./model";
import {
  AppendOutcome,
  IndexedWord,
  appendRecord,
  newFileContent,
  parseWords,
  recordListIsEmpty,
  removeBlock,
  renderIndex,
  renderRecord,
  resolveSourceFile,
  sourceKeyHash,
} from "./markdown";
import { hasConflictMarkers, sanitizeFilename, timeStr } from "../util";

export type SaveOutcome = "saved" | "duplicate";

export interface SaveResult {
  outcome: SaveOutcome;
  path: string;
  /** exact record text written; undo matches against it */
  block: string;
  /** true when this save created the record file */
  created: boolean;
}

/** The record file contains unresolved git conflict markers; nothing was written. */
export class RecordWriteError extends Error {
  constructor(public readonly path: string) {
    super(`unresolved conflict markers in ${path}`);
    this.name = "RecordWriteError";
  }
}

/**
 * Idempotent writer for per-source collection notes.
 *
 * - one markdown file per source article (title slug + URL/path fingerprint);
 * - every write goes through Vault.process() (atomic read-modify-write on
 *   this device) behind a per-path queue, so double clicks and concurrent
 *   panels each land exactly once;
 * - record blocks are append-only; user edits are never rewritten;
 * - a file that still carries git conflict markers is left untouched: two
 *   devices may have appended different records and the conflict must be
 *   resolved by a person, not overwritten (design doc §8).
 *
 * Only the collection folder is ever listed — never the whole vault.
 * Vault.process() is a same-device guarantee, not a cross-device lock.
 */
export class CollectionRepository {
  private queues = new Map<string, Promise<unknown>>();

  /** `getFolder` is read on every use, so a settings change applies immediately. */
  constructor(private app: App, private getFolder: () => string) {}

  filePathFor(source: SourceRef): string {
    const dir = this.recordDir();
    const keyHash = sourceKeyHash(source);
    const existing = this.listFiles(dir);
    return normalizePath(resolveSourceFile(existing, dir, keyHash, sanitizeFilename(source.title)));
  }

  async save(rec: UsageRecord, includeDate = false): Promise<SaveResult> {
    const path = this.filePathFor(rec.source);
    const block = renderRecord(rec, includeDate);
    return this.enqueue(path, async () => {
      await this.ensureParentFolder(path);
      const existing = this.app.vault.getAbstractFileByPath(path);
      if (!(existing instanceof TFile)) {
        await this.app.vault.create(path, newFileContent(rec, block));
        return { outcome: "saved" as const, path, block, created: true };
      }
      const state: { outcome: AppendOutcome } = { outcome: "duplicate" };
      await this.app.vault.process(existing, (content) => {
        const r = appendRecord(content, block, rec.id);
        state.outcome = r.outcome;
        return r.content;
      });
      const outcome = state.outcome;
      if (outcome === "conflict") throw new RecordWriteError(path);
      return {
        outcome: outcome === "saved" ? ("saved" as const) : ("duplicate" as const),
        path,
        block,
        created: false,
      };
    });
  }

  /**
   * Undo removes only the exact record this save created, and only if the
   * user has not edited it since. A file created by that save goes to the
   * user's trash once it holds no other record.
   */
  async undo(path: string, block: string, removeFileIfEmpty: boolean): Promise<"undone" | "modified"> {
    return this.enqueue(path, async () => {
      const file = this.app.vault.getAbstractFileByPath(path);
      if (!(file instanceof TFile)) return "modified";
      let removed = false;
      let remaining = "";
      await this.app.vault.process(file, (content) => {
        if (hasConflictMarkers(content)) return content;
        const r = removeBlock(content, block);
        removed = r.removed;
        remaining = r.content;
        return r.content;
      });
      if (!removed) return "modified";
      if (removeFileIfEmpty && recordListIsEmpty(remaining)) {
        try {
          await this.app.fileManager.trashFile(file);
        } catch {
          // the empty skeleton staying behind is harmless
        }
      }
      return "undone";
    }).catch(() => "modified" as const);
  }

  /** Rebuild 词汇索引.md from all record files under the collection folder. */
  async rebuildIndex(): Promise<{ path: string; count: number }> {
    const folder = normalizePath(this.getFolder());
    const words: IndexedWord[] = [];
    for (const file of this.collectMarkdown(folder)) {
      words.push(...parseWords(await this.app.vault.read(file), file.path));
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

  private recordDir(): string {
    return normalizePath(`${this.getFolder()}/记录`);
  }

  /** run fn serialized per file path */
  private enqueue<T>(path: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.queues.get(path) ?? Promise.resolve();
    const next = prev.then(fn, fn);
    this.queues.set(path, next.catch(() => undefined));
    return next;
  }

  /** Markdown files directly inside `dir` (an existing folder; otherwise []). */
  private listFiles(dir: string): string[] {
    const folder = this.app.vault.getAbstractFileByPath(dir);
    if (!(folder instanceof TFolder)) return [];
    const out: string[] = [];
    for (const child of folder.children) {
      if (child instanceof TFile && child.extension === "md") out.push(child.path);
    }
    return out;
  }

  /** Markdown files under `dir`, subfolders included. */
  private collectMarkdown(dir: string): TFile[] {
    const root = this.app.vault.getAbstractFileByPath(dir);
    const out: TFile[] = [];
    if (root instanceof TFolder) {
      const walk = (folder: TFolder): void => {
        for (const child of folder.children) {
          if (child instanceof TFile) {
            if (child.extension === "md") out.push(child);
          } else if (child instanceof TFolder) {
            walk(child);
          }
        }
      };
      walk(root);
    }
    return out;
  }

  private async ensureParentFolder(path: string): Promise<void> {
    const vault: Vault = this.app.vault;
    const dir = path.replace(/\/[^/]+$/, "");
    const segments = dir.split("/").filter(Boolean);
    let current = "";
    for (const seg of segments) {
      current = current ? `${current}/${seg}` : seg;
      if (!vault.getAbstractFileByPath(current)) {
        try {
          await vault.createFolder(current);
        } catch {
          // already exists due to a concurrent creation — fine
        }
      }
    }
  }
}
