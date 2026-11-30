import dictText from "../../assets/ecdict-core.json";
import { cleanText, lemmaCandidates } from "../util";

export interface LocalHit {
  phonetic: string;
  defs: string[];
  /** base form the lookup was resolved through, when it differs from the query */
  lemma?: string;
  /** upstream dictionary release this asset was generated from */
  source: string;
}

/**
 * Bundled ECDICT subset, inlined into the bundle as a JSON *string* and
 * parsed lazily on first lookup (never at Obsidian startup).
 */
export class LocalDictionary {
  private dict: Record<string, [string, string]> | null = null;
  private failed = false;
  private loading: Promise<boolean> | null = null;
  readonly source = "ECDICT 1.0.28";

  get available(): boolean {
    return this.dict !== null && !this.failed;
  }

  async ensure(): Promise<boolean> {
    if (this.dict) return true;
    if (this.failed) return false;
    if (!this.loading) {
      this.loading = (async () => {
        try {
          this.dict = JSON.parse(dictText as unknown as string);
          return true;
        } catch (e) {
          console.warn("WordPeek: failed to parse bundled dictionary", e);
          this.failed = true;
          this.dict = null;
          return false;
        }
      })();
    }
    return this.loading;
  }

  /**
   * Exact entries always win ("better" is its own entry). Only words the
   * subset does not list are resolved through rule-guessed base forms.
   */
  lookup(word: string): LocalHit | null {
    if (!this.dict) return null;
    const lc = word.toLowerCase();
    let entry = Object.prototype.hasOwnProperty.call(this.dict, lc) ? this.dict[lc] : null;
    let lemma: string | undefined;
    if (!entry) {
      for (const cand of lemmaCandidates(lc)) {
        if (Object.prototype.hasOwnProperty.call(this.dict, cand)) {
          entry = this.dict[cand];
          lemma = cand;
          break;
        }
      }
    }
    if (!entry) return null;
    const defs = String(entry[1] ?? "")
      .split(/[；;]/)
      .map(cleanText)
      .filter(Boolean);
    if (!defs.length) return null;
    return { phonetic: cleanText(entry[0]), defs, lemma, source: this.source };
  }
}
