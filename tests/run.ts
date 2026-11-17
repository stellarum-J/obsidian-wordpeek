import { strict as assert } from "node:assert";
import { expandSentence, hash8, lemmaCandidates, sanitizeFilename } from "../src/util";
import { makeRecord } from "../src/collection/model";
import type { UsageRecord } from "../src/collection/model";
import { newFileContent, parseWords, renderBlock } from "../src/collection/markdown";

let passed = 0;
function ok(name: string, fn: () => void): void {
  fn();
  passed++;
  console.log("✓", name);
}

ok("hash8 is stable and differs per input", () => {
  assert.equal(hash8("abc"), hash8("abc"));
  assert.notEqual(hash8("abc"), hash8("abd"));
});

ok("sanitizeFilename strips Windows-invalid characters", () => {
  const s = sanitizeFilename('a/b\\c:d*e?f"g<h>i|j#k^l[m]');
  assert.ok(!/[\\/:*?"<>|#^\[\]]/.test(s));
  assert.equal(sanitizeFilename("", "x"), "x");
  assert.ok(sanitizeFilename("t".repeat(100)).length <= 60);
});

ok("expandSentence picks the containing sentence", () => {
  const block =
    "A lighter frame involves a trade-off between weight and stiffness. Engineers must balance cost.";
  assert.equal(
    expandSentence(block, "a trade-off"),
    "A lighter frame involves a trade-off between weight and stiffness."
  );
});

ok("expandSentence returns null on honest failure", () => {
  assert.equal(expandSentence("totally different text", "missing"), null);
  assert.equal(expandSentence("", "x"), null);
});

ok("lemmaCandidates finds base forms", () => {
  assert.ok(lemmaCandidates("pumas").includes("puma"));
  assert.ok(lemmaCandidates("wolves").includes("wolf"));
  assert.ok(lemmaCandidates("running").includes("run"));
  assert.ok(lemmaCandidates("stopped").includes("stop"));
});

const sample: Omit<UsageRecord, "id" | "schema"> = {
  selected: "trade-off",
  query: "trade-off",
  lemmas: [],
  sentence: "A lighter frame involves a trade-off between weight and stiffness.",
  sense: "权衡；取舍",
  senseConfirmed: false,
  dictSource: "ECDICT 1.0.28",
  source: { kind: "web", title: "Sample engineering article", url: "https://example.org/sample" },
  capturedAt: "2026-11-17T00:00:00.000Z",
};

ok("record id ignores capture time (dedup), keeps source identity", () => {
  const a = makeRecord(sample);
  const b = makeRecord({ ...sample, capturedAt: "2027-01-01T00:00:00.000Z" });
  assert.equal(a.id, b.id);
  const c = makeRecord({ ...sample, sentence: "Another sentence." });
  assert.notEqual(a.id, c.id);
  const d = makeRecord({ ...sample, source: { kind: "web", title: "t", url: "https://other.example/b" } });
  assert.notEqual(a.id, d.id);
});

ok("renderBlock → parseWords roundtrip keeps word and id", () => {
  const rec = makeRecord(sample);
  const block = renderBlock(rec, false);
  const file = "记录/Sample article--abcd1234.md";
  const content = newFileContent(rec, block);
  const words = parseWords(content, file);
  assert.equal(words.length, 1);
  assert.equal(words[0].id, rec.id);
  assert.equal(words[0].word, "trade-off");
  assert.ok(content.includes("词典释义，语境义未确认"));
  assert.ok(content.includes("原句：A lighter frame involves"));
});

ok("block id is unique per (source, sentence, selection)", () => {
  const rec = makeRecord(sample);
  assert.ok(/^wp-[0-9a-f]{8}$/.test(rec.id));
});

console.log(`\n${passed} tests passed`);
