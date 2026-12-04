#!/usr/bin/env node
// Records WordCraft's pagination of every fixture into
// scripts/wordcraft-oracle/expected-pagination.json so CI never needs the Rust
// binary. Needs `wordcraft-cli` (env WORDCRAFT_CLI) and `pdftotext`.
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDocx, fixtures } from "./fixtures.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const CLI =
  process.env.WORDCRAFT_CLI ??
  "/Users/celso/dev/wordcraft/target/release/wordcraft-cli";
const OUT = join(here, "..", "expected-pagination.json");
const dir = mkdtempSync(join(tmpdir(), "oasis-pagination-"));

const run = (bin, args) =>
  execFileSync(bin, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

const result = {};
for (const [name, fixture] of Object.entries(fixtures)) {
  const docx = join(dir, `${name}.docx`);
  const pdf = join(dir, `${name}.pdf`);
  writeFileSync(docx, await buildDocx(fixture));
  const info = JSON.parse(run(CLI, ["info", docx]));
  let pages = [];
  try {
    run(CLI, ["convert", docx, pdf]);
    const text = run("pdftotext", ["-layout", pdf, "-"]);
    pages = text
      .split("\f")
      .filter((p, i, a) => i < a.length - 1 || p.trim() !== "")
      .map((p) => p.split(/\s+/).filter(Boolean));
  } catch (error) {
    console.warn(`${name}: pdf extraction failed: ${error.message.split("\n")[0]}`);
  }
  // Marker positions: which text column (by x) each marker word sits in.
  const markers = {};
  if (fixture.markers?.length) {
    const html = run("pdftotext", ["-bbox", pdf, "-"]);
    let pageNo = 0;
    for (const line of html.split("\n")) {
      if (line.includes("<page ")) pageNo += 1;
      const m = line.match(/<word xMin="([\d.]+)" yMin="([\d.]+)"[^>]*>([^<]+)</);
      if (m && fixture.markers.includes(m[3])) {
        markers[m[3]] = {
          page: pageNo,
          column: Number(m[1]) > 200 ? 1 : 0,
          x: Math.round(Number(m[1])),
          y: Math.round(Number(m[2])),
        };
      }
    }
  }
  result[name] = {
    ...(fixture.markers ? { markers } : {}),
    description: fixture.description,
    wordcraftPages: info.pages,
    // First and last marker token on each page, e.g. ["L1","L18"].
    pageEdges: pages.map((tokens) => [tokens[0] ?? null, tokens.at(-1) ?? null]),
    pageTokenCounts: pages.map((tokens) => tokens.length),
    ...(name.startsWith("line_numbers")
      ? {
          // Standalone digit tokens are line-number labels (body text is L#/A#).
          numbers: pages.map((tokens) =>
            tokens.filter((t) => /^\d+$/.test(t)).map(Number),
          ),
        }
      : {}),
  };
  console.log(
    `${name.padEnd(40)} pages=${info.pages} ${JSON.stringify(result[name].pageEdges)}`,
  );
}
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(result, null, 2) + "\n");
console.log(`wrote ${OUT}`);
