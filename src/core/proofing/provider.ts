import type {
  ProofingCheckRequest,
  ProofingCheckResponse,
  ProofingDictionaryStatusSuccess,
  ProofingEngineInfo,
  ProofingErrorInfo,
  ProofingLoadDictionarySuccess,
  ProofingLocale,
  ProofingResetSessionSuccess,
  ProofingResult,
  ProofingSuggestRequest,
  ProofingSuggestSuccess,
  ProofingWordAction,
  ProofingWordActionSuccess,
} from "./contracts.js";
import {
  createFallbackDictionaryStore,
  createMemoryDictionaryStore,
  type DictionaryStore,
} from "./dictionary-store.js";
import { createIndexedDbDictionaryStore } from "./dictionary-idb-store.js";
import {
  ProofingDictionaryManager,
  type DictionaryDigest,
  type DictionaryFetch,
  type ProofingDictionaryReady,
  type ProofingDictionaryStatus,
} from "./dictionary-manager.js";
import type { ProofingDictionaryManifest } from "./dictionary-manifest.js";
import { ProofingOperationError } from "./errors.js";
import { parseCheckResponse, validateCheckResponse } from "./response.js";
import {
  parseDictionaryStatus,
  parseEngineInfo,
  parseLoadDictionaryResponse,
  parseResetSessionResponse,
  parseSuggestResponse,
  parseWordActionResponse,
} from "./engine-responses.js";
import { canonicalizeLocaleTag, proofingLocaleInfo } from "./locale.js";
import { validateCheckRequest } from "./request.js";
import {
  isProofingWorkerResponse,
  type ProofingWorkerBootConfig,
  type ProofingWorkerFactory,
  type ProofingWorkerLike,
  type ProofingWorkerRequest,
  type ProofingWorkerState,
} from "./worker-protocol.js";

export interface ProofingProviderOptions {
  /** Creates the module worker; never called until the first proofing action. */
  workerFactory: ProofingWorkerFactory;
  /** URLs for the wasm-bindgen glue and compiled module. */
  boot: ProofingWorkerBootConfig;
  /** Host-supplied dictionary manifest. */
  manifest: ProofingDictionaryManifest;
  store?: DictionaryStore;
  indexedDB?: IDBFactory;
  requestTimeoutMs?: number;
  bootTimeoutMs?: number;
  fetch?: DictionaryFetch;
  digest?: DictionaryDigest;
  retry?: { attempts?: number; delayMs?: number; cooldownMs?: number };
  now?: () => number;
  onStatus?: (status: ProofingProviderStatus) => void;
  onStorageError?: (error: unknown) => void;
}

export interface ProofingProviderStatus {
  state: ProofingWorkerState;
  error: ProofingErrorInfo | null;
  engineInfo: ProofingEngineInfo | null;
}

export type ProofingStatusListener = (status: ProofingProviderStatus) => void;

export interface ProofingRequestOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

interface WorkerSession {
  worker: ProofingWorkerLike;
  info: ProofingEngineInfo;
}

type WithoutId<T> = T extends unknown ? Omit<T, "id"> : never;
type ProofingWorkerRequestMessage = WithoutId<ProofingWorkerRequest>;

interface PendingRequest {
  resolve: (payload: string) => void;
  reject: (error: Error) => void;
  cleanup: () => void;
}

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_BOOT_TIMEOUT_MS = 20_000;
const RETRYABLE_CODES = new Set(["worker_crashed", "worker_timeout"]);

function isWorkerLike(value: unknown): value is ProofingWorkerLike {
  if (typeof value !== "object" || value === null) return false;
  const worker = value as Record<string, unknown>;
  return (
    typeof worker.postMessage === "function" &&
    typeof worker.addEventListener === "function" &&
    typeof worker.removeEventListener === "function" &&
    typeof worker.terminate === "function"
  );
}

function asOperationError(
  error: unknown,
  code = "worker_crashed",
): ProofingOperationError {
  if (error instanceof ProofingOperationError) return error;
  return new ProofingOperationError(
    code,
    error instanceof Error ? error.message : String(error),
    { cause: error, retryable: code === "worker_crashed" },
  );
}

function resultError<T>(result: ProofingResult<T>): ProofingOperationError {
  const error = result.ok
    ? { code: "invalid_response", message: "unexpected success" }
    : result.error;
  return new ProofingOperationError(error.code, error.message, {
    retryable: RETRYABLE_CODES.has(error.code),
  });
}

/**
 * Lazy per-editor proofing provider.
 *
 * Construction is side-effect free: no Worker, IndexedDB or fetch is touched
 * until the first `check`, `suggest` or `ensure`. That keeps SSR imports and
 * hosts that only use the document model unaffected. Every engine reply is
 * parsed and validated on the main thread, so a broken worker cannot silently
 * turn into a clean document.
 */
export class ProofingProvider {
  private readonly workerFactory: ProofingWorkerFactory;
  private readonly bootConfig: ProofingWorkerBootConfig;
  private readonly manager: ProofingDictionaryManager;
  private readonly requestTimeoutMs: number;
  private readonly bootTimeoutMs: number;
  private readonly listeners = new Set<ProofingStatusListener>();
  private readonly onStatus?: (status: ProofingProviderStatus) => void;
  private readonly readyLocales = new Map<string, number>();
  private readonly pending = new Map<number, PendingRequest>();
  private worker: ProofingWorkerLike | null = null;
  private workerPromise: Promise<WorkerSession> | null = null;
  private engineInfo: ProofingEngineInfo | null = null;
  private state: ProofingWorkerState = "idle";
  private lastError: ProofingErrorInfo | null = null;
  private generation: number | null = null;
  private detach: (() => void) | null = null;
  private nextRequestId = 1;
  private disposed = false;

  constructor(options: ProofingProviderOptions) {
    this.workerFactory = options.workerFactory;
    this.bootConfig = options.boot;
    this.requestTimeoutMs = options.requestTimeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.bootTimeoutMs = options.bootTimeoutMs ?? DEFAULT_BOOT_TIMEOUT_MS;
    this.onStatus = options.onStatus;

    const store =
      options.store ??
      createFallbackDictionaryStore(
        createIndexedDbDictionaryStore({ factory: options.indexedDB }),
        createMemoryDictionaryStore(),
      );

    this.manager = new ProofingDictionaryManager({
      manifest: options.manifest,
      store,
      installer: {
        loadDictionary: (
          locale,
          aff,
          dic,
          callOptions,
        ): Promise<ProofingLoadDictionarySuccess> =>
          this.loadDictionary(locale, aff, dic, callOptions),
        status: (
          locale,
          callOptions,
        ): Promise<ProofingDictionaryStatusSuccess> =>
          this.dictionaryStatus(locale, callOptions),
      },
      ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
      ...(options.digest === undefined ? {} : { digest: options.digest }),
      ...(options.retry === undefined ? {} : { retry: options.retry }),
      ...(options.now === undefined ? {} : { now: options.now }),
      ...(options.onStorageError === undefined
        ? {}
        : { onStorageError: options.onStorageError }),
      onStatus: (): void => this.emitStatus(),
    });
  }

  /** Current worker state; construction always starts at `idle`. */
  getStatus(): ProofingProviderStatus {
    return {
      state: this.state,
      error: this.lastError,
      engineInfo: this.engineInfo,
    };
  }

  subscribe(listener: ProofingStatusListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getDictionaryStatus(locale: string): ProofingDictionaryStatus {
    return this.manager.getStatus(locale);
  }

  /** Engine generation last observed by this provider. */
  getGeneration(): number | null {
    return this.generation;
  }

  /** Load and install the dictionary for a locale, or use the built-in list. */
  async ensure(
    locale: string,
    options: ProofingRequestOptions & { forceRetry?: boolean } = {},
  ): Promise<ProofingDictionaryReadyLocale> {
    this.assertUsable();
    return this.ensureLocale(locale, options);
  }

  /**
   * Check a validated paragraph.
   *
   * Dictionary installation is best-effort: a failed download still produces an
   * engine `unavailable`/`partial` result instead of throwing or pretending the
   * text is correct. Transport faults (crash, timeout) throw a typed retryable
   * error after one automatic recovery attempt.
   */
  async check(
    request: ProofingCheckRequest,
    options: ProofingRequestOptions = {},
  ): Promise<ProofingCheckResponse> {
    this.assertUsable();
    const validated = validateCheckRequest(request);
    if (!validated.ok) {
      return {
        ok: false,
        protocol: 1,
        error: validated.error,
      };
    }
    const normalized = validated.value;

    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (options.signal?.aborted) {
        throw new ProofingOperationError("request_aborted", "check aborted");
      }
      try {
        await this.ensureRequestDictionaries(normalized, options);
        // Installing the dictionary above advances the engine generation. The
        // controller may have captured the pre-install generation (for example
        // the 0 reported by the startup status probe), so send the current
        // generation instead of letting the engine reject a fresh check as
        // stale.
        if (this.generation !== null) {
          normalized.dictionaryGeneration = this.generation;
        }
        const payload = await this.call(
          { type: "check", request: normalized },
          options,
        );
        const parsed = parseCheckResponse(payload);
        if (!parsed.ok) {
          this.failWorker("invalid_response", parsed.error.message);
          throw resultError(parsed);
        }
        if (!parsed.value.ok) return parsed.value;
        const checked = validateCheckResponse(parsed.value, {
          request: normalized,
          dictionaryGeneration: normalized.dictionaryGeneration,
        });
        if (!checked.ok) {
          this.failWorker("invalid_response", checked.error.message);
          throw resultError(checked);
        }
        this.generation = checked.value.dictionaryGeneration;
        return checked.value;
      } catch (error) {
        lastError = error;
        const operation = asOperationError(error);
        if (attempt === 0 && operation.retryable && !options.signal?.aborted) {
          // A crashed or timed-out worker is recreated on the next iteration;
          // dictionaries are re-confirmed and reinstalled from the verified
          // memory cache.
          this.readyLocales.clear();
          this.generation = null;
          continue;
        }
        throw operation;
      }
    }
    throw asOperationError(lastError);
  }

  async suggest(
    request: ProofingSuggestRequest,
    options: ProofingRequestOptions = {},
  ): Promise<ProofingSuggestSuccess> {
    this.assertUsable();
    const word = request.word?.trim();
    if (!word) {
      throw new ProofingOperationError("invalid_word", "empty word");
    }
    const language = canonicalizeLocaleTag(request.language ?? "");
    if (!language) {
      throw new ProofingOperationError(
        "invalid_language",
        `${String(request.language)} is not a valid locale tag`,
      );
    }
    const normalized: ProofingSuggestRequest = {
      word,
      language,
      ...(request.max === undefined ? {} : { max: request.max }),
    };

    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const info = proofingLocaleInfo(language);
        if (info.supported && info.locale && info.requiresInstalledDictionary) {
          await this.ensureLocale(info.locale, options).catch((error) => {
            if (asOperationError(error).retryable) throw error;
            // Missing dictionary is a normal engine error for suggest.
          });
        }
        const payload = await this.call(
          { type: "suggest", request: normalized },
          options,
        );
        const parsed = parseSuggestResponse(payload, {
          word,
          language,
        });
        if (!parsed.ok) throw resultError(parsed);
        return parsed.value;
      } catch (error) {
        lastError = error;
        const operation = asOperationError(error);
        if (attempt === 0 && operation.retryable && !options.signal?.aborted) {
          this.readyLocales.clear();
          this.generation = null;
          continue;
        }
        throw operation;
      }
    }
    throw asOperationError(lastError);
  }

  async addWord(
    word: string,
    options: ProofingRequestOptions = {},
  ): Promise<ProofingWordActionSuccess> {
    return this.wordAction("add", word, options);
  }

  async removeWord(
    word: string,
    options: ProofingRequestOptions = {},
  ): Promise<ProofingWordActionSuccess> {
    return this.wordAction("remove", word, options);
  }

  async ignoreWord(
    word: string,
    options: ProofingRequestOptions = {},
  ): Promise<ProofingWordActionSuccess> {
    return this.wordAction("ignore", word, options);
  }

  async resetSession(
    options: ProofingRequestOptions = {},
  ): Promise<ProofingResetSessionSuccess> {
    this.assertUsable();
    const payload = await this.call({ type: "reset-session" }, options);
    const parsed = parseResetSessionResponse(payload);
    if (!parsed.ok) throw resultError(parsed);
    this.applyGeneration(parsed.value.generation);
    return parsed.value;
  }

  /** Explicit recovery hook for a UI "retry" action. */
  async restart(): Promise<void> {
    this.assertUsable();
    if (this.worker) {
      this.failWorker("worker_crashed", "worker restarted by request");
    }
    this.readyLocales.clear();
    this.generation = null;
    this.state = "idle";
    this.lastError = null;
    this.emitStatus();
    await this.ensureWorker();
  }

  async clearDictionary(locale: string): Promise<void> {
    this.assertUsable();
    await this.manager.clear(locale);
    this.readyLocales.clear();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.failAll("provider_disposed", "proofing provider was disposed", false);
    this.teardownWorker();
    this.readyLocales.clear();
    this.manager.dispose();
    this.state = "disposed";
    this.lastError = null;
    this.engineInfo = null;
    this.emitStatus();
    this.listeners.clear();
  }

  private assertUsable(): void {
    if (this.disposed) {
      throw new ProofingOperationError(
        "provider_disposed",
        "proofing provider was disposed",
      );
    }
  }

  private async ensureLocale(
    locale: string,
    options: ProofingRequestOptions & { forceRetry?: boolean } = {},
  ): Promise<ProofingDictionaryReadyLocale> {
    const ready = await this.manager.ensure(locale, {
      ...(options.signal === undefined ? {} : { signal: options.signal }),
      ...(options.forceRetry === undefined
        ? {}
        : { forceRetry: options.forceRetry }),
    });
    this.readyLocales.set(ready.locale, ready.generation);
    this.generation = ready.generation;
    return ready;
  }

  private async ensureRequestDictionaries(
    request: ProofingCheckRequest,
    options: ProofingRequestOptions,
  ): Promise<void> {
    const locales = new Set<ProofingLocale>();
    for (const span of request.spans) {
      if (span.skip) continue;
      const info = proofingLocaleInfo(span.language);
      if (info.supported && info.locale && info.requiresInstalledDictionary) {
        locales.add(info.locale);
      }
    }
    for (const locale of locales) {
      if (this.readyLocales.has(locale)) {
        this.generation = this.readyLocales.get(locale) ?? this.generation;
        continue;
      }
      try {
        await this.ensureLocale(locale, options);
      } catch (error) {
        const operation = asOperationError(error);
        if (
          operation.code === "provider_disposed" ||
          operation.code === "request_aborted" ||
          operation.code === "worker_crashed" ||
          operation.code === "worker_timeout"
        ) {
          throw operation;
        }
        // Best effort: the engine will report `unavailable` for this locale.
      }
    }
  }

  private async wordAction(
    action: ProofingWordAction,
    word: string,
    options: ProofingRequestOptions,
  ): Promise<ProofingWordActionSuccess> {
    this.assertUsable();
    const trimmed = word.trim();
    if (!trimmed) {
      throw new ProofingOperationError("invalid_word", "empty word");
    }
    const payload = await this.call(
      action === "add"
        ? { type: "add-word", word: trimmed }
        : action === "remove"
          ? { type: "remove-word", word: trimmed }
          : { type: "ignore-word", word: trimmed },
      options,
    );
    const parsed = parseWordActionResponse(payload, action);
    if (!parsed.ok) throw resultError(parsed);
    this.applyGeneration(parsed.value.generation);
    return parsed.value;
  }

  private applyGeneration(generation: number): void {
    this.generation = generation;
    for (const locale of this.readyLocales.keys()) {
      this.readyLocales.set(locale, generation);
    }
  }

  private async loadDictionary(
    locale: ProofingLocale,
    aff: ArrayBuffer,
    dic: ArrayBuffer,
    options: { signal?: AbortSignal } = {},
  ): Promise<ProofingLoadDictionarySuccess> {
    const payload = await this.call(
      { type: "load-dictionary", locale, aff, dic },
      options,
    );
    const parsed = parseLoadDictionaryResponse(payload);
    if (!parsed.ok) throw resultError(parsed);
    this.generation = parsed.value.generation;
    return parsed.value;
  }

  async dictionaryStatus(
    locale: string,
    options: { signal?: AbortSignal } = {},
  ): Promise<ProofingDictionaryStatusSuccess> {
    this.assertUsable();
    const info = proofingLocaleInfo(locale);
    if (!info.supported || !info.locale) {
      throw new ProofingOperationError(
        "unsupported_language",
        `${info.canonical} is outside the proofing allowlist`,
      );
    }
    const payload = await this.call(
      { type: "dictionary-status", locale: info.locale },
      options,
    );
    const parsed = parseDictionaryStatus(payload, { locale: info.locale });
    if (!parsed.ok) throw resultError(parsed);
    this.generation = parsed.value.generation;
    return parsed.value;
  }

  private async ensureWorker(): Promise<WorkerSession> {
    this.assertUsable();
    if (this.worker && this.engineInfo) {
      return { worker: this.worker, info: this.engineInfo };
    }
    if (!this.workerPromise) {
      this.state = "booting";
      this.lastError = null;
      this.emitStatus();
      this.workerPromise = this.createAndBoot().catch((error: unknown) => {
        this.workerPromise = null;
        this.teardownWorker();
        const operation = asOperationError(error);
        this.state = "error";
        this.lastError = operation.toInfo();
        this.emitStatus();
        throw operation;
      });
    }
    return this.workerPromise;
  }

  private async createAndBoot(): Promise<WorkerSession> {
    const worker = await this.workerFactory();
    if (!isWorkerLike(worker)) {
      throw new ProofingOperationError(
        "worker_crashed",
        "worker factory returned an invalid worker",
      );
    }
    this.worker = worker;
    this.attach(worker);
    try {
      const payload = await this.requestOn(
        worker,
        { type: "boot", config: this.bootConfig },
        { timeoutMs: this.bootTimeoutMs },
      );
      const info = parseEngineInfo(payload);
      if (!info.ok) throw resultError(info);
      this.engineInfo = info.value;
      this.state = "ready";
      this.lastError = null;
      this.emitStatus();
      return { worker, info: info.value };
    } catch (error) {
      throw asOperationError(error, "worker_crashed");
    }
  }

  private attach(worker: ProofingWorkerLike): void {
    const onMessage = (event: MessageEvent<unknown>): void => {
      if (this.worker !== worker) return;
      const data = event.data;
      if (!isProofingWorkerResponse(data)) {
        this.failWorker(
          "invalid_response",
          "worker sent a message that is not a valid protocol response",
        );
        return;
      }
      const pending = this.pending.get(data.id);
      if (!pending) return;
      this.pending.delete(data.id);
      pending.cleanup();
      if (data.type === "failure") {
        pending.reject(
          new ProofingOperationError(data.error.code, data.error.message, {
            retryable: RETRYABLE_CODES.has(data.error.code),
          }),
        );
        return;
      }
      pending.resolve(data.payload);
    };
    const onError = (event: Event): void => {
      if (this.worker !== worker) return;
      const message =
        "message" in event && typeof event.message === "string"
          ? event.message
          : "worker error";
      this.failWorker("worker_crashed", message || "worker error");
    };
    const onMessageError = (): void => {
      if (this.worker !== worker) return;
      this.failWorker(
        "worker_crashed",
        "worker message could not be deserialized",
      );
    };
    worker.addEventListener("message", onMessage);
    worker.addEventListener("error", onError);
    worker.addEventListener("messageerror", onMessageError);
    this.detach = (): void => {
      worker.removeEventListener("message", onMessage);
      worker.removeEventListener("error", onError);
      worker.removeEventListener("messageerror", onMessageError);
    };
  }

  private async call(
    message: ProofingWorkerRequestMessage,
    options: ProofingRequestOptions,
  ): Promise<string> {
    const session = await this.ensureWorker();
    return this.requestOn(session.worker, message, options);
  }

  private requestOn(
    worker: ProofingWorkerLike,
    message: ProofingWorkerRequestMessage,
    options: ProofingRequestOptions,
  ): Promise<string> {
    const timeoutMs = options.timeoutMs ?? this.requestTimeoutMs;
    const id = this.nextRequestId;
    this.nextRequestId += 1;
    const signal = options.signal;

    return new Promise<string>((resolve, reject) => {
      if (signal?.aborted) {
        reject(
          new ProofingOperationError(
            "request_aborted",
            "proofing request aborted",
          ),
        );
        return;
      }
      const timer = setTimeout(() => {
        if (!this.pending.delete(id)) return;
        cleanup();
        reject(
          new ProofingOperationError(
            "worker_timeout",
            `proofing request ${message.type} exceeded ${timeoutMs} ms`,
            { retryable: true },
          ),
        );
        this.failWorker(
          "worker_timeout",
          `worker did not answer ${message.type} within ${timeoutMs} ms`,
        );
      }, timeoutMs);

      const onAbort = (): void => {
        if (!this.pending.delete(id)) return;
        cleanup();
        reject(
          new ProofingOperationError(
            "request_aborted",
            "proofing request aborted",
          ),
        );
      };
      signal?.addEventListener("abort", onAbort, { once: true });

      const cleanup = (): void => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
      };

      const envelope = { id, ...message };

      this.pending.set(id, { resolve, reject, cleanup });
      try {
        worker.postMessage(envelope);
      } catch (error) {
        this.pending.delete(id);
        cleanup();
        reject(asOperationError(error));
      }
    });
  }

  private failWorker(code: string, message: string): void {
    if (!this.worker) {
      this.failAll(code, message, RETRYABLE_CODES.has(code));
      return;
    }
    this.teardownWorker();
    this.readyLocales.clear();
    this.generation = null;
    this.engineInfo = null;
    this.failAll(code, message, RETRYABLE_CODES.has(code));
    this.state = "error";
    this.lastError = { code, message };
    this.emitStatus();
  }

  private failAll(code: string, message: string, retryable: boolean): void {
    for (const [id, pending] of this.pending) {
      this.pending.delete(id);
      pending.cleanup();
      pending.reject(new ProofingOperationError(code, message, { retryable }));
    }
  }

  private teardownWorker(): void {
    const worker = this.worker;
    this.worker = null;
    this.workerPromise = null;
    this.engineInfo = null;
    this.detach?.();
    this.detach = null;
    if (worker) {
      try {
        worker.terminate();
      } catch {
        // Termination is best effort.
      }
    }
  }

  private emitStatus(): void {
    const status = this.getStatus();
    for (const listener of this.listeners) {
      try {
        listener(status);
      } catch {
        // A status listener must not break proofing.
      }
    }
    try {
      this.onStatus?.(status);
    } catch {
      // Ignore listener errors.
    }
  }
}

/** Ready dictionary status with a narrowed locale, re-exported for callers. */
export type ProofingDictionaryReadyLocale = ProofingDictionaryReady;
