import { Editor, TFile } from "obsidian";
import { normalizeSpaces } from "../util";
import { captureDomSelection, DomCapture } from "./dom";

export interface NoteContext extends DomCapture {
  title: string;
  path: string;
}

/**
 * Live Preview / source mode: selection plus the enclosing line(s). The
 * offsets are exact only while nothing before the selection gets collapsed by
 * whitespace normalization; otherwise they are dropped and the selection is
 * located by search instead.
 */
export function captureFromEditor(editor: Editor, file: TFile): NoteContext | null {
  const sel = normalizeSpaces(String(editor.getSelection() ?? ""));
  if (!sel) return null;
  const from = editor.getCursor("from");
  const to = editor.getCursor("to");
  const rawLines: string[] = [];
  let start = -1;
  let end = -1;
  let offset = 0;
  for (let line = from.line; line <= to.line; line++) {
    const text = editor.getLine(line);
    if (line === from.line) start = offset + from.ch;
    if (line === to.line) end = offset + to.ch;
    rawLines.push(text);
    offset += text.length + 1;
  }
  const raw = rawLines.join("\n");
  const exact = start >= 0 && end > start && !/[\n\t\r]|\s{2}/.test(raw.slice(0, end));
  return {
    sel: sel.slice(0, 300),
    blockText: raw,
    start: exact ? start : -1,
    end: exact ? end : -1,
    title: file.basename,
    path: file.path,
  };
}

/** Reading view of a markdown note (the selection must live inside it). */
export function captureFromReadingView(sel: Selection | null): DomCapture | null {
  if (!sel || sel.rangeCount === 0) return null;
  const node = sel.getRangeAt(0).startContainer;
  const el = node.nodeType === 1 ? (node as Element) : node.parentElement;
  if (!el || !el.closest(".markdown-reading-view")) return null;
  return captureDomSelection(sel, (n) => n.classList.contains("markdown-reading-view"));
}
