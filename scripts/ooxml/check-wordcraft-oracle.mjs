#!/usr/bin/env node
/**
 * Compare WordCraft oracle measurements with Oasis PDF geometry on the same
 * DOCX corpus. Page count must agree exactly for these controlled fixtures;
 * line-count deltas are reported (font substitution can shift wrapping) and a
 * per-fixture tolerance is configurable, never treated as Word identity.
 */
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const [oraclePath, manifestPath, ...flags] = process.argv.slice(2);
if (!oraclePath || !manifestPath) {
  console.error(
    "usage: check-wordcraft-oracle.mjs <oracle.json> <oasis-manifest.json> [--max-line-delta=N]",
  );
  process.exit(2);
}
const oracle = JSON.parse(readFileSync(oraclePath, "utf8"));
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
if (oracle.status === "skipped") {
  console.log(`ORACLE SKIPPED: ${oracle.reason}`);
  if (flags.includes("--require-measured")) {
    console.error("Refusing an oracle baseline from a skipped WordCraft runner.");
    process.exit(3);
  }
  process.exit(0);
}
assert.equal(oracle.status, "measured");
assert.ok(oracle.oracle?.version, "measured record must include WordCraft version");
assert.ok(
  oracle.documents.length > 0 && oracle.documents.length === manifest.files.length,
  "corpus coverage must agree",
);
const maxLineDelta = Number(
  flags.find((flag) => flag.startsWith("--max-line-delta="))?.split("=")[1] ?? 0,
);
// Only plain-text fixtures have comparable line semantics. WordCraft counts
// laid-out paragraph lines; Oasis's PDF extractor counts text runs, so math
// assemblies and header/footer stories legitimately differ.
const TEXT_FIXTURES = new Set([
  "date-field.docx",
  "numbering.docx",
  "property-revisions.docx",
  "rich-comments-modern.docx",
  "threaded-comments.docx",
]);
const byFile = new Map(manifest.files.map((entry) => [entry.file, entry]));
const deltas = [];
for (const document of oracle.documents) {
  const oasis = byFile.get(document.file);
  assert.ok(oasis, `missing Oasis manifest entry for ${document.file}`);
  assert.equal(document.error, undefined, `${document.file}: ${document.error}`);
  assert.equal(
    document.pages,
    oasis.pages,
    `${document.file}: page count disagrees (WordCraft ${document.pages}, Oasis ${oasis.pages})`,
  );
  const wordcraftLines = document.layoutPages.reduce(
    (total, page) => total + page.lines,
    0,
  );
  const delta = wordcraftLines - oasis.lines;
  deltas.push({ file: document.file, delta });
  if (TEXT_FIXTURES.has(document.file)) {
    assert.ok(
      Math.abs(delta) <= maxLineDelta,
      `${document.file}: text line count delta ${delta} exceeds ${maxLineDelta}`,
    );
  }
}
console.log(
  `WordCraft oracle: ${oracle.documents.length} files, exact page counts; text fixtures within ${maxLineDelta} lines`,
);
console.log(
  `Line deltas (informational for math/stories): ${deltas
    .map((entry) => `${entry.file}:${entry.delta >= 0 ? "+" : ""}${entry.delta}`)
    .join(" ")}`,
);
