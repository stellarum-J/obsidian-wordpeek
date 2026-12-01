import { App, Modal, Notice } from "obsidian";
import { makeRecord, SourceRef, UsageRecord } from "../collection/model";
import { CollectionRepository, RecordWriteError, SaveResult } from "../collection/repository";
import { DefResult, DictionaryService } from "../dictionary/service";
import { WordPeekSettings } from "../settings";
import { cleanText, normalizeSpaces } from "../util";
import { t } from "../i18n";

export interface LookupRequest {
  selected: string;
  /** sentence snapshot; null = extraction honestly failed */
  sentence: string | null;
  source: SourceRef;
}

/**
 * Compact lookup & collection panel. Lives on the Obsidian host side so the
 * page keeps its scroll position and focus; the sentence snapshot is
 * editable before saving. Saving never navigates away.
 */
export class LookupPanel extends Modal {
  private result: DefResult | null = null;
  private selectedSense: string | null = null;
  private senseConfirmed = false;
  private sentence: string;
  private aborted = false;
  private saving = false;
  private saveButton: HTMLButtonElement | null = null;

  constructor(
    app: App,
    private plugin: {
      settings: WordPeekSettings;
      dict: DictionaryService;
      repo: CollectionRepository;
    },
    private req: LookupRequest
  ) {
    super(app);
    this.sentence = req.sentence ?? "";
  }

  async onOpen() {
    this.modalEl.addClass("wordpeek-modal");
    const { contentEl } = this;
    const query = cleanText(this.req.selected);

    contentEl.createEl("h4", { text: "📖 " + query });
    const info = contentEl.createDiv({ cls: "wordpeek-phonetics", text: "…" });

    this.result = await this.plugin.dict.lookup(query, this.plugin.settings);
    if (this.aborted) return;

    const parts: string[] = [];
    if (this.result.phonetic) parts.push("/" + this.result.phonetic + "/");
    if (this.result.phoneticUs) parts.push("US /" + this.result.phoneticUs + "/");
    if (this.result.phoneticUk) parts.push("UK /" + this.result.phoneticUk + "/");
    if (this.result.lemma) parts.push(t().lemmaLabel + "：" + this.result.lemma);
    info.setText(parts.join("　"));

    contentEl.createDiv({ cls: "wordpeek-status", text: t().sourceLabel + "：" + this.result.label });

    if (this.result.status !== "ok") {
      contentEl.createDiv({
        cls: "wordpeek-status",
        text: this.result.status === "miss" ? t().dictMiss : t().dictOffline,
      });
    }

    // definitions — click to mark the sense for this context
    if (this.result.defs.length) {
      const list = contentEl.createDiv({ cls: "wordpeek-defs" });
      this.result.defs.slice(0, 8).forEach((def, i) => {
        const row = list.createDiv({ cls: "wordpeek-def", text: i + 1 + ". " + def });
        row.addEventListener("click", () => {
          this.selectedSense = def;
          this.senseConfirmed = true;
          for (const other of Array.from(list.children)) other.removeClass("is-selected");
          row.addClass("is-selected");
        });
      });
      contentEl.createDiv({ cls: "wordpeek-status", text: t().senseHint });
    }

    // sentence snapshot — editable, honest when extraction failed
    contentEl.createDiv({
      cls: "wordpeek-status",
      text: t().sentenceLabel + (this.req.sentence ? t().sentenceSnapshot : t().sentenceMissing),
    });
    const sentArea = contentEl.createEl("textarea", { cls: "wordpeek-sentence" });
    sentArea.value = this.sentence;
    sentArea.addEventListener("input", () => {
      this.sentence = sentArea.value;
    });

    contentEl.createDiv({
      cls: "wordpeek-status",
      text: t().collectTo + " " + this.plugin.repo.filePathFor(this.req.source),
    });

    const btns = contentEl.createDiv({ cls: "wordpeek-buttons" });
    btns.createEl("button", { text: t().close }).addEventListener("click", () => this.close());
    this.saveButton = btns.createEl("button", { text: t().collect, cls: "mod-cta" });
    this.saveButton.addEventListener("click", () => void this.save());
  }

  private async save(): Promise<void> {
    if (this.saving) return;
    this.saving = true;
    if (this.saveButton) this.saveButton.disabled = true;
    try {
      const defs = this.result?.defs ?? [];
      // no definition tapped → the first dictionary sense, stored as "unconfirmed"
      const sense = this.selectedSense ?? (defs.length ? defs[0] : "");
      const selected = normalizeSpaces(this.req.selected);
      const rec = makeRecord({
        selected,
        query: selected.toLowerCase(),
        lemmas: this.result?.lemma ? [this.result.lemma] : [],
        sentence: normalizeSpaces(this.sentence) || null,
        sense: cleanText(sense) || "（未取得释义）",
        senseConfirmed: this.senseConfirmed,
        dictSource: this.result?.status === "ok" ? this.result.label : "（未取得释义）",
        source: this.req.source,
        capturedAt: new Date().toISOString(),
      });
      const saved = await this.plugin.repo.save(rec, this.plugin.settings.includeDate);
      if (this.aborted) return;
      if (saved.outcome === "duplicate") {
        new Notice(t().duplicate);
        this.close();
        return;
      }
      new Notice(t().savedTo + saved.path);
      this.showSaved(rec, saved);
    } catch (e) {
      // nothing written — let the user retry once the cause is fixed
      this.saving = false;
      if (this.saveButton) this.saveButton.disabled = false;
      new Notice(
        e instanceof RecordWriteError
          ? t().conflictPaused
          : t().saveFailed + (e instanceof Error ? e.message : String(e))
      );
    }
  }

  /** Success state: undo / open record / close. None of them navigates the reading tab away. */
  private showSaved(rec: UsageRecord, saved: SaveResult): void {
    const { contentEl } = this;
    contentEl.empty();
    const ok = contentEl.createDiv({ cls: "wordpeek-success" });
    ok.createEl("h4", { text: "✓ " + t().collected });
    ok.createDiv({ text: saved.path });

    const btns = contentEl.createDiv({ cls: "wordpeek-buttons" });
    btns.createEl("button", { text: t().undo }).addEventListener("click", () => void this.undo(saved));
    btns.createEl("button", { text: t().openRecord }).addEventListener("click", () => {
      this.close();
      void this.app.workspace.openLinkText(saved.path + "#^" + rec.id, "", "tab");
    });
    btns.createEl("button", { text: t().close, cls: "mod-cta" }).addEventListener("click", () => this.close());
  }

  private async undo(saved: SaveResult): Promise<void> {
    const r = await this.plugin.repo.undo(saved.path, saved.block, saved.created);
    new Notice(r === "undone" ? t().undoDone : t().undoModified);
    this.close();
  }

  onClose() {
    this.aborted = true;
    this.contentEl.empty();
  }
}
