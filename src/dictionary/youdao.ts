import { requestUrl } from "obsidian";
import { cleanText } from "../util";

export type OnlineOutcome = "ok" | "miss" | "error" | "timeout";

export interface OnlineHit {
  outcome: OnlineOutcome;
  phoneticUs?: string;
  phoneticUk?: string;
  defs: string[];
}

const ENDPOINT = "https://dict.youdao.com/jsonapi";
const TIMEOUT_MS = 8000;

function parseYoudao(json: any): OnlineHit {
  const ecWord = json?.ec?.word?.[0] ?? {};
  const simpleWord = json?.simple?.word?.[0] ?? {};
  const us = cleanText(ecWord.usphone ?? simpleWord.usphone ?? "");
  const uk = cleanText(ecWord.ukphone ?? simpleWord.ukphone ?? "");
  const defs: string[] = [];
  for (const t of ecWord.trs ?? []) {
    for (const tr of t.tr ?? []) {
      let x = tr?.l?.i;
      if (Array.isArray(x)) x = x.join(" ");
      const s = cleanText(x);
      if (s && !defs.includes(s)) defs.push(s);
    }
  }
  if (!defs.length) {
    const web = json?.web_trans?.["web-translation"] ?? [];
    for (const item of web.slice(0, 3)) {
      const v = cleanText(item?.trans?.[0]?.value);
      if (v && !defs.includes(v)) defs.push(v);
    }
  }
  if (!defs.length) {
    const fy = cleanText(json?.fanyi);
    if (fy) defs.push(fy);
  }
  return { outcome: defs.length ? "ok" : "miss", phoneticUs: us, phoneticUk: uk, defs };
}

/**
 * Youdao's public web dictionary endpoint. This is an unofficial API with no
 * stability guarantee — the plugin treats it as an optional adapter and only
 * ever sends the queried word/phrase.
 */
export async function lookupOnline(query: string): Promise<OnlineHit> {
  const url = `${ENDPOINT}?q=${encodeURIComponent(query)}&le=eng&t=2`;
  const req = requestUrl({ url, method: "GET" });
  const timeout = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS)
  );
  try {
    const resp = (await Promise.race([req, timeout])) as Awaited<typeof req>;
    return parseYoudao(resp.json);
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    return { outcome: msg === "timeout" ? "timeout" : "error", defs: [] };
  }
}
