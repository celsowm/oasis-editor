/**
 * Harness page. It deliberately contains no import of the WASM module: every
 * proofing call happens in a module worker. `__mainThreadWasmCalls` counts any
 * accidental main-thread compilation so the Playwright harness can assert zero.
 */

window.__mainThreadWasmCalls = 0;
for (const name of ["compile", "instantiate", "compileStreaming", "instantiateStreaming"]) {
  const original = WebAssembly[name];
  if (typeof original !== "function") continue;
  WebAssembly[name] = function patched(...args) {
    window.__mainThreadWasmCalls += 1;
    return original.apply(this, args);
  };
}

let nextId = 1;

function startWorker() {
  const worker = new Worker("./proofing-worker.js", { type: "module" });
  return worker;
}

function callWorker(worker, type, payload) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const onMessage = (event) => {
      const message = event.data;
      if (!message || message.id !== id) return;
      worker.removeEventListener("message", onMessage);
      if (message.type === "error") {
        const error = new Error(message.error?.message ?? "worker failed");
        error.name = message.error?.name ?? "Error";
        error.workerStack = message.error?.stack;
        reject(error);
        return;
      }
      resolve(message.result);
    };
    worker.addEventListener("message", onMessage);
    worker.postMessage({ id, type, ...payload });
  });
}

async function closeWorker(worker) {
  try {
    worker.postMessage({ type: "close", id: nextId++ });
  } finally {
    worker.terminate();
  }
}

window.runProofingHarness = async ({ dictionaryBase, editors = 4 }) => {
  const status = document.getElementById("status");
  const setStatus = (text) => {
    if (status) status.textContent = text;
  };

  // Main-thread responsiveness: a 60 Hz tick continues while workers install and
  // check. The longest gap is reported as UI responsiveness evidence.
  let running = true;
  let lastTick = performance.now();
  let uiMaxGapMs = 0;
  let frame = 0;
  const tick = () => {
    const current = performance.now();
    uiMaxGapMs = Math.max(uiMaxGapMs, current - lastTick);
    lastTick = current;
    if (running) frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);

  let single;
  let multi;
  try {
    setStatus("single worker");
    const singleWorker = startWorker();
    single = await callWorker(singleWorker, "run", { dictionaryBase });
    await closeWorker(singleWorker);

    setStatus(`multi-editor (${editors} workers)`);
    const workers = Array.from({ length: editors }, () => startWorker());
    multi = await Promise.all(
      workers.map((worker) => callWorker(worker, "probe", { dictionaryBase })),
    );
    await Promise.all(workers.map(closeWorker));
  } finally {
    running = false;
    cancelAnimationFrame(frame);
  }

  setStatus("done");
  const memory = window.performance?.memory
    ? {
        jsHeapSizeLimit: window.performance.memory.jsHeapSizeLimit,
        totalJSHeapSize: window.performance.memory.totalJSHeapSize,
        usedJSHeapSize: window.performance.memory.usedJSHeapSize,
      }
    : null;

  let crossOriginIsolatedMemory = null;
  if (typeof window.performance?.measureUserAgentSpecificMemory === "function") {
    try {
      crossOriginIsolatedMemory = await window.performance.measureUserAgentSpecificMemory();
    } catch (error) {
      crossOriginIsolatedMemory = { error: String(error) };
    }
  }

  return {
    single,
    multiEditor: {
      editors,
      workers: multi,
      totalWasmMemoryBytes: multi.reduce((sum, entry) => sum + entry.memoryBytes, 0),
      totalTimeMs: multi.reduce((max, entry) => Math.max(max, entry.totalMs), 0),
    },
    mainThreadWasmCalls: window.__mainThreadWasmCalls,
    uiMaxGapMs,
    crossOriginIsolated: window.crossOriginIsolated === true,
    crossOriginIsolatedMemory,
    memory,
    userAgent: navigator.userAgent,
    hardwareConcurrency: navigator.hardwareConcurrency,
  };
};

window.__proofingHarnessReady = true;
