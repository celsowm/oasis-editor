#!/usr/bin/env node
/**
 * Reproducible PF-01 wasm build.
 *
 * Preconditions:
 *   - Rust 1.95.0 with the wasm32-unknown-unknown target (rust-toolchain.toml pins it)
 *   - wasm-bindgen CLI 0.2.130 matching the crate version
 *
 * Outputs (gitignored):
 *   rust/proofing/pkg/oasis_proofing_wasm.js
 *   rust/proofing/pkg/oasis_proofing_wasm.d.ts
 *   rust/proofing/pkg/oasis_proofing_wasm_bg.wasm
 *   rust/proofing/pkg/build-info.json
 */
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { gzipSync } from "node:zlib";
import {
  CRATE_DIR,
  CRATE_MANIFEST,
  PKG_DIR,
  RUST_VERSION,
  WASM_ARTIFACT_NAME,
  WASM_BINDGEN_VERSION,
  WASM_CRATE_NAME,
  WASM_TARGET,
  CRAFT_LIBS_REVISION,
} from "./config.mjs";

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? CRATE_DIR,
    encoding: "utf8",
    stdio: options.capture ? "pipe" : "inherit",
    env: { ...process.env, ...options.env },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const stderr = result.stderr ? `\n${result.stderr.trim()}` : "";
    throw new Error(`${command} ${args.join(" ")} failed with ${result.status}${stderr}`);
  }
  return result.stdout ?? "";
}

function findWasmBindgen() {
  if (process.env.OASIS_PROOFING_WASM_BINDGEN) {
    return process.env.OASIS_PROOFING_WASM_BINDGEN;
  }
  const lookup = spawnSync("wasm-bindgen", ["--version"], { encoding: "utf8" });
  if (lookup.error || lookup.status !== 0) {
    throw new Error(
      `wasm-bindgen CLI ${WASM_BINDGEN_VERSION} not found on PATH.\n` +
        `Install it with:\n` +
        `  cargo install wasm-bindgen-cli --version ${WASM_BINDGEN_VERSION} --locked\n` +
        `or set OASIS_PROOFING_WASM_BINDGEN=/path/to/wasm-bindgen`,
    );
  }
  return "wasm-bindgen";
}

function assertVersions() {
  const rustc = (process.env.OASIS_PROOFING_RUSTC ?? "rustc") + " --version";
  const [command, ...args] = rustc.split(" ");
  const rustOut = run(command, args, { capture: true }).trim();
  if (!rustOut.includes(`rustc ${RUST_VERSION} `)) {
    throw new Error(
      `Expected rustc ${RUST_VERSION} (pinned in rust/proofing/rust-toolchain.toml), got: ${rustOut}`,
    );
  }

  const bindgen = findWasmBindgen();
  const bindgenOut = run(bindgen, ["--version"], { capture: true }).trim();
  if (!bindgenOut.includes(WASM_BINDGEN_VERSION)) {
    throw new Error(
      `Expected wasm-bindgen ${WASM_BINDGEN_VERSION}, got: ${bindgenOut}. ` +
        `Install the matching CLI or set OASIS_PROOFING_WASM_BINDGEN.`,
    );
  }
  return { rustOut, bindgen, bindgenOut };
}

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

async function main() {
  if (!existsSync(CRATE_MANIFEST)) {
    throw new Error(
      `Proofing crate missing: ${CRATE_MANIFEST}. PF-00 defines the build; PF-01 creates the crate.`,
    );
  }
  const versions = assertVersions();
  console.log(`Rust:          ${versions.rustOut}`);
  console.log(`wasm-bindgen:  ${versions.bindgenOut}`);

  run("cargo", [
    "build",
    "--release",
    "--locked",
    "--target",
    WASM_TARGET,
    "--manifest-path",
    CRATE_MANIFEST,
  ]);

  const wasmPath = join(
    CRATE_DIR,
    "target",
    WASM_TARGET,
    "release",
    `${WASM_CRATE_NAME}.wasm`,
  );
  if (!existsSync(wasmPath)) {
    throw new Error(`cargo did not produce ${wasmPath}`);
  }

  await mkdir(PKG_DIR, { recursive: true });
  run(versions.bindgen, [
    "--target",
    "web",
    "--no-typescript",
    "--out-dir",
    PKG_DIR,
    "--out-name",
    WASM_ARTIFACT_NAME,
    wasmPath,
  ]);

  const wasmOut = join(PKG_DIR, `${WASM_ARTIFACT_NAME}_bg.wasm`);
  const jsOut = join(PKG_DIR, `${WASM_ARTIFACT_NAME}.js`);
  const wasmBytes = await readFile(wasmOut);
  const jsBytes = await readFile(jsOut);
  const info = {
    schemaVersion: 1,
    crate: WASM_CRATE_NAME,
    target: WASM_TARGET,
    rust: RUST_VERSION,
    wasmBindgen: WASM_BINDGEN_VERSION,
    craftLibsRevision: CRAFT_LIBS_REVISION,
    i18nEmbedded: false,
    artifacts: {
      wasm: {
        file: basename(wasmOut),
        bytes: wasmBytes.length,
        gzipBytes: gzipSync(wasmBytes).length,
        sha256: sha256(wasmBytes),
      },
      js: {
        file: basename(jsOut),
        bytes: jsBytes.length,
        sha256: sha256(jsBytes),
      },
    },
  };
  await writeFile(
    join(PKG_DIR, "build-info.json"),
    `${JSON.stringify(info, null, 2)}\n`,
  );

  console.log("");
  console.log(`WASM: ${info.artifacts.wasm.bytes} bytes (${info.artifacts.wasm.gzipBytes} gzip)`);
  console.log(`JS:   ${info.artifacts.js.bytes} bytes`);
  console.log(`SHA:  ${info.artifacts.wasm.sha256}`);
  console.log(`Wrote ${PKG_DIR}`);
}

main().catch((error) => {
  console.error(`proofing wasm build failed: ${error.message}`);
  process.exitCode = 1;
});
