#!/usr/bin/env node
/**
 * PF-01 reproducibility + contract checks for the proofing wasm module.
 *
 *   1. native Rust tests (`cargo test --locked`);
 *   2. release wasm build through scripts/proofing/build-wasm.mjs;
 *   3. Node instantiation of the exact `--target web` artifact;
 *   4. dictionary-unavailable refusal, then dictionary-backed fixtures;
 *   5. native/WASM differential over tests/proofing/fixtures/pf01-cases.json
 *      when the pinned dictionary cache and the native probe are available.
 *
 * The dictionary cache is never downloaded here. Run `npm run proofing:dictionary`
 * first; without it the script still proves the unavailable path and skips the
 * dictionary-backed differential with an explicit message.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  CRATE_DIR,
  CRATE_MANIFEST,
  DICTIONARY_CACHE_DIR,
  PKG_DIR,
  REPO_ROOT,
  WASM_ARTIFACT_NAME,
} from "./config.mjs";
import { normalizeResponse, parseJson, verifyCase } from "./fixture-checks.mjs";

const args = new Set(process.argv.slice(2));
const skipBuild = args.has("--no-build");

function run(command, commandArgs, options = {}) {
  const result = spawnSync(command, commandArgs, {
    cwd: options.cwd ?? CRATE_DIR,
    encoding: options.encoding ?? "utf8",
    stdio: options.capture ? "pipe" : "inherit",
    env: { ...process.env, ...options.env },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const stderr = result.stderr ? `\n${result.stderr.trim()}` : "";
    throw new Error(`${command} ${commandArgs.join(" ")} failed with ${result.status}${stderr}`);
  }
  return result.stdout;
}

async function verifyWasmImports(wasmPath) {
  const bytes = await readFile(wasmPath);
  const compiled = await WebAssembly.compile(bytes);
  const imports = WebAssembly.Module.imports(compiled);
  const unexpected = imports.filter(
    (entry) =>
      !entry.name.startsWith("__wbindgen_") &&
      !entry.name.startsWith("__wbg_"),
  );
  if (unexpected.length > 0) {
    throw new Error(`unexpected WASM imports: ${JSON.stringify(unexpected)}`);
  }
  const modules = [...new Set(imports.map((entry) => entry.module))];
  if (modules.some((module) => !module.endsWith("_bg.js"))) {
    throw new Error(`unexpected WASM import modules: ${JSON.stringify(modules)}`);
  }
  console.log(
    `  imports: ${imports.length} wasm-bindgen glue functions; no WASI, filesystem, network, clock or random imports`,
  );
}

async function loadModule() {
  const jsPath = join(PKG_DIR, `${WASM_ARTIFACT_NAME}.js`);
  const wasmPath = join(PKG_DIR, `${WASM_ARTIFACT_NAME}_bg.wasm`);
  if (!existsSync(jsPath) || !existsSync(wasmPath)) {
    throw new Error(`Missing build artifacts in ${PKG_DIR}; run npm run proofing:wasm:build`);
  }
  const module = await import(`${pathToFileURL(jsPath).href}?t=${Date.now()}`);
  await module.default({ module_or_path: await readFile(wasmPath) });
  return module;
}

async function main() {
  if (!existsSync(CRATE_MANIFEST)) {
    throw new Error(`Proofing crate missing: ${CRATE_MANIFEST}`);
  }

  console.log("== cargo test (native)");
  run("cargo", ["test", "--locked", "--manifest-path", CRATE_MANIFEST]);

  if (!skipBuild) {
    console.log("== wasm build");
    run(process.execPath, [join(REPO_ROOT, "scripts/proofing/build-wasm.mjs")], {
      cwd: CRATE_DIR,
    });
  }

  console.log("== Node wasm contract");
  await verifyWasmImports(join(PKG_DIR, `${WASM_ARTIFACT_NAME}_bg.wasm`));
  const module = await loadModule();
  const info = parseJson("engine_info", module.engine_info());
  if (info.apiVersion !== 1) throw new Error(`apiVersion ${info.apiVersion} != 1`);
  if (!info.engines?.craftProof) throw new Error("engine_info lacks craftProof version");

  const statusBefore = parseJson(
    "dictionary_status",
    module.dictionary_status(JSON.stringify({ locale: "pt-BR" })),
  );
  if (statusBefore.installed) {
    throw new Error("fresh instance reports pt-BR installed before load_dictionary");
  }
  const unavailable = parseJson(
    "check_paragraph/unavailable",
    module.check_paragraph(
      JSON.stringify({
        text: "O autor apresentou a contestaçao.",
        spans: [{ start: 0, end: 33, language: "pt-BR" }],
        spelling: true,
        grammar: false,
      }),
    ),
  );
  if (unavailable.ok !== true || unavailable.status !== "unavailable") {
    throw new Error(
      `without a dictionary the engine must report unavailable, got ${JSON.stringify(unavailable)}`,
    );
  }
  if (unavailable.issues.length > 0) {
    throw new Error("unavailable status must not report issues (no false all-clear or marks)");
  }

  console.log("  unavailable path: ok (status=unavailable, 0 issues)");

  const dictDir = join(DICTIONARY_CACHE_DIR, "pt-BR");
  const affPath = join(dictDir, "pt_BR.aff");
  const dicPath = join(dictDir, "pt_BR.dic");
  if (!existsSync(affPath) || !existsSync(dicPath)) {
    console.log("  dictionary cache missing; run npm run proofing:dictionary for fixtures");
    return;
  }

  console.log("  loading pinned pt-BR dictionary");
  const aff = await readFile(affPath);
  const dic = await readFile(dicPath);
  const loaded = parseJson(
    "load_dictionary",
    await module.load_dictionary("pt-BR", aff, dic),
  );
  if (!loaded.ok || !loaded.installed) {
    throw new Error(`load_dictionary failed: ${JSON.stringify(loaded)}`);
  }
  const generation = loaded.generation;

  const statusAfter = parseJson(
    "dictionary_status",
    module.dictionary_status(JSON.stringify({ locale: "pt-BR" })),
  );
  if (!statusAfter.installed || statusAfter.generation !== generation) {
    throw new Error(`dictionary readiness not confirmed: ${JSON.stringify(statusAfter)}`);
  }

  const fixturesPath = join(CRATE_DIR, "../../tests/proofing/fixtures/pf01-cases.json");
  if (!existsSync(fixturesPath)) {
    console.log("  fixtures file missing; contract checks only");
    return;
  }
  const fixtures = parseJson("fixtures", await readFile(fixturesPath, "utf8"));
  const wasmResults = [];
  let failures = 0;
  for (const testCase of fixtures.cases) {
    const request = {
      ...testCase.request,
      dictionaryGeneration: generation,
    };
    request.spelling = request.spelling ?? true;
    request.grammar = request.grammar ?? false;
    const response = parseJson(
      testCase.name,
      await module.check_paragraph(JSON.stringify(request)),
    );
    try {
      verifyCase(testCase, response);
    } catch (error) {
      failures += 1;
      console.error(`  FAIL ${error.message}`);
    }
    wasmResults.push({ name: testCase.name, request, response });
  }
  if (failures > 0) throw new Error(`${failures} fixture failure(s)`);
  console.log(`  fixtures: ${wasmResults.length} ok`);

  const probeManifest = join(CRATE_DIR, "src/bin/native_probe.rs");
  if (existsSync(probeManifest)) {
    console.log("== native/WASM differential");
    const nativeOut = run(
      "cargo",
      ["run", "--quiet", "--release", "--locked", "--bin", "native_probe", "--", fixturesPath],
      { env: { OASIS_PT_DICT_DIR: dictDir }, cwd: CRATE_DIR, capture: true },
    );
    const nativeResults = parseJson("native_probe", nativeOut);
    const normalize = normalizeResponse;
    const byName = new Map(nativeResults.map((r) => [r.name, normalize(r)]));
    for (const wasm of wasmResults) {
      const native = byName.get(wasm.name);
      if (!native) throw new Error(`native probe missing case ${wasm.name}`);
      const actual = normalize(wasm);
      if (JSON.stringify(actual) !== JSON.stringify(native)) {
        throw new Error(
          `native/WASM mismatch for ${wasm.name}:\n native=${JSON.stringify(native)}\n wasm  =${JSON.stringify(actual)}`,
        );
      }
    }
    console.log(`  differential: ${wasmResults.length} case(s) identical`);
  }
}

main().catch((error) => {
  console.error(`proofing wasm test failed: ${error.message}`);
  process.exitCode = 1;
});
