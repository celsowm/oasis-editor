/**
 * PF-03 proofing worker entry point.
 *
 * One worker owns one WASM instance and one installed dictionary. It is created
 * lazily by the provider, never imported by the editor's main thread and never
 * receives a document model: only validated text and UTF-16 offsets cross the
 * boundary. The WASM glue/binary URLs arrive in the boot message so the same
 * worker supports Vite, a Pages subpath, a self-hosted directory or a UMD host
 * that supplies explicit asset URLs.
 */
import {
  handleEngineRequest,
  type ProofingWasmEngine,
} from "./worker-handler.js";
import {
  isProofingWorkerRequest,
  workerFailure,
  workerSuccess,
  type ProofingWorkerBootConfig,
  type ProofingWorkerResponse,
} from "./worker-protocol.js";

interface WasmModule extends ProofingWasmEngine {
  default(input?: {
    module_or_path?: BufferSource;
  }): Promise<{ memory: WebAssembly.Memory }>;
  init_panic_hook?: () => void;
}

interface WorkerScope {
  addEventListener(
    type: "message",
    listener: (event: MessageEvent<unknown>) => void,
  ): void;
  postMessage(message: unknown): void;
  close(): void;
  location: { href: string };
}

const scope = globalThis as unknown as WorkerScope;

let engine: ProofingWasmEngine | null = null;
let booting: Promise<ProofingWasmEngine> | null = null;

function resolveAssetUrl(value: string, label: string): string {
  let url: URL;
  try {
    url = new URL(value, scope.location.href);
  } catch {
    throw new Error(`${label} is not a valid URL: ${value}`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`${label} must use http(s): ${url.href}`);
  }
  return url.href;
}

async function fetchWasmBinary(url: string): Promise<Uint8Array> {
  const response = await fetch(url, { cache: "force-cache" });
  if (!response.ok) {
    throw new Error(`GET ${url} -> HTTP ${response.status}`);
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength === 0) throw new Error(`${url} is empty`);
  return bytes;
}

async function boot(
  config: ProofingWorkerBootConfig,
): Promise<ProofingWasmEngine> {
  if (engine) return engine;
  if (booting) return booting;
  booting = (async (): Promise<ProofingWasmEngine> => {
    if (!config || typeof config !== "object") {
      throw new Error("boot needs a config object");
    }
    const moduleUrl = resolveAssetUrl(config.wasmModuleUrl, "wasmModuleUrl");
    const binaryUrl = resolveAssetUrl(config.wasmBinaryUrl, "wasmBinaryUrl");
    const bytes = await fetchWasmBinary(binaryUrl);
    // The URL is host configuration, not document content. Keeping it dynamic
    // avoids a build-time dependency on the gitignored `rust/proofing/pkg`
    // directory while still allowing Vite to hash the worker chunk itself.
    const module = (await import(
      /* @vite-ignore */ moduleUrl
    )) as unknown as WasmModule;
    if (typeof module.default !== "function") {
      throw new Error(`${moduleUrl} has no wasm-bindgen default init export`);
    }
    // Keep the WebAssembly.Memory alive through the module instance; reading it
    // also confirms the glue initialised a real module rather than a stub.
    const initialized = await module.default({
      module_or_path: bytes.buffer as ArrayBuffer,
    });
    if (!initialized.memory)
      throw new Error("wasm-bindgen init returned no memory");
    module.init_panic_hook?.();
    engine = module;
    return module;
  })();
  try {
    return await booting;
  } catch (error) {
    booting = null;
    throw error;
  }
}

async function handleMessage(
  message: unknown,
): Promise<ProofingWorkerResponse | null> {
  if (!isProofingWorkerRequest(message)) return null;
  const { id } = message;

  if (message.type === "dispose") {
    engine = null;
    scope.postMessage(
      workerSuccess(id, JSON.stringify({ ok: true, protocol: 1 })),
    );
    scope.close();
    return null;
  }

  if (message.type === "boot") {
    try {
      const loaded = await boot(message.config);
      return workerSuccess(id, loaded.engine_info());
    } catch (error) {
      return workerFailure(
        id,
        "worker_crashed",
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  if (!engine) {
    return workerFailure(
      id,
      "invalid_request",
      "worker is not booted; send boot before any engine call",
    );
  }
  return handleEngineRequest(engine, message);
}

scope.addEventListener("message", (event) => {
  void handleMessage(event.data).then((response) => {
    if (response) scope.postMessage(response);
  });
});
