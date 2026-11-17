import { Menu, Notice, Platform, Plugin } from "obsidian";
import { DEFAULT_SETTINGS, WordPeekSettings } from "./settings";
import { LocalDictionary } from "./dictionary/local";
import { DictionaryService } from "./dictionary/service";
import { CollectionRepository } from "./collection/repository";
import { WebViewerCapture, WebContext } from "./capture/webviewer";
import { captureFromEditor, captureFromReadingView, NoteContext } from "./capture/markdown";
import { LookupPanel, LookupRequest } from "./ui/lookup";
import { WordPeekSettingTab } from "./ui/settings";
import { expandSentence, cleanText, wordCount, MAX_SELECTION_TOKENS } from "./util";
import { t } from "./i18n";

export default class WordPeekPlugin extends Plugin {
  settings: WordPeekSettings = DEFAULT_SETTINGS;
  local = new LocalDictionary();
  dict!: DictionaryService;
  repo!: CollectionRepository;
  web!: WebViewerCapture;

  async onload() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
    this.dict = new DictionaryService(this.local);
    this.repo = new CollectionRepository(this.app, this.settings.collectionFolder);
    this.web = new WebViewerCapture(
      () => {
        try {
          return this.app.workspace.getLeavesOfType("webviewer");
        } catch (e) {
          return [];
        }
      },
      () => {
        try {
          return this.app.workspace.getMostRecentLeaf();
        } catch (e) {
          return null;
        }
      },
      (ctx) => void this.openWebLookup(ctx)
    );
    this.syncWebCapture();
    this.registerEvent(
      this.app.workspace.on("layout-change", () => setTimeout(() => {
        if (this.settings.webviewerEnabled) this.web.attachAll();
      }, 600))
    );

    // editor right-click (Live Preview editing state / source mode)
    this.registerEvent(
      this.app.workspace.on("editor-menu", (menu, editor) => {
        if (!editor.getSelection()) return;
        const file = this.app.workspace.getActiveFile();
        if (!file) return;
        menu.addItem((item) =>
          item
            .setTitle(t().menuLookup)
            .setIcon("book-open")
            .onClick(() => {
              const ctx = captureFromEditor(editor, file);
              if (ctx) this.openNoteLookup(ctx);
              else new Notice(t().noSelection);
            })
        );
      })
    );

    // reading view right-click — only takes over while text is selected
    this.registerDomEvent(document, "contextmenu", (e: MouseEvent) => this.onReadingContextMenu(e), {
      capture: true,
    });

    this.addCommand({
      id: "lookup-selection",
      name: "查词释义（选中文本）",
      callback: () => void this.lookupAnywhere(),
    });
    this.addCommand({
      id: "lookup-webviewer",
      name: "查词释义（内置浏览器选区）",
      callback: () => void this.web.lookupFromCommand(),
    });
    this.addCommand({
      id: "rebuild-index",
      name: "重建词汇索引",
      callback: async () => {
        const r = await this.repo.rebuildIndex();
        new Notice(`${t().rebuildDone}${r.count} 条）→ ${r.path}`);
      },
    });

    this.addSettingTab(new WordPeekSettingTab(this.app, this));
  }

  onunload() {
    this.web.detach();
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
    this.repo.setFolder(this.settings.collectionFolder);
    this.syncWebCapture();
  }

  /** The setting toggle must actually attach/detach the Web Viewer capture. */
  syncWebCapture(): void {
    if (this.settings.webviewerEnabled && Platform.isDesktopApp) {
      this.web.attachAll();
    } else {
      this.web.detach();
    }
  }

  private onReadingContextMenu(e: MouseEvent): void {
    const target = e.target as Element | null;
    if (!target || typeof target.closest !== "function") return;
    if (!target.closest(".markdown-reading-view")) return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) return;
    const cap = captureFromReadingView(sel);
    if (!cap) return;
    e.preventDefault();
    e.stopPropagation();
    const file = this.app.workspace.getActiveFile();
    if (!file) return;
    const menu = new Menu();
    menu.addItem((item) =>
      item
        .setTitle(t().menuLookup)
        .setIcon("book-open")
        .onClick(() => this.openNoteLookup({ ...cap, title: file.basename, path: file.path }))
    );
    menu.showAtMouseEvent(e);
  }

  /** General command: editor → reading view → web viewer snapshot. */
  private async lookupAnywhere(): Promise<void> {
    const ae = this.app.workspace.activeEditor;
    if (ae?.editor && ae.editor.getSelection()) {
      const file = this.app.workspace.getActiveFile();
      if (file) {
        const ctx = captureFromEditor(ae.editor, file);
        if (ctx) return void this.openNoteLookup(ctx);
      }
    }
    const domSel = window.getSelection();
    if (domSel && !domSel.isCollapsed) {
      const cap = captureFromReadingView(domSel);
      const file = this.app.workspace.getActiveFile();
      if (cap && file) return void this.openNoteLookup({ ...cap, title: file.basename, path: file.path });
    }
    if (Platform.isDesktopApp && this.settings.webviewerEnabled) {
      const handled = await this.web.lookupFromCommand();
      if (handled) return;
    }
    new Notice(t().noSelection);
  }

  private openNoteLookup(ctx: NoteContext): void {
    if (this.guardTokens(ctx.sel)) return;
    const sentence = expandSentence(ctx.blockText, ctx.sel);
    this.openPanel({ selected: ctx.sel, sentence, source: { kind: "note", title: ctx.title, path: ctx.path } });
  }

  private openWebLookup(ctx: WebContext): void {
    if (this.guardTokens(ctx.sel)) return;
    const sentence = expandSentence(ctx.blockText ?? "", ctx.sel);
    let title = ctx.title || "";
    if (!title && ctx.url) {
      try {
        title = new URL(ctx.url).hostname;
      } catch (e) {
        title = ctx.url.slice(0, 60);
      }
    }
    this.openPanel({
      selected: ctx.sel,
      sentence,
      source: { kind: "web", title, url: ctx.url },
    });
  }

  private guardTokens(sel: string): boolean {
    if (wordCount(sel) > MAX_SELECTION_TOKENS) {
      new Notice("WordPeek: > " + MAX_SELECTION_TOKENS + " tokens");
      return true;
    }
    return false;
  }

  private openPanel(req: LookupRequest): void {
    const query = cleanText(req.selected);
    if (!query) return;
    new LookupPanel(this.app, this, { ...req, selected: query }).open();
  }
}
