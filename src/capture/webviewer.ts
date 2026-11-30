import { Notice } from "obsidian";
import { captureDomSelection } from "./dom";
import { normalizeSourceUrl, normalizeSpaces } from "../util";
import { t } from "../i18n";

export interface WebContext {
  sel: string;
  blockText?: string;
  start?: number;
  end?: number;
  title?: string;
  url: string;
}

/*
 * Web Viewer integration (desktop, experimental).
 *
 * Obsidian builds the right-click menu of a Web Viewer tab itself: its view
 * handles the context-menu event, calls `stopImmediatePropagation()` and turns
 * the array returned by `contextMenuItemsForSelection()` into a native menu.
 * A listener registered later on the page element therefore never runs, so
 * instead of competing for the event we append one item to that array. The
 * same method serves both page mode and Reader mode.
 *
 * Rules (design doc §7):
 * - the page only ever returns data. A fixed read-only script extracts the
 *   selection, its enclosing block and offsets, title and URL; it never runs
 *   callbacks and can neither trigger a lookup nor approve a write;
 * - the context is frozen at right-click time, so what the user finally
 *   clicks is what they right-clicked — never a later page or selection;
 * - `executeJavaScript` is always called with userGesture=false;
 * - nothing persists inside the page: no listeners, no globals to clean up;
 * - `detach()` restores the original method, so disabling the plugin removes
 *   the menu item immediately.
 *
 * This relies on undocumented internals; when they change, the menu item
 * simply stops appearing and the command-palette lookup keeps working.
 */

const METHOD = "contextMenuItemsForSelection";
const PATCH_MARK = "__wordpeekMenuPatch";

/** Fixed read-only extraction script. Returns a JSON string or "null". */
const CONTEXT_SCRIPT = String.raw`(() => {
  const sel = document.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return "null";
  const range = sel.getRangeAt(0);
  const core = range.toString().trim();
  if (!core) return "null";
  let el = range.startContainer;
  if (el.nodeType !== 1) el = el.parentElement;
  let block = null;
  for (let up = el; up; up = up.parentElement) {
    if (up === document.body || up === document.documentElement) break;
    if (/^(P|LI|H[1-6]|BLOCKQUOTE|DD|DT|PRE|FIGCAPTION|TD|TH|CAPTION)$/.test(up.tagName)) { block = up; break; }
    const own = (up.textContent || "").trim();
    if (!up.querySelector("p, div, li, section, article") && own.length >= core.length && own.length <= 2000) { block = up; break; }
  }
  let blockText = core;
  let start = 0;
  if (block) {
    const pre = document.createRange();
    const post = document.createRange();
    try {
      pre.selectNodeContents(block);
      pre.setEnd(range.startContainer, range.startOffset);
      post.selectNodeContents(block);
      post.setStart(range.endContainer, range.endOffset);
      const beforeText = pre.toString();
      const afterText = post.toString();
      blockText = beforeText.slice(-3000) + core + afterText.slice(0, 3000);
      start = Math.min(beforeText.length, 3000);
    } catch (e) {
      blockText = core;
      start = 0;
    }
    pre.detach();
    post.detach();
  }
  return JSON.stringify({
    sel: core.slice(0, 300),
    blockText: blockText.slice(0, 9000),
    start: start,
    end: start + core.length,
    title: (document.title || "").slice(0, 200),
    url: location.href.slice(0, 2000)
  });
})()`;

type MenuItem = Record<string, unknown>;

interface Patched {
  proto: any;
  original: (...args: any[]) => MenuItem[];
  wrapper: (...args: any[]) => MenuItem[];
}

/** Treat everything a page returns as untrusted data: type-check, bound, normalize. */
function parsePageContext(raw: unknown): WebContext | null {
  if (typeof raw !== "string" || raw === "null") return null;
  let data: any;
  try {
    data = JSON.parse(raw);
  } catch (e) {
    return null;
  }
  const sel = normalizeSpaces(String(data?.sel ?? "")).slice(0, 300);
  if (!sel) return null;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.trunc(v) : -1);
  return {
    sel,
    blockText: typeof data?.blockText === "string" ? data.blockText : "",
    start: num(data?.start),
    end: num(data?.end),
    title: normalizeSpaces(String(data?.title ?? "")).slice(0, 200),
    url: normalizeSourceUrl(String(data?.url ?? "")),
  };
}

function viewType(view: any): string | null {
  try {
    return typeof view?.getViewType === "function" ? String(view.getViewType()) : null;
  } catch (e) {
    return null;
  }
}

export class WebViewerCapture {
  private patched: Patched[] = [];
  private frozen = new WeakMap<object, Promise<WebContext | null>>();

  constructor(
    private getLeaves: () => unknown,
    private getMostRecentLeaf: () => unknown,
    private onLookup: (ctx: WebContext) => void
  ) {}

  /** Patch the Web Viewer view class once; afterwards every tab (present and future) carries the item. */
  attachAll(): void {
    let leaves: any[] = [];
    try {
      leaves = (this.getLeaves() as any[]) ?? [];
    } catch (e) {
      return;
    }
    for (const leaf of leaves) this.patchView(leaf?.view);
  }

  private patchView(view: any): void {
    const proto = view ? Object.getPrototypeOf(view) : null;
    if (!proto || typeof proto[METHOD] !== "function") return;
    // only patch the method on the Web Viewer class itself, never a shared base class
    if (!Object.prototype.hasOwnProperty.call(proto, METHOD)) return;
    const original: (...args: any[]) => MenuItem[] = proto[METHOD];
    if ((original as any)[PATCH_MARK]) return;
    const self = this;
    const wrapper = function (this: object, selectionText: unknown, isEditable?: unknown) {
      const items = original.call(this, selectionText, isEditable) ?? [];
      try {
        self.frozen.set(this, self.freeze(this, String(selectionText ?? "")));
        items.push({ label: t().menuLookup, click: () => void self.emitFrozen(this) });
      } catch (e) {
        console.warn("WordPeek: could not add the lookup menu item", e);
      }
      return items;
    };
    (wrapper as any)[PATCH_MARK] = true;
    proto[METHOD] = wrapper;
    this.patched.push({ proto, original, wrapper });
  }

  /** Snapshot the context of `view` right now (called synchronously from the menu handler). */
  private freeze(view: any, fallbackSel: string): Promise<WebContext | null> {
    const fallback: WebContext | null = fallbackSel
      ? {
          sel: normalizeSpaces(fallbackSel).slice(0, 300),
          title: normalizeSpaces(String(view?.title ?? "")).slice(0, 200),
          url: normalizeSourceUrl(String(view?.url ?? "")),
        }
      : null;
    try {
      if (view?.mode === "reader") return Promise.resolve(this.captureReader(view, fallback));
      const webview = view?.webview;
      if (webview && typeof webview.executeJavaScript === "function") {
        return this.readPage(webview).then(
          (ctx) => ctx ?? fallback,
          () => fallback
        );
      }
    } catch (e) {
      console.warn("WordPeek: context capture failed", e);
    }
    return Promise.resolve(fallback);
  }

  private async readPage(webview: any): Promise<WebContext | null> {
    const raw = await webview.executeJavaScript(CONTEXT_SCRIPT, false);
    return parsePageContext(raw);
  }

  /** Reader mode renders the page in Obsidian's own DOM: read it from the host side. */
  private captureReader(view: any, fallback: WebContext | null): WebContext | null {
    const win = view?.contentEl?.win ?? null;
    const sel = win ? win.getSelection() : null;
    const readerEl = view?.readerView ?? view?.contentEl ?? null;
    if (!sel || sel.isCollapsed || !readerEl || typeof readerEl.contains !== "function") return fallback;
    if (!readerEl.contains(sel.anchorNode)) return fallback;
    const cap = captureDomSelection(sel, (node) => node === readerEl);
    if (!cap) return fallback;
    return {
      sel: cap.sel,
      blockText: cap.blockText,
      start: cap.start,
      end: cap.end,
      title: normalizeSpaces(String(view?.title ?? "")).slice(0, 200),
      url: normalizeSourceUrl(String(view?.url ?? "")),
    };
  }

  private async emitFrozen(view: object): Promise<void> {
    const pending = this.frozen.get(view);
    const ctx = pending ? await pending : null;
    if (ctx && ctx.sel) this.onLookup(ctx);
    else new Notice(t().noWebSelection);
  }

  /**
   * Command entry: the frontmost tab must be a Web Viewer; its selection is
   * read live. Returns false when there is no Web Viewer tab at all.
   */
  async lookupFromCommand(): Promise<boolean> {
    const view = this.frontView();
    if (!view) {
      let any = false;
      try {
        any = ((this.getLeaves() as any[]) ?? []).length > 0;
      } catch (e) {
        any = false;
      }
      if (any) new Notice(t().webviewerNotFront);
      return any;
    }
    const ctx = await this.freeze(view, "");
    if (ctx && ctx.sel) this.onLookup(ctx);
    else new Notice(t().noWebSelection);
    return true;
  }

  private frontView(): any | null {
    try {
      const leaf: any = this.getMostRecentLeaf();
      return viewType(leaf?.view) === "webviewer" ? leaf.view : null;
    } catch (e) {
      return null;
    }
  }

  detach(): void {
    for (const p of this.patched) {
      if (p.proto[METHOD] === p.wrapper) p.proto[METHOD] = p.original;
    }
    this.patched = [];
  }
}
