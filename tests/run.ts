import { strict as assert } from "node:assert";
import {
  extractSentence,
  hasConflictMarkers,
  hash8,
  lemmaCandidates,
  normalizeSourceUrl,
  sanitizeFilename,
} from "../src/util";
import { DEFAULT_SETTINGS, resolveSettings } from "../src/settings";
import { parseYoudao } from "../src/dictionary/youdao-response";
import {
  appendRecord,
  newFileContent,
  parseWords,
  recordListIsEmpty,
  removeBlock,
  renderIndex,
  renderRecord,
  resolveSourceFile,
} from "../src/collection/markdown";
import { makeRecord } from "../src/collection/model";
import type { UsageRecord } from "../src/collection/model";

let passed = 0;
function ok(name: string, fn: () => void): void {
  fn();
  passed++;
  process.stdout.write(`✓ ${name}\n`);
}

/* ------------------------------ helpers ------------------------------ */

ok("hash8 is stable and differs per input", () => {
  assert.equal(hash8("abc"), hash8("abc"));
  assert.notEqual(hash8("abc"), hash8("abd"));
  assert.match(hash8("anything"), /^[0-9a-f]{8}$/);
});

ok("sanitizeFilename strips Windows-invalid characters", () => {
  const s = sanitizeFilename('a/b\\c:d*e?f"g<h>i|j#k^l[m]');
  assert.ok(!/[\\/:*?"<>|#^[\]]/.test(s));
  assert.equal(sanitizeFilename("", "x"), "x");
  assert.ok(sanitizeFilename("t".repeat(100)).length <= 60);
  assert.equal(sanitizeFilename("name... "), "name");
});

ok("lemmaCandidates finds base forms", () => {
  assert.ok(lemmaCandidates("pumas").includes("puma"));
  assert.ok(lemmaCandidates("wolves").includes("wolf"));
  assert.ok(lemmaCandidates("running").includes("run"));
  assert.ok(lemmaCandidates("stopped").includes("stop"));
});

/* ------------------------ sentence extraction ------------------------ */

ok("extractSentence picks the containing sentence (located by search)", () => {
  const block =
    "A lighter frame involves a trade-off between weight and stiffness. Engineers must balance cost.";
  assert.equal(extractSentence(block, "a trade-off"), "A lighter frame involves a trade-off between weight and stiffness.");
});

ok("extractSentence returns null on honest failure", () => {
  assert.equal(extractSentence("totally different text", "missing"), null);
  assert.equal(extractSentence("", "x"), null);
});

ok("extractSentence refuses ambiguous selections when there are no offsets", () => {
  assert.equal(extractSentence("one trade-off here, another trade-off there", "trade-off"), null);
});

ok("extractSentence disambiguates with the full selection", () => {
  const block = "First a trade-off appears. Later the trade-off between weight and stiffness matters.";
  assert.equal(
    extractSentence(block, "the trade-off between weight"),
    "Later the trade-off between weight and stiffness matters."
  );
});

ok("exact offsets resolve a word that occurs twice", () => {
  const block = "The trade-off was clear. Later, the trade-off was questioned.";
  const start = block.indexOf("trade-off", block.indexOf("trade-off") + 1);
  const offsets = { start, end: start + "trade-off".length };
  assert.equal(extractSentence(block, "trade-off", offsets), "Later, the trade-off was questioned.");
  const first = block.indexOf("trade-off");
  assert.equal(
    extractSentence(block, "trade-off", { start: first, end: first + "trade-off".length }),
    "The trade-off was clear."
  );
});

ok("offsets that disagree with the text fall back to search", () => {
  assert.equal(extractSentence("alpha beta gamma", "gamma", { start: 0, end: 5 }), "alpha beta gamma");
  assert.equal(extractSentence("alpha beta gamma", "gamma", { start: -1, end: 99 }), "alpha beta gamma");
});

ok("decimals and abbreviations do not end a sentence", () => {
  assert.equal(extractSentence("The motor weighs 3.5 kg. It costs $10.", "weighs"), "The motor weighs 3.5 kg.");
  const block =
    "Light frames, e.g. carbon, save mass. Stiffness drops by approx. 2%. Dr. Smith measured it. Then the team retested the frame in Fig. 4. Results were stable.";
  assert.equal(extractSentence(block, "Stiffness"), "Stiffness drops by approx. 2%.");
  assert.equal(extractSentence(block, "retested"), "Then the team retested the frame in Fig. 4.");
  assert.equal(extractSentence("He said, \"Stop.\" Then she left the room.", "she"), "Then she left the room.");
});

ok("sentence boundaries work without spaces (CJK)", () => {
  const block = "这是第一句。这是第二句，包含 trade-off 一词。第三句。";
  assert.equal(extractSentence(block, "trade-off"), "这是第二句，包含 trade-off 一词。");
});

ok("raw newlines around a selection are normalized, offsets still exact", () => {
  const block = "First line\nhere. Second" + " ".repeat(3) + "line with\n\nword inside. Third.";
  const start = block.indexOf("word");
  assert.equal(extractSentence(block, "word", { start, end: start + 4 }), "Second line with word inside.");
});

ok("a sentence with no boundary nearby is trimmed and marked", () => {
  const block = "x".repeat(600) + " word here " + "y".repeat(600);
  const out = extractSentence(block, "word")!;
  assert.ok(out.startsWith("…") && out.endsWith("…"));
  assert.ok(out.includes("word here"));
  assert.ok(out.length < 1100);
});

/* ------------------------------ records ------------------------------ */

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
  assert.notEqual(a.id, makeRecord({ ...sample, sentence: "Another sentence." }).id);
  assert.notEqual(
    a.id,
    makeRecord({ ...sample, source: { kind: "web", title: "t", url: "https://other.example/b" } }).id
  );
  assert.match(a.id, /^wp-[0-9a-f]{8}$/);
});

ok("record format: blank line before and after the block id", () => {
  const rec = makeRecord(sample);
  const r = renderRecord(rec, false);
  assert.match(r, /\n\n {2}\^wp-[0-9a-f]{8}\n$/);
  assert.ok(r.startsWith("- **trade-off** — 权衡；取舍\n"));
  assert.ok(r.includes("\t- 原句：A lighter frame involves a trade-off between weight and stiffness."));
  assert.ok(r.includes("词典释义，语境义未确认（ECDICT 1.0.28）"));
  assert.ok(renderRecord(makeRecord({ ...sample, senseConfirmed: true }), false).includes("释义：用户确认（"));
  assert.ok(renderRecord(rec, true).includes("权衡；取舍（" ));
});

ok("record file: two records stay separated and both are indexed", () => {
  const a = makeRecord(sample);
  const b = makeRecord({ ...sample, selected: "stiffness", query: "stiffness" });
  const ra = renderRecord(a, false);
  const rb = renderRecord(b, false);
  const content = newFileContent(a, ra) + "\n" + rb;
  assert.match(content, /\^wp-[0-9a-f]{8}\n\n- \*\*stiffness\*\*/);
  const words = parseWords(content, "记录/f.md");
  assert.deepEqual(
    words.map((w) => [w.word, w.id]),
    [
      ["trade-off", a.id],
      ["stiffness", b.id],
    ]
  );
  assert.equal(recordListIsEmpty(content), false);
});

ok("appendRecord: same spot twice writes once, conflict markers block the write", () => {
  const rec = makeRecord(sample);
  const r = renderRecord(rec, false);
  const file = newFileContent(rec, r);
  const again = appendRecord(file, renderRecord(makeRecord(sample), false), rec.id);
  assert.equal(again.outcome, "duplicate");
  assert.equal(again.content, file);
  const other = makeRecord({ ...sample, selected: "stiffness", query: "stiffness" });
  const added = appendRecord(file, renderRecord(other, false), other.id);
  assert.equal(added.outcome, "saved");
  assert.equal(added.content, file + "\n" + renderRecord(other, false));
  const conflicted = appendRecord("<<<<<<< HEAD\n" + file + "=======\n>>>>>>> other\n", r, other.id);
  assert.equal(conflicted.outcome, "conflict");
});

ok("record format: source link is tracking-free and parenthesis-safe", () => {
  const rec = makeRecord({
    ...sample,
    source: { kind: "web", title: "Puma (genus)", url: "https://en.wikipedia.org/wiki/Puma_(genus)?utm_medium=rss&id=3" },
  });
  const r = renderRecord(rec, false);
  assert.ok(r.includes("\t- 来源：[Puma (genus)](https://en.wikipedia.org/wiki/Puma_%28genus%29?id=3)"));
  const bad = makeRecord({ ...sample, source: { kind: "web", title: "T", url: "javascript:alert(1)" } });
  const rb = renderRecord(bad, false);
  assert.ok(rb.includes("\t- 来源：T"));
  assert.ok(!rb.includes("javascript:"));
  const note = makeRecord({ ...sample, source: { kind: "note", title: "My|note", path: "Notes/a.md" } });
  assert.ok(renderRecord(note, false).includes("\t- 来源：[[Notes/a.md|My/note]]"));
});

ok("record format: page-provided text cannot smuggle in markdown or block ids", () => {
  const rec = makeRecord({
    ...sample,
    selected: "*bold* [[Secret]] <img src=x> `code`",
    sentence: "Line one\nline two <script>x</script> [[Link]] *em* ^wp-deadbeef",
    source: { kind: "web", title: "A]B (c)", url: "https://example.org/a b" },
  });
  const r = renderRecord(rec, false);
  const sentenceLine = r.split("\n")[1];
  assert.ok(sentenceLine.startsWith("\t- 原句：Line one line two "));
  assert.ok(!sentenceLine.includes("\n"));
  assert.ok(!sentenceLine.includes("<script>"));
  assert.ok(!sentenceLine.includes("[[Link]]"));
  assert.ok(!r.includes("^wp-deadbeef"));
  assert.ok(r.includes("**\\*bold\\* \\[\\[Secret\\]\\] &lt;img src=x&gt; 'code'**"));
  assert.ok(r.includes("\t- 来源：[A\\]B (c)](https://example.org/a%20b)"));
  assert.equal(parseWords(r, "f.md").length, 1);
});

ok("removeBlock keeps neighbours separated and refuses edited records", () => {
  const a = makeRecord(sample);
  const b = makeRecord({ ...sample, selected: "stiffness", query: "stiffness" });
  const c = makeRecord({ ...sample, selected: "weight", query: "weight" });
  const ra = renderRecord(a, false);
  const rb = renderRecord(b, false);
  const rc = renderRecord(c, false);
  const file = newFileContent(a, ra) + "\n" + rb + "\n" + rc;

  const mid = removeBlock(file, rb);
  assert.ok(mid.removed);
  assert.ok(mid.content.endsWith(ra + "\n" + rc));
  assert.ok(!mid.content.includes("stiffness**"));

  const first = removeBlock(file, ra);
  assert.ok(first.removed);
  assert.ok(first.content.includes("## 采集\n\n" + rb));

  const last = removeBlock(file, rc);
  assert.ok(last.removed);
  assert.ok(last.content.endsWith(rb));

  const edited = file.replace("- **stiffness** — 权衡；取舍", "- **stiffness** — 权衡；取舍（已核对）");
  const refused = removeBlock(edited, rb);
  assert.equal(refused.removed, false);
  assert.equal(refused.content, edited);
});

ok("undoing the only record leaves an empty, still-valid skeleton", () => {
  const a = makeRecord(sample);
  const ra = renderRecord(a, false);
  const out = removeBlock(newFileContent(a, ra), ra);
  assert.ok(out.removed);
  assert.ok(recordListIsEmpty(out.content));
  assert.ok(out.content.includes("## 采集"));
  assert.ok(out.content.endsWith("\n") && !out.content.endsWith("\n\n"));
});

ok("source file identity survives title changes (URL/path hash wins)", () => {
  const files = ["WordPeek/记录/Old title--abcd1234.md"];
  assert.equal(
    resolveSourceFile(files, "WordPeek/记录", "abcd1234", "New title"),
    "WordPeek/记录/Old title--abcd1234.md"
  );
  assert.equal(resolveSourceFile([], "WordPeek/记录", "abcd1234", "New title"), "WordPeek/记录/New title--abcd1234.md");
});

/* -------------------------------- urls -------------------------------- */

ok("normalizeSourceUrl keeps usable URLs and drops tracking parameters", () => {
  assert.equal(
    normalizeSourceUrl("https://example.org/a?utm_source=x&id=7&fbclid=abc#sec"),
    "https://example.org/a?id=7#sec"
  );
  assert.equal(normalizeSourceUrl("HTTPS://Example.COM/A B"), "https://example.com/A%20B");
  assert.equal(normalizeSourceUrl("javascript:alert(1)"), "");
  assert.equal(normalizeSourceUrl("file:///C:/x"), "");
  assert.equal(normalizeSourceUrl("not a url"), "");
});

ok("hasConflictMarkers detects git markers", () => {
  assert.ok(hasConflictMarkers("a\n<<<<<<< HEAD\nb\n"));
  assert.ok(hasConflictMarkers("a\n=======\nb\n>>>>>>> x\n"));
  assert.equal(hasConflictMarkers("a = b\n==== heading below\n"), false);
  assert.equal(hasConflictMarkers("plain text\n======\n"), false);
});

/* ------------------------------- index -------------------------------- */

ok("index groups by exact word and links each record block", () => {
  const a = makeRecord(sample);
  const b = makeRecord({ ...sample, sentence: "Another trade-off appears here." });
  const c = makeRecord({ ...sample, selected: "us", query: "us" });
  const d = makeRecord({ ...sample, selected: "US", query: "us" });
  const idx = renderIndex(
    [
      { word: "US", id: d.id, file: "WordPeek/记录/T--1.md" },
      { word: "trade-off", id: a.id, file: "WordPeek/记录/T--1.md" },
      { word: "trade-off", id: b.id, file: "WordPeek/记录/U--2.md" },
      { word: "us", id: c.id, file: "WordPeek/记录/T--1.md" },
    ],
    "2026-11-30 10:00"
  );
  assert.ok(idx.includes(`- **trade-off** — [[WordPeek/记录/T--1.md#^${a.id}|T--1]]、[[WordPeek/记录/U--2.md#^${b.id}|U--2]]`));
  assert.ok(idx.includes(`- **US** — [[WordPeek/记录/T--1.md#^${d.id}|T--1]]`));
  assert.ok(idx.includes(`- **us** — [[WordPeek/记录/T--1.md#^${c.id}|T--1]]`));
  assert.ok(idx.indexOf("- **trade-off**") < idx.indexOf("- **US**"));
  assert.ok(renderIndex([], "x").includes("还没有收录任何词"));
});

/* ------------------------------ settings ------------------------------ */

ok("resolveSettings takes over well-typed values only", () => {
  const s = resolveSettings({
    collectionFolder: "英语学习/网页词汇采集",
    preferLocalDict: false,
    youdaoEnabled: "yes", // wrong type → default
    webviewerEnabled: true,
    includeDate: 1, // wrong type → default
    unknownKey: { nested: true },
  });
  assert.equal(s.collectionFolder, "英语学习/网页词汇采集");
  assert.equal(s.preferLocalDict, false);
  assert.equal(s.youdaoEnabled, DEFAULT_SETTINGS.youdaoEnabled);
  assert.equal(s.webviewerEnabled, true);
  assert.equal(s.readingContextMenu, DEFAULT_SETTINGS.readingContextMenu);
  assert.equal(s.includeDate, DEFAULT_SETTINGS.includeDate);
  assert.ok(!("unknownKey" in s));
});

ok("resolveSettings survives missing or broken data.json", () => {
  assert.deepEqual(resolveSettings(null), DEFAULT_SETTINGS);
  assert.deepEqual(resolveSettings(undefined), DEFAULT_SETTINGS);
  assert.deepEqual(resolveSettings("garbage"), DEFAULT_SETTINGS);
  assert.deepEqual(resolveSettings([1, 2]), DEFAULT_SETTINGS);
  assert.equal(resolveSettings({ collectionFolder: "   " }).collectionFolder, DEFAULT_SETTINGS.collectionFolder);
});

/* --------------------------- online response --------------------------- */

ok("parseYoudao reads dictionary senses, phonetics and fallbacks", () => {
  const hit = parseYoudao({
    ec: { word: [{ usphone: "ˈpuːmə", ukphone: "ˈpjuːmə", trs: [{ tr: [{ l: { i: "n. 美洲狮" } }] }] }] },
  });
  assert.equal(hit.outcome, "ok");
  assert.equal(hit.phoneticUs, "ˈpuːmə");
  assert.deepEqual(hit.defs, ["n. 美洲狮"]);

  const web = parseYoudao({ web_trans: { "web-translation": [{ trans: [{ value: "权衡" }] }, { trans: [] }] } });
  assert.deepEqual(web.defs, ["权衡"]);

  const multi = parseYoudao({
    ec: { word: [{ trs: [{ tr: [{ l: { i: ["a", "b"] } }, { l: { i: "a" } }, null] }] }] },
  });
  assert.deepEqual(multi.defs, ["a b", "a"]);
  const fanyi = parseYoudao({ fanyi: "翻译" });
  assert.deepEqual(fanyi.defs, ["翻译"]);
});

ok("parseYoudao tolerates garbage without throwing", () => {
  const garbageList: unknown[] = [
    null,
    undefined,
    42,
    "text",
    [],
    {},
    { ec: null },
    { ec: { word: "x" } },
    { ec: { word: [{ trs: [null, 3, { tr: "nope" }] }] } },
    { web_trans: [] },
  ];
  for (const garbage of garbageList) {
    const hit = parseYoudao(garbage);
    assert.equal(hit.outcome, "miss");
    assert.deepEqual(hit.defs, []);
  }
});

process.stdout.write(`\n${passed} tests passed\n`);
