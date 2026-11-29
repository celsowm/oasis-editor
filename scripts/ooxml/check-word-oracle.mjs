#!/usr/bin/env node
/**
 * Decide whether a Word oracle record can be published as baseline evidence.
 * A skipped runner is reported as SKIPPED and never converted into a pass:
 * callers must use `--require-measured` when publishing a baseline.
 */
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const [path, ...flags] = process.argv.slice(2);
if (!path) {
  console.error("usage: check-word-oracle.mjs <oracle.json> [--require-measured]");
  process.exit(2);
}
const record = JSON.parse(readFileSync(path, "utf8"));
assert.ok(record.status === "measured" || record.status === "skipped");
if (record.status === "skipped") {
  console.log(`ORACLE SKIPPED: ${record.reason}`);
  if (flags.includes("--require-measured")) {
    console.error("Refusing to publish an oracle baseline from a skipped runner.");
    process.exit(3);
  }
  process.exit(0);
}
assert.ok(record.word?.version, "measured record must include the Word version");
assert.ok(Array.isArray(record.documents) && record.documents.length > 0);
for (const document of record.documents) {
  assert.ok(document.file && document.pages > 0 && document.sha256);
}
console.log(
  `ORACLE MEASURED: Word ${record.word.version}.${record.word.build}, ${record.documents.length} documents`,
);
