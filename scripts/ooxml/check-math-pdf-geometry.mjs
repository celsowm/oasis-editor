#!/usr/bin/env node
/**
 * OX-030 slice A — self-consistent PDF geometry oracle for shared MathLayout.
 * This is NOT a licensed Word comparison: it asserts that the PDF produced by
 * the export pipeline has one page, searchable math text, a horizontal rule
 * from the fraction and a well-ordered set of text baselines.
 */
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { extractPdfPages } from "../extract-pdf-lines.mjs";

const pdfPath = process.argv[2];
if (!pdfPath) {
  console.error("usage: check-math-pdf-geometry.mjs <math-geometry.pdf>");
  process.exit(2);
}

const pages = extractPdfPages(readFileSync(pdfPath));
assert.equal(pages.length, 1, "math fixture must fit on one page");
const page = pages[0];
const text = page.lines.map((line) => line.text).join("");
assert.match(text, /Math geometry fixture/, "surrounding text must be searchable");
for (const glyph of ["a", "b", "x", "^"]) {
  assert.ok(text.includes(glyph), `math glyph ${glyph} must be searchable`);
}
const horizontal = page.rules.filter(
  (rule) => Math.abs(rule.y1 - rule.y2) < 0.75 && rule.x2 > rule.x1,
);
assert.ok(horizontal.length >= 1, "fraction bar must be a horizontal rule");
assert.ok(
  horizontal.every(
    (rule) => rule.x1 >= 0 && rule.x2 <= page.width && rule.width > 0,
  ),
  "rules must lie inside the page and have positive width",
);
for (let index = 1; index < page.lines.length; index += 1) {
  assert.ok(
    page.lines[index].y >= page.lines[index - 1].y,
    "extracted baselines must be in document order",
  );
}
console.log(
  `math PDF geometry: 1 page, ${page.lines.length} lines, ${page.rules.length} rules (${horizontal.length} horizontal)`,
);
