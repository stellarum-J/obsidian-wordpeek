import { LocalDictionary } from "./local";
import { lookupOnline } from "./youdao";

export type DefSource = "local" | "youdao";

export interface DefResult {
  /** ok: definitions found; miss: none; error/timeout: the online adapter failed */
  status: "ok" | "miss" | "error" | "timeout";
  source: DefSource | null;
  phonetic?: string;
  phoneticUs?: string;
  phoneticUk?: string;
  defs: string[];
  /** base form the lookup was resolved through, when it differs from the query */
  lemma?: string;
  /** dictionary source label stored with collected records */
  label: string;
}

export interface DictionaryOptions {
  preferLocalDict: boolean;
  youdaoEnabled: boolean;
}

export const LABEL_LOCAL = "ECDICT 1.0.28";
export const LABEL_ONLINE = "有道词典（网页接口）";
const LABEL_NONE = "（未取得释义）";
const ONLINE_CACHE_LIMIT = 300;

export class DictionaryService {
  private cache = new Map<string, DefResult>();

  constructor(private local: LocalDictionary) {}

  async lookup(word: string, opts: DictionaryOptions): Promise<DefResult> {
    if (opts.preferLocalDict) {
      await this.local.ensure();
      const hit = this.local.lookup(word);
      if (hit) {
        return {
          status: "ok",
          source: "local",
          phonetic: hit.phonetic,
          defs: hit.defs,
          lemma: hit.lemma,
          label: LABEL_LOCAL,
        };
      }
    }
    if (!opts.youdaoEnabled) return { status: "miss", source: null, defs: [], label: LABEL_NONE };

    const key = word.toLowerCase();
    if (this.cache.has(key)) return this.cache.get(key)!;
    const online = await lookupOnline(word);
    if (online.outcome === "ok") {
      const result: DefResult = {
        status: "ok",
        source: "youdao",
        phoneticUs: online.phoneticUs,
        phoneticUk: online.phoneticUk,
        defs: online.defs,
        label: LABEL_ONLINE,
      };
      // only successful lookups are cached: a timeout must be retried later
      if (this.cache.size >= ONLINE_CACHE_LIMIT) this.cache.clear();
      this.cache.set(key, result);
      return result;
    }
    return { status: online.outcome, source: "youdao", defs: [], label: LABEL_ONLINE };
  }
}
