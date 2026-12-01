import { Menu, Notice, Platform, Plugin } from "obsidian";
import { DEFAULT_SETTINGS, WordPeekSettings, resolveSettings } from "./settings";
import { LocalDictionary } from "./dictionary/local";
import { DictionaryService } from "./dictionary/service";
import { CollectionRepository } from "./collection/repository";
import { WebViewerCapture, WebContext } from "./capture/webviewer";
import { captureFromEditor, captureFromReadingView, NoteContext } from "./capture/markdown";
import { LookupPanel, LookupRequest } from "./ui/lookup";
import { WordPeekSettingTab } from "./ui/settings";
import { cleanText, extractSentence, normalizeSourceUrl, normalizeSpaces, wordCount, MAX_SELECTION_TOKENS } from "./util";
import { t } from "./i18n";

export default class WordPeekPlugin extends Plugin {
  settings: WordPeekSettings = DEFAULT_SETTINGS;
  local = new LocalDictionary();
  dict!: DictionaryService;
  repo!: CollectionRepository;
  web!: WebViewerCapture;

  async onload() {
    // data.json is untrusted: wrong types fall back to the defaults
    const loaded: unknown = await this.loadData();
    this.settings = resolveSettings(loaded);

    this.dict = new DictionaryService(this.local);
    this.repo = new CollectionRepository(this.app, () => this.settings.collectionFolder);
    this.web = new WebViewerCapture(
      () => this.app.workspace.getLeavesOfType("webviewer"),
      () => this.app.workspace.getMostRecentLeaf(),
      () => this.settings.webviewerEnabled,
      (ctx: WebContext) => this.openWebLookup(ctx)
    );
    // the menu item lives on the Web Viewer class, so one pass per layout
    // change covers every tab, including tabs opened later; the item itself
    // is only added while the setting is on
    const attachWeb = (): void => {
      if (Platform.isDesktopApp) this.web.attachAll();
    };
    attachWeb();
    this.registerEvent(
      this.app.workspace.on("layout-change", () => {
        attachWeb();
        window.setTimeout(attachWeb, 500);
      })
    );

    // editor right-click (Live Preview editing state / source mode): appended to the normal menu
    this.registerEvent(
      this.app.workspace.on("editor-menu", (menu, editor) => {
        const file = this.app.workspace.getActiveFile();
        if (!file || !editor.getSelection()) return;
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

    // reading view right-click — opt-in, because it replaces the default menu.
    // One listener per window, so popout windows get it as well.
    const onContextMenu = (e: MouseEvent): void => this.onReadingContextMenu(e);
    this.registerDomEvent(this.app.workspace.containerEl.ownerDocument, "contextmenu", onContextMenu, {
      capture: true,
    });
    this.registerEvent(
      this.app.workspace.on("window-open", (_leaf, win) => {
        this.registerDomEvent(win.document, "contextmenu", onContextMenu, { capture: true });
      })
    );

    this.addCommand({
      id: "lookup-selection",
      name: t().lookupCommand,
      callback: () => void this.lookupAnywhere(),
    });
    this.addCommand({
      id: "lookup-webviewer",
      name: t().webLookupCommand,
      callback: () => void this.lookupWebFromCommand(),
    });
    this.addCommand({
      id: "rebuild-index",
      name: t().rebuildCommand,
      callback: async () => {
        const r = await this.repo.rebuildIndex();
        new Notice(`${t().rebuildDone}${r.count}${t().rebuildCountSuffix} → ${r.path}`);
      },
    });

    this.addSettingTab(new WordPeekSettingTab(this.app, this));
  }

  onunload() {
    this.web.detach();
  }

  /** Settings are plain data: persisting them is all that is needed. */
  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  private onReadingContextMenu(e: MouseEvent): void {
    if (!this.settings.readingContextMenu) return;
    const target = e.target as Element | null;
    if (!target || typeof target.closest !== "function") return;
    if (!target.closest(".markdown-reading-view")) return;
    const file = this.app.workspace.getActiveFile();
    if (!file) return;
    // the selection lives in the window the click happened in (main window or popout)
    const cap = captureFromReadingView(target.ownerDocument.getSelection());
    if (!cap) return;
    e.preventDefault();
    e.stopPropagation();
    const menu = new Menu();
    menu.addItem((item) =>
      item
        .setTitle(t().menuLookup)
        .setIcon("book-open")
        .onClick(() => this.openNoteLookup({ ...cap, title: file.basename, path: file.path }))
    );
    menu.showAtMouseEvent(e);
  }

  /** General command: editor → reading view → frontmost Web Viewer tab. */
  private async lookupAnywhere(): Promise<void> {
    const file = this.app.workspace.getActiveFile();
    const ae = this.app.workspace.activeEditor;
    if (file && ae?.file === file && ae.editor && ae.editor.getSelection()) {
      const ctx = captureFromEditor(ae.editor, file);
      if (ctx) return void this.openNoteLookup(ctx);
    }
    const domSel = activeDocument.getSelection();
    if (file && domSel && !domSel.isCollapsed) {
      const cap = captureFromReadingView(domSel);
      if (cap) return void this.openNoteLookup({ ...cap, title: file.basename, path: file.path });
    }
    if (Platform.isDesktopApp && this.settings.webviewerEnabled && (await this.web.lookupFromCommand())) return;
    new Notice(t().noSelection);
  }

  private async lookupWebFromCommand(): Promise<void> {
    if (!Platform.isDesktopApp || !this.settings.webviewerEnabled) {
      new Notice(t().webviewerOff);
      return;
    }
    await this.web.lookupFromCommand();
  }

  private openNoteLookup(ctx: NoteContext): void {
    if (this.guardTokens(ctx.sel)) return;
    const sentence = extractSentence(ctx.blockText, ctx.sel, offsetsOf(ctx));
    this.openPanel({
      selected: ctx.sel,
      sentence,
      source: { kind: "note", title: ctx.title, path: ctx.path },
    });
  }

  private openWebLookup(ctx: WebContext): void {
    if (this.guardTokens(ctx.sel)) return;
    const sentence = ctx.blockText ? extractSentence(ctx.blockText, ctx.sel, offsetsOf(ctx)) : null;
    const url = normalizeSourceUrl(ctx.url ?? "");
    let title = normalizeSpaces(ctx.title ?? "");
    if (!title && url) {
      try {
        title = new URL(url).hostname;
      } catch {
        title = "";
      }
    }
    this.openPanel({
      selected: ctx.sel,
      sentence,
      source: { kind: "web", title: title || "untitled", url },
    });
  }

  private guardTokens(sel: string): boolean {
    if (wordCount(sel) > MAX_SELECTION_TOKENS) {
      new Notice(t().tooLong);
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

/** Exact selection offsets, when the capture could provide them. */
function offsetsOf(ctx: { start?: number; end?: number }): { start: number; end: number } | undefined {
  const { start, end } = ctx;
  return typeof start === "number" && typeof end === "number" && start >= 0 && end > start
    ? { start, end }
    : undefined;
}
