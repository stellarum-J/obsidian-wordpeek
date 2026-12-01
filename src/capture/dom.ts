import { normalizeSpaces } from "../util";

export interface DomCapture {
  /** selected text, whitespace-normalized */
  sel: string;
  /** text of the enclosing block with the selection in place */
  blockText: string;
  /** selection span inside blockText */
  start: number;
  end: number;
}

const BLOCK_TAG = /^(P|LI|H[1-6]|BLOCKQUOTE|DD|DT|PRE|FIGCAPTION|TD|TH|CAPTION)$/;
const SIDE_LIMIT = 3000;

function elementOf(node: Node | null): Element | null {
  if (!node) return null;
  return node.nodeType === 1 ? (node as Element) : node.parentElement;
}

/**
 * Walk up from `el` to the enclosing block element. Falls back to the first
 * small wrapper that still contains the selection (inline spans, links…).
 * Returns null when `stop` is reached first or at the document root.
 */
export function findBlockElement(
  el: Element | null,
  selText: string,
  stop?: (node: Element) => boolean
): Element | null {
  for (let up = el; up; up = up.parentElement) {
    // the document of the node itself, so this also works inside popout windows
    const doc = up.ownerDocument;
    if (up === doc.body || up === doc.documentElement) return null;
    if (stop && stop(up)) return null;
    if (BLOCK_TAG.test(up.tagName)) return up;
    const ownText = (up.textContent ?? "").trim();
    if (
      !up.querySelector("p, div, li, section, article") &&
      ownText.length >= selText.length &&
      ownText.length <= 2000
    ) {
      return up;
    }
  }
  return null;
}

/**
 * Snapshot a DOM selection together with the text of its enclosing block and
 * the exact offsets of the selection inside that text. Block text and offsets
 * are built from the same Range primitives, so they always agree.
 */
export function captureDomSelection(
  sel: Selection | null,
  stop?: (node: Element) => boolean
): DomCapture | null {
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
  const text = normalizeSpaces(String(sel));
  if (!text) return null;
  const range = sel.getRangeAt(0);
  const core = range.toString().trim();
  if (!core) return null;

  let blockText = core;
  let start = 0;
  const anchor = findBlockElement(elementOf(range.startContainer), text, stop);
  if (anchor) {
    const doc = anchor.ownerDocument;
    const pre = doc.createRange();
    const post = doc.createRange();
    try {
      pre.selectNodeContents(anchor);
      pre.setEnd(range.startContainer, range.startOffset);
      post.selectNodeContents(anchor);
      post.setStart(range.endContainer, range.endOffset);
      const beforeText = pre.toString();
      const afterText = post.toString();
      blockText = beforeText.slice(-SIDE_LIMIT) + core + afterText.slice(0, SIDE_LIMIT);
      start = Math.min(beforeText.length, SIDE_LIMIT);
    } catch {
      // the selection does not resolve inside this block: keep the selection alone
      blockText = core;
      start = 0;
    }
  }
  return { sel: text.slice(0, 300), blockText, start, end: start + core.length };
}
