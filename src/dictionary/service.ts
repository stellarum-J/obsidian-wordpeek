import { LocalDictionary } from "./local";
import { lookupOnline } from "./youdao";

export type DefSource = "local" | "youdao";

export interface DefResult {
  status: "ok" | "miss" | "error" | "timeout";
  source: DefSource | null;
  phonetic?: string;
  phoneticUs?: string;
  phoneticUk?: string;
  defs: string[];
  /** dict source label stored with collected records */
  label: string;
}

export interface DictionaryOptions {
  preferLocalDict: boolean;
  youdaoEnabled: boolean;
}

export const LABEL_LOCAL = "ECDICT 1.0.28";
export const LABEL_ONLINE = "有道词典（网页接口）";
const EMPTY: DefResult = { status: "miss", source: null, defs: [], label: "（未取得释义）" };

export class DictionaryService {
  private cache = new Map<string, DefResult>();

  constructor(private local: LocalDictionary) {}

  async lookup(word: string, opts: DictionaryOptions): Promise<DefResult> {
    const key = word.toLowerCase();
    if (opts.preferLocalDict) {
      await this.local.ensure();
      const hit = this.local.lookup(word);
      if (hit) {
        return {
          status: "ok",
          source: "local",
          phonetic: hit.phonetic,
          defs: hit.defs,
          label: LABEL_LOCAL,
        };
      }
    }
    if (this.cache.has(key)) return this.cache.get(key)!;
    if (!opts.youdaoEnabled) return EMPTY;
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
      if (this.cache.size > 300) this.cache.clear();
      this.cache.set(key, result);
      return result;
    }
    return { status: online.outcome, source: "youdao", defs: [], label: LABEL_ONLINE };
  }
}
