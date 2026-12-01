import { Notice } from "obsidian";
import { captureDomSelection } from "./dom";
import { isRecord, normalizeSourceUrl, normalizeSpaces } from "../util";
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
 * - the item is only added while the setting is on, and `detach()` restores
 *   the original method when the plugin unloads.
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

/** One entry of the array the Web Viewer view turns into its native context menu. */
interface NativeMenuItem {
  label?: string;
  type?: string;
  click?: (...args: unknown[]) => void;
  [key: string]: unknown;
}

type MenuItemsForSelection = (selectionText: string, isEditable?: boolean) => NativeMenuItem[];

/** The slice of a Web Viewer view this integration relies on. Every field is checked before use. */
type WebViewerView = {
  mode?: unknown;
  title?: unknown;
  url?: unknown;
  contentEl?: unknown;
  readerView?: unknown;
  webview?: unknown;
  getViewType?: unknown;
};

interface WebviewElement {
  executeJavaScript(code: string, userGesture?: boolean): Promise<unknown>;
}

interface Patched {
  proto: Record<string, unknown>;
  original: MenuItemsForSelection;
  wrapper: MenuItemsForSelection;
}

function text(v: unknown, max: number): string {
  return typeof v === "string" ? v.slice(0, max) : "";
}

function isWebview(v: unknown): v is WebviewElement {
  return isRecord(v) && typeof v.executeJavaScript === "function";
}

function viewType(view: WebViewerView): string | null {
  try {
    const getViewType: unknown = view.getViewType;
    return typeof getViewType === "function" ? String((getViewType as () => unknown).call(view)) : null;
  } catch {
    return null;
  }
}

function offset(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) ? Math.trunc(v) : -1;
}

/** Treat everything a page returns as untrusted data: type-check, bound, normalize. */
function parsePageContext(raw: unknown): WebContext | null {
  if (typeof raw !== "string" || raw === "null") return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(data)) return null;
  const sel = normalizeSpaces(text(data.sel, 300));
  if (!sel) return null;
  return {
    sel,
    blockText: text(data.blockText, 9000),
    start: offset(data.start),
    end: offset(data.end),
    title: normalizeSpaces(text(data.title, 200)),
    url: normalizeSourceUrl(text(data.url, 2000)),
  };
}

export class WebViewerCapture {
  private patched: Patched[] = [];
  private frozen = new WeakMap<object, Promise<WebContext | null>>();

  constructor(
    private getLeaves: () => unknown,
    private getMostRecentLeaf: () => unknown,
    private isEnabled: () => boolean,
    private onLookup: (ctx: WebContext) => void
  ) {}

  /** Patch the Web Viewer view class once; afterwards every tab (present and future) carries the item. */
  attachAll(): void {
    let leaves: unknown[] = [];
    try {
      const all: unknown = this.getLeaves();
      leaves = Array.isArray(all) ? (all as unknown[]) : [];
    } catch {
      return;
    }
    for (const leaf of leaves) {
      this.patchView(isRecord(leaf) ? leaf.view : null);
    }
  }

  private patchView(view: unknown): void {
    if (typeof view !== "object" || view === null) return;
    const proto: unknown = Object.getPrototypeOf(view);
    if (!isRecord(proto)) return;
    const candidate: unknown = proto[METHOD];
    if (typeof candidate !== "function") return;
    // only patch the method on the Web Viewer class itself, never a shared base class
    if (!Object.prototype.hasOwnProperty.call(proto, METHOD)) return;
    if (Object.prototype.hasOwnProperty.call(candidate, PATCH_MARK)) return;
    const original = candidate as MenuItemsForSelection;

    const lookupItem = (host: unknown, selectionText: string): NativeMenuItem | null =>
      this.isEnabled() ? this.lookupMenuItem(host, selectionText) : null;
    // `function` on purpose: Obsidian calls it as a method of its view
    const wrapper = function (this: unknown, selectionText: string, isEditable?: boolean): NativeMenuItem[] {
      const items = original.call(this, selectionText, isEditable) ?? [];
      try {
        const item = lookupItem(this, String(selectionText ?? ""));
        if (item) items.push(item);
      } catch {
        console.warn("WordPeek: could not add the lookup menu item");
      }
      return items;
    };
    Object.defineProperty(wrapper, PATCH_MARK, { value: true });
    proto[METHOD] = wrapper;
    this.patched.push({ proto, original, wrapper });
  }

  /** The native-menu item for one right-click; its click resolves the context frozen below. */
  private lookupMenuItem(host: unknown, fallbackSel: string): NativeMenuItem | null {
    const view: WebViewerView | null = isRecord(host) ? host : null;
    const pending = view ? this.freeze(view, fallbackSel) : Promise.resolve(null);
    this.frozen.set(host as object, pending);
    return { label: t().menuLookup, click: () => void this.emitFrozen(host as object) };
  }

  /** Snapshot the context of `view` right now (called synchronously from the menu handler). */
  private freeze(view: WebViewerView, fallbackSel: string): Promise<WebContext | null> {
    const fallback: WebContext | null = fallbackSel
      ? {
          sel: normalizeSpaces(fallbackSel).slice(0, 300),
          title: normalizeSpaces(text(view.title, 200)),
          url: normalizeSourceUrl(text(view.url, 2000)),
        }
      : null;
    try {
      if (view.mode === "reader") return Promise.resolve(this.captureReader(view, fallback));
      const webview: unknown = view.webview;
      if (isWebview(webview)) {
        return this.readPage(webview).then(
          (ctx) => ctx ?? fallback,
          () => fallback
        );
      }
    } catch {
      console.warn("WordPeek: context capture failed");
    }
    return Promise.resolve(fallback);
  }

  private async readPage(webview: WebviewElement): Promise<WebContext | null> {
    const raw: unknown = await webview.executeJavaScript(CONTEXT_SCRIPT, false);
    return parsePageContext(raw);
  }

  /** Reader mode renders the page in Obsidian's own DOM: read it from the host side. */
  private captureReader(view: WebViewerView, fallback: WebContext | null): WebContext | null {
    if (!(view.contentEl instanceof HTMLElement)) return fallback;
    const contentEl: HTMLElement = view.contentEl;
    const readerEl: HTMLElement =
      view.readerView instanceof HTMLElement ? view.readerView : contentEl;
    const sel = contentEl.win.getSelection();
    if (!sel || sel.isCollapsed || !readerEl.contains(sel.anchorNode)) return fallback;
    const cap = captureDomSelection(sel, (node) => node === readerEl);
    if (!cap) return fallback;
    return {
      sel: cap.sel,
      blockText: cap.blockText,
      start: cap.start,
      end: cap.end,
      title: normalizeSpaces(text(view.title, 200)),
      url: normalizeSourceUrl(text(view.url, 2000)),
    };
  }

  private async emitFrozen(host: object): Promise<void> {
    const pending = this.frozen.get(host);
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
      if (this.hasWebViewer()) new Notice(t().webviewerNotFront);
      return this.hasWebViewer();
    }
    const ctx = await this.freeze(view, "");
    if (ctx && ctx.sel) this.onLookup(ctx);
    else new Notice(t().noWebSelection);
    return true;
  }

  private hasWebViewer(): boolean {
    try {
      const all: unknown = this.getLeaves();
      return Array.isArray(all) && (all as unknown[]).length > 0;
    } catch {
      return false;
    }
  }

  private frontView(): WebViewerView | null {
    try {
      const leaf: unknown = this.getMostRecentLeaf();
      const candidate: unknown = isRecord(leaf) ? leaf.view : null;
      const view: WebViewerView | null = isRecord(candidate) ? candidate : null;
      return view && viewType(view) === "webviewer" ? view : null;
    } catch {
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
