#!/usr/bin/env node
/**
 * OX-030 oracle runner powered by WordCraft (independent Rust implementation),
 * replacing the unavailable licensed Word COM runner. Records measured page
 * counts, per-page line counts and strict-render diagnostics for a DOCX corpus.
 * A missing binary/source is reported as `skipped`, never as a pass.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const [corpusArg, outputArg] = process.argv.slice(2);
if (!corpusArg || !outputArg) {
  console.error("usage: wordcraft-oracle.mjs <corpus-dir> <output-dir>");
  process.exit(2);
}
const corpus = resolve(corpusArg);
const output = resolve(outputArg);
mkdirSync(output, { recursive: true });
const root = resolve(process.env.WORDCRAFT_ROOT ?? "../wordcraft");
const binary = process.env.WORDCRAFT_CLI ?? resolve(root, "target/release/wordcraft-cli");
const record = {
  status: "skipped",
  reason: null,
  oracle: { name: "WordCraft", root, binary },
  sourceCommit: null,
  documents: [],
};
try {
  record.sourceCommit = spawnSync("git", ["-C", root, "rev-parse", "HEAD"], {
    encoding: "utf8",
  }).stdout.trim();
} catch {
  /* best effort */
}
if (!existsSync(binary)) {
  record.reason = "WordCraft CLI is not built; run cargo build --release -p wordcraft-cli.";
  writeFileSync(resolve(output, "oracle.json"), JSON.stringify(record, null, 2));
  console.log(`ORACLE SKIPPED: ${record.reason}`);
  process.exit(0);
}

const run = (args) =>
  spawnSync(binary, args, {
    encoding: "utf8",
    env: { ...process.env, WORDCRAFT_REGION: "en-US" },
    maxBuffer: 20 * 1024 * 1024,
  });
const version = run(["--version"]).stdout.trim();
const geometryExample = existsSync(
  resolve(root, "crates/layout/examples/dump_geometry.rs"),
);
const files = readdirSync(corpus)
  .filter((name) => name.endsWith(".docx"))
  .sort();
record.status = "measured";
record.oracle.version = version;
record.oracle.geometryAvailable = geometryExample;
for (const file of files) {
  const input = resolve(corpus, file);
  const info = run(["info", input]);
  const layout = run(["run", "--file", input, "--cmd", "document.layout", "--print"]);
  const strict = run(["convert", input, resolve(output, file.replace(/\.docx$/, ".pdf")), "--strict"]);
  let geometry;
  if (geometryExample) {
    const dump = spawnSync(
      "cargo",
      [
        "run",
        "--release",
        "-p",
        "wordcraft-layout",
        "--example",
        "dump_geometry",
        "--",
        input,
      ],
      { cwd: root, encoding: "utf8", maxBuffer: 20 * 1024 * 1024 },
    );
    if (dump.status === 0) {
      const line = dump.stdout.trim().split("\n").at(-1);
      if (line) geometry = JSON.parse(line);
    }
  }
  if (info.status !== 0 || layout.status !== 0) {
    record.documents.push({ file, error: "WordCraft failed to measure the package" });
    continue;
  }
  const infoJson = JSON.parse(info.stdout);
  const layoutLine = layout.stdout
    .split("\n")
    .find((line) => line.startsWith("document.layout: "));
  const layoutJson = layoutLine ? JSON.parse(layoutLine.slice("document.layout: ".length)) : {};
  record.documents.push({
    file,
    pages: infoJson.pages,
    words: infoJson.words,
    sections: infoJson.sections,
    layoutPages: (layoutJson.pages ?? []).map((page) => ({
      number: page.number,
      width: page.w,
      height: page.h,
      section: page.section,
      lines: page.lines,
    })),
    strictExit: strict.status,
    strictReport: strict.stderr.trim().slice(0, 4096),
    ...(geometry ? { geometry } : {}),
  });
}
writeFileSync(resolve(output, "oracle.json"), JSON.stringify(record, null, 2));
console.log(
  `ORACLE MEASURED: WordCraft ${version}, ${record.documents.length} documents, commit ${record.sourceCommit}`,
);
