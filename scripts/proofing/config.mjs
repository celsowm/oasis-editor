/** Shared, pinned proofing build configuration (PF-00). */
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const CRATE_DIR = join(REPO_ROOT, "rust/proofing");
export const CRATE_MANIFEST = join(CRATE_DIR, "Cargo.toml");
export const PKG_DIR = join(CRATE_DIR, "pkg");
export const CACHE_DIR = join(CRATE_DIR, ".cache");
export const DICTIONARY_CACHE_DIR = join(CACHE_DIR, "dictionaries");

/** Keep these in sync with rust/proofing/rust-toolchain.toml and Cargo.toml. */
export const RUST_VERSION = "1.95.0";
export const WASM_BINDGEN_VERSION = "0.2.130";
export const CRAFT_LIBS_REVISION = "ad10c35ae545f0fb816364381a1a8154012b2359";
export const WASM_TARGET = "wasm32-unknown-unknown";
export const WASM_CRATE_NAME = "oasis_proofing_wasm";
export const WASM_ARTIFACT_NAME = "oasis_proofing_wasm";
export const PROTOCOL_VERSION = 1;

/**
 * PF-01 browser qualification budgets. These are deliberately generous upper
 * bounds for the proof of concept, not production targets; the measured values
 * are recorded in docs/proofing-benchmarks/pf01-browser.json for rebaselining.
 *
 * `warmInitMs` is the wall-clock startup of a second editor opened while the
 * first one's worker is already warm. It deliberately does not time several
 * simultaneous cold installs: that measured CPU contention on CI runners, not
 * warm startup, and failed WebKit on Linux while every other engine passed.
 */
export const BROWSER_BUDGETS = {
  coldInitMs: 3_000,
  warmInitMs: 2_000,
  checkP95Ms: 25,
  suggestP95Ms: 150,
  wasmMemoryBytesPerWorker: 128 * 1024 * 1024,
  multiEditorWasmMemoryBytes: 512 * 1024 * 1024,
};
