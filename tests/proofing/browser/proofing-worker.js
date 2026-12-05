/**
 * PF-01 browser worker: owns exactly one WASM instance and one installed
 * dictionary. Document text only travels through postMessage; it is never put
 * into a URL or request body.
 */
import init, {
  api_version,
  check_paragraph,
  dictionary_status,
  engine_info,
  load_dictionary,
  suggest,
} from "/rust/proofing/pkg/oasis_proofing_wasm.js";

const WASM_URL = "/rust/proofing/pkg/oasis_proofing_wasm_bg.wasm";
const FIXTURES_URL = "/tests/proofing/fixtures/pf01-cases.json";

function now() {
  return performance.now();
}

async function fetchBytes(url) {
  const started = now();
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`GET ${url} -> HTTP ${response.status}`);
  }
  const buffer = await response.arrayBuffer();
  return { bytes: new Uint8Array(buffer), ms: now() - started, size: buffer.byteLength };
}

function summarize(values) {
  if (values.length === 0) return { count: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  const pick = (fraction) => sorted[Math.min(sorted.length - 1, Math.ceil(fraction * sorted.length) - 1)];
  const total = sorted.reduce((sum, value) => sum + value, 0);
  return {
    count: sorted.length,
    minMs: sorted[0],
    p50Ms: pick(0.5),
    p95Ms: pick(0.95),
    maxMs: sorted[sorted.length - 1],
    meanMs: total / sorted.length,
  };
}

function json(label, value) {
  try {
    return JSON.parse(value);
  } catch (error) {
    throw new Error(`${label}: invalid JSON: ${error.message}`);
  }
}

async function runScenario({ dictionaryBase, iterations = 40 }) {
  const timings = {};
  const started = now();

  const wasm = await fetchBytes(WASM_URL);
  timings.wasmFetchMs = wasm.ms;
  const initStarted = now();
  const exports = await init({ module_or_path: wasm.bytes });
  timings.wasmInitMs = now() - initStarted;

  const engineInfo = json("engine_info", engine_info());
  const apiVersion = json("api_version", api_version());
  timings.engineReadyMs = now() - started;

  const statusBefore = json(
    "dictionary_status/before",
    dictionary_status(JSON.stringify({ locale: "pt-BR" })),
  );
  const beforeStarted = now();
  const unavailable = json(
    "check_paragraph/unavailable",
    check_paragraph(
      JSON.stringify({
        text: "O autor apresentou a contestaçao.",
        spans: [{ start: 0, end: 33, language: "pt-BR" }],
        spelling: true,
        grammar: false,
      }),
    ),
  );
  timings.unavailableCheckMs = now() - beforeStarted;

  // A failed install must return a typed error and leave the locale unavailable;
  // it must never look like an all-clear.
  const failedLoad = json(
    "load_dictionary/invalid",
    load_dictionary("pt-BR", new Uint8Array([0xff, 0xfe]), new Uint8Array([0xff, 0xfe])),
  );
  const statusAfterFailedLoad = json(
    "dictionary_status/failed",
    dictionary_status(JSON.stringify({ locale: "pt-BR" })),
  );
  const afterFailedLoad = json(
    "check_paragraph/failed",
    check_paragraph(
      JSON.stringify({
        text: "O autor apresentou a contestaçao.",
        spans: [{ start: 0, end: 33, language: "pt-BR" }],
        spelling: true,
        grammar: false,
        dictionaryGeneration: 0,
      }),
    ),
  );

  const aff = await fetchBytes(`${dictionaryBase}pt_BR.aff`);
  const dic = await fetchBytes(`${dictionaryBase}pt_BR.dic`);
  timings.dictionaryFetchMs = aff.ms + dic.ms;
  timings.dictionaryBytes = { aff: aff.size, dic: dic.size };

  const installStarted = now();
  const loaded = json(
    "load_dictionary",
    load_dictionary("pt-BR", aff.bytes, dic.bytes),
  );
  timings.dictionaryInstallMs = now() - installStarted;

  const statusAfter = json(
    "dictionary_status/after",
    dictionary_status(JSON.stringify({ locale: "pt-BR" })),
  );
  timings.readyMs = now() - started;

  const fixturesResponse = await fetch(FIXTURES_URL, { cache: "no-store" });
  if (!fixturesResponse.ok) {
    throw new Error(`GET ${FIXTURES_URL} -> HTTP ${fixturesResponse.status}`);
  }
  const fixtures = await fixturesResponse.json();
  const fixtureResponses = [];
  const generation = loaded.generation;
  const checkLatencies = [];
  for (const testCase of fixtures.cases) {
    const request = {
      ...testCase.request,
      dictionaryGeneration: generation,
    };
    request.spelling = request.spelling ?? true;
    request.grammar = request.grammar ?? false;
    const caseStarted = now();
    const response = json(testCase.name, check_paragraph(JSON.stringify(request)));
    checkLatencies.push(now() - caseStarted);
    fixtureResponses.push({ name: testCase.name, request, response });
  }

  // Warm check latency: short paragraph and a larger multi-sentence paragraph.
  const shortText = "A saude é um direito.";
  const longText = Array.from(
    { length: 40 },
    (_, index) => `O autor ${index % 2 === 0 ? "apresentou" : "contestou"} a contestaçao número ${index + 1}.`,
  ).join(" ");
  const latency = {};
  for (const [name, text] of [
    ["short", shortText],
    ["long", longText],
  ]) {
    const spans = [{ start: 0, end: text.length, language: "pt-BR" }];
    // Warm up, then measure.
    check_paragraph(
      JSON.stringify({ text, spans, spelling: true, grammar: false, dictionaryGeneration: generation }),
    );
    const samples = [];
    for (let index = 0; index < iterations; index += 1) {
      const sampleStarted = now();
      const response = json(
        `${name}-latency`,
        check_paragraph(
          JSON.stringify({
            text,
            spans,
            spelling: true,
            grammar: false,
            dictionaryGeneration: generation,
          }),
        ),
      );
      if (response.ok !== true) throw new Error(`${name} latency check failed: ${JSON.stringify(response)}`);
      samples.push(now() - sampleStarted);
    }
    latency[name] = { textLength: text.length, ...summarize(samples) };
  }
  latency.fixtureChecks = summarize(checkLatencies);

  const suggestSamples = [];
  let suggestions = null;
  for (let index = 0; index < iterations; index += 1) {
    const sampleStarted = now();
    const response = json(
      "suggest-latency",
      suggest(JSON.stringify({ word: "contestaçao", language: "pt-BR", max: 6 })),
    );
    if (response.ok !== true) throw new Error(`suggest failed: ${JSON.stringify(response)}`);
    if (index === iterations - 1) suggestions = response.suggestions;
    suggestSamples.push(now() - sampleStarted);
  }
  latency.suggestion = summarize(suggestSamples);

  // A post-warm dictionary readiness check, matching the per-generation rule.
  const statusFinal = json(
    "dictionary_status/final",
    dictionary_status(JSON.stringify({ locale: "pt-BR" })),
  );

  timings.totalReadyMs = now() - started;
  return {
    apiVersion,
    engineInfo,
    statusBefore,
    unavailable,
    failedLoad,
    statusAfterFailedLoad,
    afterFailedLoad,
    loaded,
    statusAfter,
    statusFinal,
    suggestions,
    fixtureResponses,
    latency,
    memory: {
      wasmMemoryBytes: exports.memory.buffer.byteLength,
      wasmMemoryPages: exports.memory.buffer.byteLength / 65536,
    },
    timings,
  };
}

async function runProbe({ dictionaryBase }) {
  const started = now();
  const wasm = await fetchBytes(WASM_URL);
  const initStarted = now();
  const exports = await init({ module_or_path: wasm.bytes });
  const initMs = now() - initStarted;
  const aff = await fetchBytes(`${dictionaryBase}pt_BR.aff`);
  const dic = await fetchBytes(`${dictionaryBase}pt_BR.dic`);
  const installStarted = now();
  const loaded = json("load_dictionary", load_dictionary("pt-BR", aff.bytes, dic.bytes));
  const installMs = now() - installStarted;
  const status = json(
    "dictionary_status",
    dictionary_status(JSON.stringify({ locale: "pt-BR" })),
  );
  const text = "A saude é um direito.";
  const checkStarted = now();
  const checked = json(
    "check_paragraph",
    check_paragraph(
      JSON.stringify({
        text,
        spans: [{ start: 0, end: text.length, language: "pt-BR" }],
        spelling: true,
        grammar: false,
        dictionaryGeneration: loaded.generation,
      }),
    ),
  );
  const checkMs = now() - checkStarted;
  return {
    ok:
      loaded.ok === true &&
      status.installed === true &&
      checked.ok === true &&
      (checked.issues?.length ?? 0) === 1,
    installed: status.installed,
    generation: loaded.generation,
    issueCount: checked.issues?.length ?? null,
    wasmBytes: wasm.size,
    dictionaryBytes: aff.size + dic.size,
    memoryBytes: exports.memory.buffer.byteLength,
    totalMs: now() - started,
    initMs,
    installMs,
    checkMs,
  };
}

self.onmessage = async (event) => {
  const message = event.data;
  if (!message || typeof message !== "object") return;
  const { id, type } = message;
  try {
    if (type === "run") {
      const result = await runScenario(message);
      self.postMessage({ type: "result", id, result });
      return;
    }
    if (type === "probe") {
      const result = await runProbe(message);
      self.postMessage({ type: "result", id, result });
      return;
    }
    if (type === "close") {
      self.close();
      return;
    }
    throw new Error(`unknown worker message type ${JSON.stringify(type)}`);
  } catch (error) {
    self.postMessage({
      type: "error",
      id,
      error: {
        name: error?.name ?? "Error",
        message: error?.message ?? String(error),
        stack: error?.stack ?? null,
      },
    });
  }
};
