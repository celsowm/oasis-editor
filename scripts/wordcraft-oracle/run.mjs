#!/usr/bin/env node
// Drives the locally built `wordcraft-cli` as a black box to record observable
// table behavior (column grid, row heights) into expected.json fixtures.
// Usage: node scripts/wordcraft-oracle/run.mjs [--write] [scenario ...]
// Env:   WORDCRAFT_CLI=/path/to/wordcraft-cli
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const cli =
  process.env.WORDCRAFT_CLI ??
  "/Users/celso/dev/wordcraft/target/release/wordcraft-cli";
const scenarios = JSON.parse(readFileSync(join(here, "scenarios.json"), "utf8"));
const expectedPath = join(here, "expected.json");
const args = process.argv.slice(2);
const write = args.includes("--write");
const only = args.filter((a) => !a.startsWith("--"));

function unzipEntry(file, entry) {
  return execFileSync("unzip", ["-p", file, entry], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
}

function observe(xml) {
  const tables = [...xml.matchAll(/<w:tbl>[\s\S]*?<\/w:tbl>/g)].map((m) => m[0]);
  return tables.map((t) => ({
    grid: [...t.matchAll(/<w:gridCol w:w="(\d+)"/g)].map((m) => Number(m[1])),
    tblW: (t.match(/<w:tblW [^>]*>/) ?? [""])[0],
    layout: (t.match(/<w:tblLayout [^>]*>/) ?? [""])[0],
    rows: [...t.matchAll(/<w:tr[ >][\s\S]*?<\/w:tr>/g)].map((r) => ({
      height: (r[0].match(/<w:trHeight [^>]*>/) ?? [""])[0],
      cells: [...r[0].matchAll(/<w:tcW w:w="(\d+)"/g)].map((m) => Number(m[1])),
    })),
  }));
}

const expected = existsSync(expectedPath)
  ? JSON.parse(readFileSync(expectedPath, "utf8"))
  : {};
const dir = mkdtempSync(join(tmpdir(), "wc-oracle-"));
for (const [name, sc] of Object.entries(scenarios)) {
  if (only.length && !only.includes(name)) continue;
  const out = join(dir, `${name}.docx`);
  const cmdArgs = ["run"];
  for (const c of sc.commands) cmdArgs.push("--cmd", `${c[0]}=${JSON.stringify(c[1] ?? {})}`);
  cmdArgs.push("--save", out);
  execFileSync(cli, cmdArgs, { stdio: ["ignore", "ignore", "inherit"] });
  expected[name] = observe(unzipEntry(out, "word/document.xml"));
  console.log(name, JSON.stringify(expected[name].map((t) => t.grid)));
}
if (write) {
  writeFileSync(expectedPath, JSON.stringify(expected, null, 2) + "\n");
  console.log(`wrote ${expectedPath}`);
}
