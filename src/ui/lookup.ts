import { App, Modal, Notice, Setting } from "obsidian";
import { SourceRef, makeRecord } from "../collection/model";
import { CollectionRepository } from "../collection/repository";
import { DefResult, DictionaryService } from "../dictionary/service";
import { WordPeekSettings } from "../settings";
import { MAX_SELECTION_TOKENS, cleanText, wordCount } from "../util";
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
    const info = contentEl.createDiv();
    info.addClass("wordpeek-phonetics");
    info.setText("…");

    this.result = await this.plugin.dict.lookup(query, this.plugin.settings);
    if (this.aborted) return;

    info.setText("");
    const ph = contentEl.createDiv();
    ph.addClass("wordpeek-phonetics");
    const parts: string[] = [];
    if (this.result.phonetic) parts.push("/" + this.result.phonetic + "/");
    if (this.result.phoneticUs) parts.push("US /" + this.result.phoneticUs + "/");
    if (this.result.phoneticUk) parts.push("UK /" + this.result.phoneticUk + "/");
    if (parts.length) ph.setText(parts.join("　"));
    else ph.setText(t().sourceLabel + "：" + this.result.label);

    if (this.result.status !== "ok") {
      const warn = contentEl.createDiv();
      warn.addClass("wordpeek-status");
      warn.setText(
        this.result.status === "miss"
          ? t().dictMiss
          : t().dictOffline + "（" + this.result.status + "）"
      );
    }

    // definitions — click to mark as the sense for this context
    if (this.result.defs.length) {
      const list = contentEl.createDiv();
      list.addClass("wordpeek-defs");
      this.result.defs.slice(0, 8).forEach((def, i) => {
        const row = list.createDiv();
        row.addClass("wordpeek-def");
        row.setText((i + 1) + ". " + def);
        row.addEventListener("click", () => {
          this.selectedSense = def;
          this.senseConfirmed = true;
          for (const other of Array.from(list.children)) other.removeClass("is-selected");
          row.addClass("is-selected");
        });
      });
      const hint = contentEl.createDiv();
      hint.addClass("wordpeek-status");
      hint.setText(t().senseHint);
    }

    // sentence snapshot — editable, honest when extraction failed
    const sentLabel = contentEl.createDiv();
    sentLabel.addClass("wordpeek-status");
    sentLabel.setText("原句" + (this.req.sentence ? "（快照，可修改）" : "：" + t().sentenceMissing));
    const sentArea = contentEl.createEl("textarea");
    sentArea.addClass("wordpeek-sentence");
    sentArea.value = this.sentence;
    sentArea.addEventListener("input", () => {
      this.sentence = sentArea.value;
    });

    const dest = contentEl.createDiv();
    dest.addClass("wordpeek-status");
    dest.setText(t().collectTo + " " + this.plugin.repo.filePathFor(this.req.source));

    const btns = contentEl.createDiv();
    btns.addClass("wordpeek-buttons");
    const btnClose = btns.createEl("button", { text: t().close });
    btnClose.addEventListener("click", () => this.close());
    const btnSave = btns.createEl("button", { text: t().collect, cls: "mod-cta" });
    btnSave.addEventListener("click", () => void this.save());
  }

  private async save(): Promise<void> {
    if (this.saving) return;
    this.saving = true;
    const { contentEl } = this;
    try {
      const defs = this.result?.defs ?? [];
    const sense = this.selectedSense ?? (defs.length ? defs[0] : "");
    const rec = makeRecord({
      selected: cleanText(this.req.selected),
      query: cleanText(this.req.selected).toLowerCase(),
      lemmas: [],
      sentence: this.sentence.trim() || null,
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
    // success state: undo / open record / close, no navigation away
    contentEl.empty();
    const ok = contentEl.createDiv();
    ok.addClass("wordpeek-success");
    ok.createEl("h4", { text: "✓ " + t().collected });
    ok.createEl("div", { text: saved.path });
    const btns2 = contentEl.createDiv();
    btns2.addClass("wordpeek-buttons");
    const btnUndo = btns2.createEl("button", { text: t().undo });
    btnUndo.addEventListener("click", async () => {
      const r = await this.plugin.repo.undo(saved.path, saved.block);
      new Notice(r === "undone" ? t().undoDone : t().undoModified);
      this.close();
    });
    const btnOpen = btns2.createEl("button", { text: t().openRecord });
    btnOpen.addEventListener("click", () => {
      void this.app.workspace.openLinkText(saved.path + "#^" + (rec.id), "");
      this.close();
    });
    const btnClose = btns2.createEl("button", { text: t().close, cls: "mod-cta" });
    btnClose.addEventListener("click", () => this.close());
    } catch (e) {
      // save failed (disk/permission/…) — let the user retry, button re-enables
      this.saving = false;
      new Notice("WordPeek：" + String((e as Error)?.message ?? e) + "——可重试");
    }
  }

  onClose() {
    this.aborted = true;
    this.contentEl.empty();
  }
}
