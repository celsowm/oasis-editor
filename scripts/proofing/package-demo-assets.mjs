#!/usr/bin/env node
/**
 * Package the explicitly enabled first-party demo's proofing assets.
 *
 * The generated WASM and the pinned dictionary remain out of source control.
 * This script verifies every dictionary file before copying it into dist-app;
 * the deploy therefore cannot silently fall back to an empty/unavailable pack.
 */
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import {
  DICTIONARY_CACHE_DIR,
  PKG_DIR,
  REPO_ROOT,
  WASM_ARTIFACT_NAME,
} from "./config.mjs";

const OUTPUT_DIR = join(REPO_ROOT, "dist-app", "proofing");
const DICTIONARY_OUTPUT_DIR = join(OUTPUT_DIR, "dictionaries", "pt-BR");
const manifest = JSON.parse(
  await readFile(
    join(REPO_ROOT, "scripts/proofing/dictionary-manifest.json"),
    "utf8",
  ),
);
const entry = manifest.locales["pt-BR"].dictionary;

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

async function copyVerified(source, destination, expected) {
  const bytes = await readFile(source);
  if (bytes.length !== expected.bytes || sha256(bytes) !== expected.sha256) {
    throw new Error(
      `${source} does not match the pinned size/SHA-256; run npm run proofing:dictionary`,
    );
  }
  await mkdir(dirname(destination), { recursive: true });
  await copyFile(source, destination);
  return { file: basename(destination), bytes: bytes.length, sha256: sha256(bytes) };
}

const packaged = { dictionary: [], wasm: [] };
for (const file of Object.values(entry.files)) {
  packaged.dictionary.push(
    await copyVerified(
      join(DICTIONARY_CACHE_DIR, "pt-BR", file.name),
      join(DICTIONARY_OUTPUT_DIR, file.name),
      file,
    ),
  );
}

const buildInfo = JSON.parse(
  await readFile(join(PKG_DIR, "build-info.json"), "utf8"),
);
for (const artifact of Object.values(buildInfo.artifacts)) {
  packaged.wasm.push(
    await copyVerified(
      join(PKG_DIR, artifact.file),
      join(OUTPUT_DIR, artifact.file),
      artifact,
    ),
  );
}

await copyFile(
  join(REPO_ROOT, "docs/proofing-third-party-notices.md"),
  join(OUTPUT_DIR, "THIRD-PARTY-NOTICES.md"),
);
await writeFile(
  join(OUTPUT_DIR, "asset-manifest.json"),
  `${JSON.stringify(
    {
      schemaVersion: 1,
      engine: buildInfo,
      fallbackEnglish: {
        source: "craft-proof built-in Moby word list",
        qualified: false,
      },
      portuguese: {
        locale: "pt-BR",
        name: entry.name,
        version: entry.version,
        source: entry.source,
        license: entry.license,
        files: packaged.dictionary,
      },
      wasm: packaged.wasm,
    },
    null,
    2,
  )}\n`,
);

console.log(
  `Packaged ${WASM_ARTIFACT_NAME} and ${entry.name} ${entry.version} into ${OUTPUT_DIR}`,
);
