/**
 * PF-03 browser harness: drives the production ESM bundle (`dist/oasis-editor.js`)
 * through the public `Proofing` namespace against the real WASM artifact and the
 * pinned VERO dictionary served from the repository cache.
 *
 *   ?phase=full     — boot, check, suggest, lexicon, cache reuse, disposal
 *   ?phase=missing  — fresh context, dictionary host unreachable: must degrade
 *                     to `unavailable`, never throw and never show a clean pass
 *
 * Nothing about the document text is allowed to reach the network: the harness
 * records every fetch URL and asserts none of them contains the test string.
 */

const TEXT = "O autor apresentou a contestaçao.";
const DICT_BASE = "/rust/proofing/.cache/dictionaries/pt-BR/";
const BOOT = {
  wasmModuleUrl: "/rust/proofing/pkg/oasis_proofing_wasm.js",
  wasmBinaryUrl: "/rust/proofing/pkg/oasis_proofing_wasm_bg.wasm",
};

const requests = [];
const originalFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : String(input?.url ?? input);
  requests.push({
    url,
    body: typeof init?.body === "string" ? init.body : null,
  });
  return originalFetch(input, init);
};

const status = document.getElementById("status");
const setStatus = (text) => {
  status.textContent = text;
};

function requestFor(text) {
  return {
    text,
    spans: [{ start: 0, end: text.length, language: "pt-BR", skip: false }],
    spelling: true,
    grammar: false,
    suggestions: true,
  };
}

function summarize(check) {
  return {
    ok: check.ok,
    status: check.ok ? check.status : undefined,
    issueCount: check.ok ? check.issues.length : null,
    issue: check.ok && check.issues.length ? check.issues[0] : null,
    generation: check.ok ? check.dictionaryGeneration : null,
  };
}

async function importBundle() {
  const started = performance.now();
  const { Proofing } = await import("/dist/oasis-editor.js");
  return { Proofing, bundleLoadMs: performance.now() - started };
}

async function runFull() {
  setStatus("loading bundle");
  const { Proofing, bundleLoadMs } = await importBundle();

  const providerStates = [];
  const provider = Proofing.createProofingProvider({
    boot: BOOT,
    dictionaryBaseUrl: DICT_BASE,
    onStatus: (state) => providerStates.push(state.state),
  });

  const coldStarted = performance.now();
  const first = await provider.check(requestFor(TEXT));
  const coldCheckMs = performance.now() - coldStarted;

  const suggestion = await provider.suggest({
    word: "contestaçao",
    language: "pt-BR",
  });

  const added = await provider.addWord("contestaçao");
  const afterAdd = await provider.check(requestFor(TEXT));
  const removed = await provider.removeWord("contestaçao");
  const afterRemove = await provider.check(requestFor(TEXT));
  provider.dispose();

  const cachedFetchesBefore = requests.filter((entry) =>
    entry.url.includes("pt_BR"),
  ).length;
  const warm = Proofing.createProofingProvider({
    boot: BOOT,
    dictionaryBaseUrl: DICT_BASE,
  });
  const warmStarted = performance.now();
  const warmCheck = await warm.check(requestFor(TEXT));
  const warmCheckMs = performance.now() - warmStarted;
  warm.dispose();
  const cachedFetchesAfter = requests.filter((entry) =>
    entry.url.includes("pt_BR"),
  ).length;

  setStatus("done");
  return {
    phase: "full",
    bundleLoadMs,
    coldCheckMs,
    warmCheckMs,
    first: summarize(first),
    suggestions: suggestion.suggestions,
    generationAfterAdd: added.generation,
    afterAdd: summarize(afterAdd),
    generationAfterRemove: removed.generation,
    afterRemove: summarize(afterRemove),
    warm: summarize(warmCheck),
    cacheFetchesAdded: cachedFetchesAfter - cachedFetchesBefore,
    providerStates,
    requests,
  };
}

async function runMissing() {
  setStatus("missing dictionary");
  const { Proofing, bundleLoadMs } = await importBundle();
  const provider = Proofing.createProofingProvider({
    boot: BOOT,
    dictionaryBaseUrl: "/proofing-missing-dictionary/",
  });
  const missing = await provider.check(requestFor(TEXT));
  provider.dispose();
  setStatus("done");
  return {
    phase: "missing",
    bundleLoadMs,
    unavailable: summarize(missing),
    requests,
  };
}

const phase = new URL(window.location.href).searchParams.get("phase") ?? "full";
window.__proofingProviderTest = {
  run: phase === "missing" ? runMissing : runFull,
};
window.__proofingProviderReady = true;
