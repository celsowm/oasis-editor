#!/usr/bin/env node
/**
 * Fetch and verify the pinned proofing dictionaries.
 *
 * Downloads the files named by scripts/proofing/dictionary-manifest.json from the
 * pinned commit, verifies byte length and SHA-256, and writes them atomically into
 * a gitignored cache. It never writes an unverified file and never touches the
 * repository's tracked assets.
 *
 * Usage:
 *   node scripts/proofing/fetch-dictionary.mjs [--locale pt-BR] [--force]
 *     [--cache-root rust/proofing/.cache/dictionaries]
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, "../..");
const MANIFEST_PATH = join(HERE, "dictionary-manifest.json");
const DEFAULT_CACHE_ROOT = join(REPO_ROOT, "rust/proofing/.cache/dictionaries");
const FETCH_TIMEOUT_MS = 60_000;

function parseArgs(argv) {
  const args = { locale: "pt-BR", force: false, cacheRoot: DEFAULT_CACHE_ROOT };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--locale") {
      args.locale = argv[++i];
    } else if (arg === "--force") {
      args.force = true;
    } else if (arg === "--cache-root") {
      args.cacheRoot = resolve(argv[++i]);
    } else if (arg === "--help" || arg === "-h") {
      console.log(
        "Usage: node scripts/proofing/fetch-dictionary.mjs [--locale pt-BR] [--force] [--cache-root DIR]",
      );
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return args;
}

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function rawUrl(source, name) {
  return `https://raw.githubusercontent.com/${new URL(source.repository).pathname.replace(/^\//, "")}/${source.commit}/${source.directory}/${name}`;
}

async function readVerified(filePath, file) {
  try {
    const bytes = await readFile(filePath);
    if (bytes.length !== file.bytes) return null;
    if (sha256(bytes) !== file.sha256) return null;
    return bytes;
  } catch {
    return null;
  }
}

async function download(url) {
  const response = await fetch(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { "user-agent": "oasis-editor-proofing-poc" },
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText} for ${url}`);
  }
  return Buffer.from(await response.arrayBuffer());
}

async function writeAtomic(filePath, bytes) {
  await mkdir(dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp-${process.pid}`;
  await writeFile(tmp, bytes);
  await rename(tmp, filePath);
}

/** Basic structural checks; hashes already prove the bytes are the pinned ones. */
function validateDictionaryBytes(aff, dic, dictionary) {
  const errors = [];
  const decode = (bytes) =>
    new TextDecoder("utf-8", { fatal: true, ignoreBOM: false })
      .decode(bytes)
      .replace(/^\uFEFF/, "");
  let affText;
  let dicText;
  try {
    affText = decode(aff);
  } catch (error) {
    errors.push(`pt_BR.aff is not valid UTF-8: ${error.message}`);
  }
  try {
    dicText = decode(dic);
  } catch (error) {
    errors.push(`pt_BR.dic is not valid UTF-8: ${error.message}`);
  }
  if (affText !== undefined) {
    const set = affText.match(/^SET\s+(\S+)/m);
    if (!set) {
      errors.push("pt_BR.aff has no SET directive");
    } else if (set[1].toUpperCase() !== "UTF-8") {
      errors.push(`pt_BR.aff declares SET ${set[1]}, expected UTF-8`);
    }
  }
  if (dicText !== undefined) {
    const header = dicText.split(/\r?\n/, 1)[0]?.trim();
    if (!/^\d+$/.test(header ?? "")) {
      errors.push(`pt_BR.dic header is not an entry count: ${JSON.stringify(header)}`);
    } else if (Number(header) !== dictionary.declaredEntries) {
      errors.push(
        `pt_BR.dic declares ${header} entries, manifest says ${dictionary.declaredEntries}`,
      );
    }
  }
  return errors;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const manifest = JSON.parse(await readFile(MANIFEST_PATH, "utf8"));
  const entry = manifest.locales[args.locale];
  if (!entry) {
    throw new Error(
      `Locale ${args.locale} not in manifest (have: ${Object.keys(manifest.locales).join(", ")})`,
    );
  }
  const dictionary = entry.dictionary;
  const targetDir = join(args.cacheRoot, args.locale);
  await mkdir(targetDir, { recursive: true });

  console.log(`Proofing dictionary ${dictionary.name} ${dictionary.version} (${entry.bcp47})`);
  console.log(`Source: ${dictionary.source.repository}@${dictionary.source.commit}`);
  console.log(`Cache:  ${targetDir}`);

  const written = new Map();
  for (const [key, file] of Object.entries(dictionary.files)) {
    const filePath = join(targetDir, file.name);
    const cached = args.force ? null : await readVerified(filePath, file);
    if (cached) {
      written.set(key, cached);
      console.log(`  ok       ${file.name} (cached, ${file.bytes} bytes)`);
      continue;
    }
    const url = rawUrl(dictionary.source, file.name);
    const bytes = await download(url);
    if (bytes.length !== file.bytes) {
      throw new Error(
        `${file.name}: size mismatch: got ${bytes.length}, expected ${file.bytes} (${url})`,
      );
    }
    const actual = sha256(bytes);
    if (actual !== file.sha256) {
      throw new Error(
        `${file.name}: SHA-256 mismatch: got ${actual}, expected ${file.sha256} (${url})`,
      );
    }
    await writeAtomic(filePath, bytes);
    written.set(key, bytes);
    console.log(`  fetched  ${file.name} (${file.bytes} bytes, sha256 ${actual})`);
  }

  const errors = validateDictionaryBytes(
    written.get("aff"),
    written.get("dic"),
    dictionary,
  );
  if (errors.length > 0) {
    for (const error of errors) console.error(`  invalid  ${error}`);
    throw new Error("Dictionary structural validation failed");
  }
  console.log(`  valid    SET UTF-8, ${dictionary.declaredEntries} declared entries`);

  console.log("");
  console.log("License reminder:");
  console.log(
    `  ${dictionary.name} is distributed under ${dictionary.license.statement}.`,
  );
  console.log(
    "  Redistribution is NOT approved. This cache is for local POC evidence only;",
  );
  console.log(
    "  see docs/proofing-dictionary-provenance.md before shipping these bytes.",
  );
}

main().catch(async (error) => {
  console.error(`proofing dictionary fetch failed: ${error.message}`);
  process.exitCode = 1;
});
