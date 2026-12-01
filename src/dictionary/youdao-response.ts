import { cleanText, isRecord } from "../util";

export type OnlineOutcome = "ok" | "miss" | "error" | "timeout";

export interface OnlineHit {
  outcome: OnlineOutcome;
  phoneticUs?: string;
  phoneticUk?: string;
  defs: string[];
}

/** A string, or a list of strings joined with spaces (Youdao uses both shapes). Anything else is "". */
function text(v: unknown): string {
  if (typeof v === "string") return v;
  if (Array.isArray(v)) {
    return (v as unknown[])
      .filter((x): x is string => typeof x === "string")
      .join(" ");
  }
  return "";
}

/** The objects inside a list field; missing, malformed or empty fields yield []. */
function records(v: unknown): Record<string, unknown>[] {
  return Array.isArray(v) ? (v as unknown[]).filter(isRecord) : [];
}

function firstRecord(v: unknown): Record<string, unknown> {
  return records(v)[0] ?? {};
}

/**
 * Parse a Youdao jsonapi response. The payload is untrusted: any shape is
 * tolerated, and a response without a single usable definition is a "miss".
 */
export function parseYoudao(json: unknown): OnlineHit {
  const root = isRecord(json) ? json : {};
  const ec = firstRecord(isRecord(root.ec) ? root.ec.word : undefined);
  const simple = firstRecord(isRecord(root.simple) ? root.simple.word : undefined);
  const phoneticUs = cleanText(text(ec.usphone) || text(simple.usphone));
  const phoneticUk = cleanText(text(ec.ukphone) || text(simple.ukphone));

  const defs: string[] = [];
  const add = (v: unknown): void => {
    const s = cleanText(text(v));
    if (s && !defs.includes(s)) defs.push(s);
  };

  // dictionary senses
  for (const group of records(ec.trs)) {
    for (const tr of records(group.tr)) {
      if (isRecord(tr.l)) add(tr.l.i);
    }
  }
  // web phrases
  if (!defs.length) {
    const web = isRecord(root.web_trans) ? root.web_trans["web-translation"] : undefined;
    for (const item of records(web).slice(0, 3)) {
      const first = records(item.trans)[0];
      if (first) add(first.value);
    }
  }
  // machine translation
  if (!defs.length) add(root.fanyi);

  return { outcome: defs.length ? "ok" : "miss", phoneticUs, phoneticUk, defs };
}
