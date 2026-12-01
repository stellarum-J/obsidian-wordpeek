import { requestUrl } from "obsidian";
import { OnlineHit, parseYoudao } from "./youdao-response";

export type { OnlineHit } from "./youdao-response";

const ENDPOINT = "https://dict.youdao.com/jsonapi";
const TIMEOUT_MS = 8000;

/**
 * Youdao's public web dictionary endpoint. This is an unofficial API with no
 * stability guarantee — the plugin treats it as an optional adapter and only
 * ever sends the queried word/phrase.
 */
export async function lookupOnline(query: string): Promise<OnlineHit> {
  const url = `${ENDPOINT}?q=${encodeURIComponent(query)}&le=eng&t=2`;
  let timer = 0;
  const timeout = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS);
  });
  try {
    const resp = await Promise.race([requestUrl({ url, method: "GET" }), timeout]);
    return parseYoudao(resp.json as unknown);
  } catch (e) {
    return { outcome: e instanceof Error && e.message === "timeout" ? "timeout" : "error", defs: [] };
  } finally {
    window.clearTimeout(timer);
  }
}
