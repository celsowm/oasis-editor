#!/usr/bin/env node
/**
 * OX-030 slice C — tolerance gate for controlled-font PDF fixtures.
 *
 * Compares two independent exports of the same document. This measures
 * self-consistency (determinism), NOT agreement with licensed Word. No
 * arbitrary screenshot threshold is used: only line-baseline deltas in pt.
 */
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { extractPdfPages } from "../extract-pdf-lines.mjs";

const [firstPath, secondPath] = process.argv.slice(2);
if (!firstPath || !secondPath) {
  console.error(
    "usage: check-pdf-baseline-tolerances.mjs <first.pdf> <repeat.pdf>",
  );
  process.exit(2);
}
const MEDIAN_PT = 0.5;
const P95_PT = 1;
const first = extractPdfPages(readFileSync(firstPath));
const second = extractPdfPages(readFileSync(secondPath));
assert.equal(first.length, second.length, "page counts must agree");

const deltas = [];
for (let index = 0; index < first.length; index += 1) {
  const a = first[index];
  const b = second[index];
  assert.equal(a.lines.length, b.lines.length, "line counts must agree");
  for (let line = 0; line < a.lines.length; line += 1) {
    assert.equal(a.lines[line].text, b.lines[line].text);
    deltas.push(Math.abs(a.lines[line].y - b.lines[line].y));
  }
  assert.equal(a.rules.length, b.rules.length, "rule counts must agree");
  for (let rule = 0; rule < a.rules.length; rule += 1) {
    const x = a.rules[rule];
    const y = b.rules[rule];
    deltas.push(Math.abs(x.y1 - y.y1), Math.abs(x.x1 - y.x1));
  }
}
assert.ok(deltas.length > 0, "fixture must produce measurable geometry");
deltas.sort((a, b) => a - b);
const median = deltas[Math.floor(deltas.length / 2)];
const p95 = deltas[Math.min(deltas.length - 1, Math.ceil(deltas.length * 0.95) - 1)];
assert.ok(median <= MEDIAN_PT, `median baseline delta ${median} > ${MEDIAN_PT} pt`);
assert.ok(p95 <= P95_PT, `p95 baseline delta ${p95} > ${P95_PT} pt`);
console.log(
  `PDF baseline self-consistency: ${deltas.length} measures, median ${median.toFixed(3)} pt, p95 ${p95.toFixed(3)} pt (Word agreement NOT claimed)`,
);
