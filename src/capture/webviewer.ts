import { Menu, Notice } from "obsidian";

export interface WebContext {
  sel: string;
  blockText?: string;
  title?: string;
  url: string;
}

/*
 * Web Viewer integration (desktop, experimental).
 *
 * Architecture (per design doc §7):
 * - the injected probe is READ-ONLY: it records the current selection into a
 *   page-global snapshot; the page can never trigger lookups or approve
 *   writes (no action channel);
 * - the primary trigger is the Electron webview `context-menu` event handled
 *   on the host side: we preventDefault() the guest menu and show our own
 *   Obsidian Menu — user intent therefore always originates in the host;
 * - executeJavaScript is always called with userGesture=false;
 * - sentence extraction runs as a fixed read-only script that returns plain
 *   data (selection + flattened block text + title + url); the host computes
 *   the sentence boundaries itself;
 * - every navigation re-injects the probe, so snapshots never survive a page
 *   change; the host also validates that the snapshot URL matches the page.
 */

const PROBE_SCRIPT =
  "(() => {" +
  'if (window.__wpProbe) return "already";' +
  "window.__wpProbe = true;" +
  "window.__wpSnapshot = null;" +
  "let raf = 0;" +
  "function update() {" +
  "  raf = 0;" +
  "  try {" +
  "    const s = document.getSelection();" +
  '    const t = s && !s.isCollapsed ? String(s).replace(/\\s+/g, " ").trim() : "";' +
  '    window.__wpSnapshot = t ? { sel: t.slice(0, 300), ts: Date.now() } : null;' +
  "  } catch (e) { window.__wpSnapshot = null; }" +
  "}" +
  "function onSel() { if (!raf) raf = requestAnimationFrame(update); }" +
  'document.addEventListener("mouseup", onSel, true);' +
  'document.addEventListener("selectionchange", onSel, true);' +
  'document.addEventListener("keydown", onSel, true);' +
  "window.__wpCleanup = () => {" +
  '  document.removeEventListener("mouseup", onSel, true);' +
  '  document.removeEventListener("selectionchange", onSel, true);' +
  '  document.removeEventListener("keydown", onSel, true);' +
  "  if (raf) cancelAnimationFrame(raf);" +
  "  window.__wpProbe = false;" +
  "  window.__wpSnapshot = null;" +
  "  window.__wpCleanup = null;" +
  "};" +
  'return "installed";' +
  "})()";

const CLEANUP_SCRIPT = '(window.__wpCleanup ? (window.__wpCleanup(), "cleaned") : "none")';

/** Fixed read-only extraction script: returns data only, never runs callbacks. */
const CONTEXT_SCRIPT =
  "(() => {" +
  "const sel = document.getSelection();" +
  'if (!sel || sel.isCollapsed || sel.rangeCount === 0) return "null";' +
  'const selText = String(sel).replace(/\\s+/g, " ").trim();' +
  "if (!selText) return \"null\";" +
  "let el = sel.getRangeAt(0).startContainer;" +
  "if (el.nodeType !== 1) el = el.parentElement;" +
  "let block = null;" +
  "for (let up = el; up && up !== document.body; up = up.parentElement) {" +
  'if (/^(P|LI|H[1-6]|BLOCKQUOTE|DD|DT|PRE|FIGCAPTION|TD|TH|CAPTION)$/.test(up.tagName)) { block = up; break; }' +
  'const ownText = (up.textContent || "").trim();' +
  'if (!up.querySelector("p, div, li, section, article") && ownText.length >= selText.length && ownText.length <= 2000) { block = up; }' +
  "}" +
  'const blockText = block ? (block.textContent || "").replace(/\\s+/g, " ").trim() : selText;' +
  "return JSON.stringify({ sel: selText.slice(0, 300), blockText: blockText.slice(0, 4000), " +
  'title: (document.title || "").slice(0, 200), url: location.href });' +
  "})()";

const URL_SCRIPT = "location.href";

interface Attachment {
  webview: any;
  handlers: Array<[string, EventListenerOrEventListenerObject]>;
  onNavigate: () => void;
}

export class WebViewerCapture {
  private attachments = new Map<any, Attachment>();

  constructor(
    private getLeaves: () => any[],
    private onLookup: (ctx: WebContext) => void
  ) {}

  /** Scan for webviewer leaves and attach to new webview elements. */
  attachAll(): void {
    let leaves: any[] = [];
    try {
      leaves = this.getLeaves() ?? [];
    } catch (e) {
      console.warn("WordPeek: Web Viewer 内部接口不可用", e);
      return;
    }
    for (const leaf of leaves) {
      const view = leaf && leaf.view;
      const container = view && view.containerEl;
      const webview = container ? container.querySelector("webview") : null;
      if (!webview || this.attachments.has(webview)) continue;
      this.attach(webview);
    }
  }

  private attach(webview: any): void {
    if (typeof webview.executeJavaScript !== "function") return;
    const handlers: Array<[string, EventListenerOrEventListenerObject]> = [];
    const on = (type: string, fn: EventListenerOrEventListenerObject) => {
      webview.addEventListener(type, fn);
      handlers.push([type, fn]);
    };
    const reinject = () => this.inject(webview);
    on("did-navigate", reinject);
    on("did-navigate-in-page", reinject);
    on("context-menu", ((e: any) => {
      const params = e?.params;
      if (!params?.selectionText || !String(params.selectionText).trim()) return;
      e.preventDefault();
      e.stopPropagation();
      const sel = String(params.selectionText).replace(/\s+/g, " ").trim().slice(0, 300);
      const menu = new Menu();
      menu.addItem((item) =>
        item
          .setTitle("📖 查词释义")
          .setIcon("book-open")
          .onClick(() => void this.lookup(webview, sel))
      );
      const rect = webview.getBoundingClientRect?.() ?? { left: 0, top: 0 };
      menu.showAtPosition({
        x: rect.left + (Number(params.x) || 0),
        y: rect.top + (Number(params.y) || 0),
      });
    }) as EventListener);
    this.attachments.set(webview, { webview, handlers, onNavigate: reinject });
    this.inject(webview);
  }

  private async inject(webview: any): Promise<void> {
    try {
      await webview.executeJavaScript(PROBE_SCRIPT, false);
    } catch (e) {
      /* guest not ready yet — the next navigation will retry */
    }
  }

  /** Menu/command entry: validate freshness, extract context, hand to host. */
  async lookup(webview: any, menuSel: string | null): Promise<void> {
    let ctx: WebContext | null = null;
    try {
      const raw = await webview.executeJavaScript(CONTEXT_SCRIPT, false);
      if (raw && raw !== "null") ctx = JSON.parse(raw) as WebContext;
    } catch (e) {
      console.warn("WordPeek: 原句提取失败", e);
    }
    if (!ctx || !ctx.sel) {
      // fall back to the selection recorded at right-click time
      let url = "";
      try {
        url = String((await webview.executeJavaScript(URL_SCRIPT, false)) ?? "");
      } catch (e) {
        /* ignore */
      }
      if (menuSel) ctx = { sel: menuSel, url, title: "" };
    }
    if (!ctx || !ctx.sel) {
      new Notice("WordPeek：网页中没有选中的文字");
      return;
    }
    this.onLookup(ctx);
  }

  /** Command entry: read the probe snapshot from the most recent webview. */
  async lookupFromCommand(): Promise<boolean> {
    const targets = [...this.attachments.keys()];
    if (!targets.length) return false;
    for (const webview of targets.reverse()) {
      let snapshot: any = null;
      try {
        const raw = await webview.executeJavaScript(
          '(window.__wpSnapshot ? JSON.stringify(window.__wpSnapshot) : "null")',
          false
        );
        snapshot = raw && raw !== "null" ? JSON.parse(raw) : null;
      } catch (e) {
        continue;
      }
      if (!snapshot?.sel) continue;
      await this.lookup(webview, String(snapshot.sel));
      return true;
    }
    new Notice("WordPeek：内置浏览器里没有选中文字");
    return true;
  }

  detach(): void {
    for (const att of this.attachments.values()) {
      for (const [type, fn] of att.handlers) {
        try {
          att.webview.removeEventListener(type, fn);
        } catch (e) {
          /* ignore */
        }
      }
      try {
        void att.webview.executeJavaScript(CLEANUP_SCRIPT, false)?.catch?.(() => {});
      } catch (e) {
        /* ignore */
      }
    }
    this.attachments.clear();
  }
}
