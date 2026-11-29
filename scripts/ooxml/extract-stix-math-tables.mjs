#!/usr/bin/env node
/**
 * Reproducibly derive the bundled math-font tables from an OFL-licensed
 * STIX Two Math face. Only the `MATH` and `cmap` tables are bundled: glyph
 * outlines are NOT embedded (the TrueType PDF subsetter cannot consume CFF),
 * so shipping the full 819 KB OTF as base64 would add weight without benefit.
 *
 * Usage:
 *   node scripts/ooxml/extract-stix-math-tables.mjs [source.otf] [outDir]
 *
 * Default source is the macOS-supplied STIX Two Math; any OFL STIX Two Math
 * OTF with the same table layout produces identical bytes.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

const source =
  process.argv[2] ?? "/System/Library/Fonts/Supplemental/STIXTwoMath.otf";
const outDir =
  process.argv[3] ?? "src/export/pdf/fonts/assets";
const bytes = readFileSync(source);

function u16(offset) {
  return bytes.readUInt16BE(offset);
}
function u32(offset) {
  return bytes.readUInt32BE(offset);
}

const signature = u32(0);
if (signature !== 0x4f54544f) {
  throw new Error(`Expected an OTTO/CFF sfnt, got 0x${signature.toString(16)}`);
}
const tableCount = u16(4);
const tables = new Map();
for (let index = 0; index < tableCount; index += 1) {
  const entry = 12 + index * 16;
  const tag = bytes.toString("latin1", entry, entry + 4);
  tables.set(tag, { offset: u32(entry + 8), length: u32(entry + 12) });
}

function extract(tag, file) {
  const table = tables.get(tag);
  if (!table) throw new Error(`Font has no ${tag} table`);
  if (table.offset + table.length > bytes.length)
    throw new Error(`${tag} table is out of range`);
  const data = bytes.subarray(table.offset, table.offset + table.length);
  writeFileSync(resolve(outDir, file), data);
  return data.length;
}

const head = tables.get("head");
if (!head) throw new Error("Font has no head table");
const unitsPerEm = u16(head.offset + 18);

mkdirSync(outDir, { recursive: true });
const mathLength = extract("MATH", "STIXTwoMath-MATH.bin");
const cmapLength = extract("cmap", "STIXTwoMath-cmap.bin");

console.log(
  JSON.stringify({ source, unitsPerEm, mathLength, cmapLength, outDir }),
);
