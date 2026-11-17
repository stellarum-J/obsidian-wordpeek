import { SCHEMA_VERSION, hash8 } from "../util";

export interface SourceRef {
  kind: "web" | "note";
  /** Page title / note basename */
  title: string;
  /** Absolute page URL (kind === "web") */
  url?: string;
  /** Vault path (kind === "note") */
  path?: string;
}

export interface UsageRecord {
  /** stable id, `wp-` + 8-hex fingerprint of (source, sentence, selection) */
  id: string;
  schema: number;
  /** exactly what the user selected, original casing & token boundaries */
  selected: string;
  /** normalized word that was looked up */
  query: string;
  /** base-form candidates used during lookup */
  lemmas: string[];
  /** frozen original sentence; null when extraction honestly failed */
  sentence: string | null;
  /** the definition saved with this usage */
  sense: string;
  /** true when the user tapped the sense; false = 词典释义，语境义未确认 */
  senseConfirmed: boolean;
  /** e.g. "ECDICT 1.0.28" / "有道词典（网页接口）" / "（未取得释义）" */
  dictSource: string;
  source: SourceRef;
  /** ISO datetime */
  capturedAt: string;
}

export function makeRecord(partial: Omit<UsageRecord, "id" | "schema">): UsageRecord {
  return { id: recordId(partial), schema: SCHEMA_VERSION, ...partial };
}

/**
 * Same source + same sentence + same selection = same usage; the user can
 * never create a duplicate by double-clicking. Same word in a different
 * sentence (or a different phrase in the same sentence) gets a new record.
 */
export function recordId(rec: Pick<UsageRecord, "source" | "sentence" | "selected">): string {
  const sourceKey = rec.source.kind === "web" ? rec.source.url ?? "" : rec.source.path ?? "";
  return "wp-" + hash8([sourceKey, rec.sentence ?? "", rec.selected].join("\u0000"));
}
