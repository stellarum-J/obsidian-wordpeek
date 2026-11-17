import { Editor, TFile } from "obsidian";
import { normalizeSpaces } from "../util";

export interface NoteContext {
  sel: string;
  blockText: string;
  title: string;
  path: string;
}

/** Editor (Live Preview / source mode) capture: selection + enclosing lines. */
export function captureFromEditor(editor: Editor, file: TFile): NoteContext | null {
  const sel = String(editor.getSelection() ?? "").trim();
  if (!sel) return null;
  const from = editor.getCursor("from");
  const to = editor.getCursor("to");
  const lines: string[] = [];
  for (let l = from.line; l <= to.line; l++) lines.push(editor.getLine(l));
  return {
    sel: sel.slice(0, 300),
    blockText: normalizeSpaces(lines.join(" ")).slice(0, 4000),
    title: file.basename,
    path: file.path,
  };
}

/** Reading-view capture: walk the DOM from the selection anchor up to a block. */
export function captureFromReadingView(sel: Selection): { sel: string; blockText: string } | null {
  const text = String(sel).replace(/\s+/g, " ").trim();
  if (!text || sel.rangeCount === 0) return null;
  let node = sel.getRangeAt(0).startContainer;
  let el = node.nodeType === 1 ? (node as Element) : node.parentElement;
  let block: Element | null = null;
  for (let up = el; up && !up.classList.contains("markdown-reading-view"); up = up.parentElement) {
    const tag = up.tagName;
    if (/^(P|LI|H[1-6]|BLOCKQUOTE|DD|DT|PRE|FIGCAPTION|TD|TH)$/.test(tag)) {
      block = up;
      break;
    }
    const ownText = (up.textContent ?? "").trim();
    if (!up.querySelector("p, div, li, section, article") && ownText.length >= text.length && ownText.length <= 2000) {
      block = up;
    }
  }
  const blockText = block
    ? normalizeSpaces(block.textContent ?? text).slice(0, 4000)
    : text;
  return { sel: text.slice(0, 300), blockText };
}
