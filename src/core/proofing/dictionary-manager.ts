import type {
  ProofingDictionaryStatusSuccess,
  ProofingLoadDictionarySuccess,
  ProofingLocale,
} from "./contracts.js";
import {
  dictionaryCacheKey,
  validateDictionaryManifest,
  type ProofingDictionaryLocaleSpec,
  type ProofingDictionaryManifest,
} from "./dictionary-manifest.js";
import type { DictionaryStore, StoredDictionary } from "./dictionary-store.js";
import { ProofingOperationError } from "./errors.js";
import { proofingLocaleInfo } from "./locale.js";

export type DictionaryLoadPhase = "cache" | "download" | "verify" | "install";

export type DictionarySource = "cache" | "memory" | "download";

export type ProofingDictionaryStatus =
  | { state: "unsupported"; locale: string }
  | { state: "not-installed"; locale: ProofingLocale }
  | { state: "loading"; locale: ProofingLocale; phase: DictionaryLoadPhase }
  | {
      state: "ready";
      locale: ProofingLocale;
      version: string;
      generation: number;
      source: DictionarySource;
      qualified: boolean;
    }
  | {
      state: "error";
      locale: string;
      code: string;
      message: string;
      retryable: boolean;
    };

export type ProofingDictionaryReady = Extract<
  ProofingDictionaryStatus,
  { state: "ready" }
>;

export interface DictionaryInstaller {
  loadDictionary(
    locale: ProofingLocale,
    aff: ArrayBuffer,
    dic: ArrayBuffer,
    options?: { signal?: AbortSignal },
  ): Promise<ProofingLoadDictionarySuccess>;
  status(
    locale: ProofingLocale,
    options?: { signal?: AbortSignal },
  ): Promise<ProofingDictionaryStatusSuccess>;
}

export interface DictionaryFetchResponse {
  ok: boolean;
  status: number;
  statusText?: string;
  arrayBuffer(): Promise<ArrayBuffer>;
}

export type DictionaryFetch = (
  url: string,
  init: { signal?: AbortSignal },
) => Promise<DictionaryFetchResponse>;

export type DictionaryDigest = (bytes: ArrayBuffer) => Promise<string>;

export interface DictionaryManagerOptions {
  manifest: ProofingDictionaryManifest;
  store: DictionaryStore;
  installer: DictionaryInstaller;
  fetch?: DictionaryFetch;
  digest?: DictionaryDigest;
  now?: () => number;
  retry?: { attempts?: number; delayMs?: number; cooldownMs?: number };
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  onStatus?: (status: ProofingDictionaryStatus) => void;
  onStorageError?: (error: unknown) => void;
}

interface CachedBytes {
  aff: ArrayBuffer;
  dic: ArrayBuffer;
  source: DictionarySource;
}

const DEFAULT_RETRY = { attempts: 2, delayMs: 250, cooldownMs: 30_000 };

function defaultDigest(bytes: ArrayBuffer): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    return Promise.reject(
      new ProofingOperationError(
        "dictionary_hash_mismatch",
        "Web Crypto SHA-256 is unavailable",
      ),
    );
  }
  return subtle.digest("SHA-256", bytes).then((hash) => {
    let result = "";
    for (const byte of new Uint8Array(hash)) {
      result += byte.toString(16).padStart(2, "0");
    }
    return result;
  });
}

function defaultFetch(
  url: string,
  init: { signal?: AbortSignal },
): Promise<DictionaryFetchResponse> {
  if (typeof fetch !== "function") {
    return Promise.reject(
      new ProofingOperationError(
        "dictionary_network_error",
        "fetch is unavailable in this environment",
      ),
    );
  }
  return fetch(url, init);
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === "AbortError") ||
    (error instanceof Error && error.name === "AbortError")
  );
}

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(
        new ProofingOperationError(
          "request_aborted",
          "dictionary load aborted",
        ),
      );
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(
        new ProofingOperationError(
          "request_aborted",
          "dictionary load aborted",
        ),
      );
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Lazy dictionary manager. It validates the manifest, reuses a verified cache,
 * downloads and verifies missing bytes, installs them into the worker and only
 * then commits the cache entry. The manager never sends document text to the
 * network and never treats an empty issue list as proof that a dictionary was
 * installed.
 */
export class ProofingDictionaryManager {
  private readonly manifest: ProofingDictionaryManifest;
  private readonly store: DictionaryStore;
  private readonly installer: DictionaryInstaller;
  private readonly fetchBytes: DictionaryFetch;
  private readonly digest: DictionaryDigest;
  private readonly now: () => number;
  private readonly retry: {
    attempts: number;
    delayMs: number;
    cooldownMs: number;
  };
  private readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
  private readonly onStatus?: (status: ProofingDictionaryStatus) => void;
  private readonly onStorageError?: (error: unknown) => void;
  private readonly statuses = new Map<string, ProofingDictionaryStatus>();
  private readonly pending = new Map<
    string,
    Promise<ProofingDictionaryReady>
  >();
  private readonly memory = new Map<string, CachedBytes>();
  private readonly retryAfter = new Map<string, number>();
  private disposed = false;

  constructor(options: DictionaryManagerOptions) {
    const manifest = validateDictionaryManifest(options.manifest);
    if (!manifest.ok) {
      throw new ProofingOperationError(
        manifest.error.code,
        manifest.error.message,
      );
    }
    this.manifest = manifest.value;
    this.store = options.store;
    this.installer = options.installer;
    this.fetchBytes = options.fetch ?? defaultFetch;
    this.digest = options.digest ?? defaultDigest;
    this.now = options.now ?? ((): number => Date.now());
    this.retry = {
      attempts: Math.max(1, options.retry?.attempts ?? DEFAULT_RETRY.attempts),
      delayMs: Math.max(0, options.retry?.delayMs ?? DEFAULT_RETRY.delayMs),
      cooldownMs: Math.max(
        0,
        options.retry?.cooldownMs ?? DEFAULT_RETRY.cooldownMs,
      ),
    };
    this.sleep = options.sleep ?? defaultSleep;
    this.onStatus = options.onStatus;
    this.onStorageError = options.onStorageError;
    for (const locale of Object.keys(this.manifest.locales)) {
      const info = proofingLocaleInfo(locale);
      if (info.supported && info.locale) {
        this.setStatus({ state: "not-installed", locale: info.locale });
      } else {
        this.setStatus({ state: "unsupported", locale: info.canonical });
      }
    }
  }

  getStatus(locale: string): ProofingDictionaryStatus {
    const info = proofingLocaleInfo(locale);
    const key = info.locale ?? info.canonical;
    return (
      this.statuses.get(key) ??
      (info.supported && info.locale
        ? { state: "not-installed", locale: info.locale }
        : { state: "unsupported", locale: info.canonical })
    );
  }

  getManifest(): ProofingDictionaryManifest {
    return this.manifest;
  }

  /**
   * Ensure the locale is installed and ready in the current worker.
   *
   * A previously installed worker is re-confirmed on every call, so a dictionary
   * generation change or a worker restart does not return a stale ready status.
   */
  async ensure(
    locale: string,
    options: { signal?: AbortSignal; forceRetry?: boolean } = {},
  ): Promise<ProofingDictionaryReady> {
    if (this.disposed) {
      throw new ProofingOperationError(
        "provider_disposed",
        "dictionary manager was disposed",
      );
    }
    const info = proofingLocaleInfo(locale);
    if (!info.supported || !info.locale) {
      this.setStatus({ state: "unsupported", locale: info.canonical });
      throw new ProofingOperationError(
        "unsupported_language",
        `${info.canonical} is outside the PF-01 allowlist`,
      );
    }
    const resolved = info.locale;
    const spec = this.manifest.locales[resolved];
    if (!spec && info.requiresInstalledDictionary) {
      const error = new ProofingOperationError(
        "dictionary_not_configured",
        `no dictionary manifest entry for ${resolved}`,
      );
      this.setStatus({
        state: "error",
        locale: resolved,
        code: error.code,
        message: error.message,
        retryable: false,
      });
      throw error;
    }

    const existing = this.pending.get(resolved);
    if (existing) return existing;

    // Bounded automatic recovery: a retryable failure waits out a cooldown
    // instead of hammering the network on every keystroke; a non-retryable
    // failure (hash/size mismatch) is not retried automatically at all.
    const retryAt = this.retryAfter.get(resolved);
    const status = this.statuses.get(resolved);
    if (
      !options.forceRetry &&
      retryAt !== undefined &&
      status?.state === "error" &&
      this.now() < retryAt
    ) {
      throw new ProofingOperationError(status.code, status.message, {
        retryable: status.retryable,
      });
    }

    const promise = this.loadLocale(resolved, spec, options.signal).finally(
      () => {
        this.pending.delete(resolved);
      },
    );
    this.pending.set(resolved, promise);
    return promise;
  }

  async clear(locale: string): Promise<void> {
    const info = proofingLocaleInfo(locale);
    if (!info.supported || !info.locale) return;
    const spec = this.manifest.locales[info.locale];
    if (spec) {
      const key = dictionaryCacheKey(info.locale, spec);
      this.memory.delete(key);
      try {
        await this.store.delete(key);
      } catch (error) {
        this.onStorageError?.(error);
      }
    }
    this.retryAfter.delete(info.locale);
    this.setStatus({ state: "not-installed", locale: info.locale });
  }

  dispose(): void {
    this.disposed = true;
    this.memory.clear();
    this.pending.clear();
    this.store.close?.();
  }

  private setStatus(status: ProofingDictionaryStatus): void {
    this.statuses.set(status.locale, status);
    this.onStatus?.(status);
  }

  private async loadLocale(
    locale: ProofingLocale,
    spec: ProofingDictionaryLocaleSpec | undefined,
    signal?: AbortSignal,
  ): Promise<ProofingDictionaryReady> {
    try {
      this.throwIfAborted(signal);
      // Re-confirm before trusting cached state: add/ignore/reset change the
      // generation and a worker restart clears the in-memory dictionary.
      try {
        const current = await this.installer.status(locale, { signal });
        if (current.installed) {
          this.retryAfter.delete(locale);
          return this.commitReady(
            locale,
            spec,
            current.generation,
            spec
              ? (this.memory.get(dictionaryCacheKey(locale, spec))?.source ??
                  "cache")
              : "memory",
            current.qualified,
          );
        }
        if (!spec) {
          throw new ProofingOperationError(
            "dictionary_unavailable",
            `${locale} does not report an installed built-in word list`,
          );
        }
      } catch (error) {
        if (this.isAbort(error)) throw this.abortError();
        if (!spec) throw error;
        // A crashed worker is recoverable: the provider restarts on load.
      }

      if (!spec) {
        throw new ProofingOperationError(
          "dictionary_not_configured",
          `no dictionary manifest entry for ${locale}`,
        );
      }

      const key = dictionaryCacheKey(locale, spec);
      let bytes = await this.readCache(key, locale, spec);
      if (!bytes) {
        this.throwIfAborted(signal);
        this.setStatus({ state: "loading", locale, phase: "download" });
        const [aff, dic] = await Promise.all([
          this.fetchVerified(spec.files.aff, signal),
          this.fetchVerified(spec.files.dic, signal),
        ]);
        bytes = { aff, dic, source: "download" };
      }

      this.throwIfAborted(signal);
      this.setStatus({ state: "loading", locale, phase: "install" });
      const installed = await this.installer.loadDictionary(
        locale,
        bytes.aff,
        bytes.dic,
        { signal },
      );
      if (!installed.installed) {
        throw new ProofingOperationError(
          "dictionary_install_failed",
          "loadDictionary returned installed=false",
        );
      }
      const confirmed = await this.installer.status(locale, { signal });
      if (
        !confirmed.installed ||
        confirmed.generation !== installed.generation
      ) {
        throw new ProofingOperationError(
          "dictionary_install_failed",
          "dictionary readiness was not confirmed after install",
        );
      }

      // Commit only after the engine accepted and confirmed the exact bytes.
      this.memory.set(key, bytes);
      await this.writeCache(key, locale, spec, bytes);
      return this.commitReady(
        locale,
        spec,
        installed.generation,
        bytes.source,
        installed.qualified && confirmed.qualified,
      );
    } catch (error) {
      if (this.isAbort(error)) throw this.abortError();
      const operation =
        error instanceof ProofingOperationError
          ? error
          : new ProofingOperationError(
              "dictionary_install_failed",
              error instanceof Error ? error.message : String(error),
              { cause: error },
            );
      this.retryAfter.set(
        locale,
        this.now() +
          (operation.retryable
            ? this.retry.cooldownMs
            : Number.POSITIVE_INFINITY),
      );
      this.setStatus({
        state: "error",
        locale,
        code: operation.code,
        message: operation.message,
        retryable: operation.retryable,
      });
      throw operation;
    }
  }

  private commitReady(
    locale: ProofingLocale,
    spec: ProofingDictionaryLocaleSpec | undefined,
    generation: number,
    source: DictionarySource,
    qualified: boolean,
  ): ProofingDictionaryReady {
    const status: ProofingDictionaryReady = {
      state: "ready",
      locale,
      version: spec?.version ?? "built-in",
      generation,
      source,
      qualified,
    };
    this.setStatus(status);
    return status;
  }

  private async readCache(
    key: string,
    locale: ProofingLocale,
    spec: ProofingDictionaryLocaleSpec,
  ): Promise<CachedBytes | null> {
    const memory = this.memory.get(key);
    if (memory) {
      this.setStatus({ state: "loading", locale, phase: "verify" });
      try {
        await this.verifyPair(memory.aff, memory.dic, spec);
        return memory;
      } catch {
        this.memory.delete(key);
      }
    }

    this.setStatus({ state: "loading", locale, phase: "cache" });
    let stored: StoredDictionary | null = null;
    try {
      stored = await this.store.get(key);
    } catch (error) {
      this.onStorageError?.(error);
      return null;
    }
    if (!stored) return null;
    if (
      stored.locale !== spec.bcp47 ||
      stored.version !== spec.version ||
      stored.affSha256 !== spec.files.aff.sha256 ||
      stored.dicSha256 !== spec.files.dic.sha256
    ) {
      await this.deleteCorrupt(key);
      return null;
    }
    this.setStatus({ state: "loading", locale, phase: "verify" });
    try {
      await this.verifyPair(stored.aff, stored.dic, spec);
    } catch {
      await this.deleteCorrupt(key);
      return null;
    }
    const bytes: CachedBytes = {
      aff: stored.aff,
      dic: stored.dic,
      source: "cache",
    };
    this.memory.set(key, bytes);
    return bytes;
  }

  private async deleteCorrupt(key: string): Promise<void> {
    try {
      await this.store.delete(key);
    } catch (error) {
      this.onStorageError?.(error);
    }
  }

  private async writeCache(
    key: string,
    locale: ProofingLocale,
    spec: ProofingDictionaryLocaleSpec,
    bytes: CachedBytes,
  ): Promise<void> {
    try {
      await this.store.put({
        key,
        locale,
        version: spec.version,
        affSha256: spec.files.aff.sha256,
        dicSha256: spec.files.dic.sha256,
        aff: bytes.aff,
        dic: bytes.dic,
        storedAt: this.now(),
      });
    } catch (error) {
      this.onStorageError?.(error);
    }
  }

  private async verifyPair(
    aff: ArrayBuffer,
    dic: ArrayBuffer,
    spec: ProofingDictionaryLocaleSpec,
  ): Promise<void> {
    await this.verifyFile(aff, spec.files.aff, "aff");
    await this.verifyFile(dic, spec.files.dic, "dic");
  }

  private async verifyFile(
    bytes: ArrayBuffer,
    file: { bytes: number; sha256: string },
    label: string,
  ): Promise<void> {
    if (bytes.byteLength !== file.bytes) {
      throw new ProofingOperationError(
        "dictionary_size_mismatch",
        `${label} is ${bytes.byteLength} bytes; expected ${file.bytes}`,
      );
    }
    const actual = await this.digest(bytes);
    if (actual.toLowerCase() !== file.sha256.toLowerCase()) {
      throw new ProofingOperationError(
        "dictionary_hash_mismatch",
        `${label} SHA-256 is ${actual}; expected ${file.sha256}`,
      );
    }
  }

  private async fetchVerified(
    file: { url: string; bytes: number; sha256: string },
    signal: AbortSignal | undefined,
    label = "dictionary",
  ): Promise<ArrayBuffer> {
    const attempts = this.retry.attempts;
    let lastError: unknown;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      this.throwIfAborted(signal);
      try {
        const response = await this.fetchBytes(file.url, { signal });
        if (!response.ok) {
          const retryable = response.status >= 500 || response.status === 429;
          const error = new ProofingOperationError(
            response.status === 404
              ? "dictionary_not_found"
              : "dictionary_network_error",
            `${label} request failed with HTTP ${response.status}`,
            { retryable },
          );
          if (!retryable || attempt + 1 >= attempts) throw error;
          lastError = error;
        } else {
          const bytes = await response.arrayBuffer();
          // A hash/size mismatch is not transient; retrying the same URL would
          // only repeat the failure.
          await this.verifyFile(bytes, file, label);
          return bytes;
        }
      } catch (error) {
        if (this.isAbort(error)) throw this.abortError();
        lastError = error;
        if (error instanceof ProofingOperationError && !error.retryable) {
          throw error;
        }
        if (attempt + 1 >= attempts) break;
      }
      this.throwIfAborted(signal);
      await this.sleep(this.retry.delayMs * (attempt + 1), signal);
    }
    if (lastError instanceof ProofingOperationError) throw lastError;
    throw new ProofingOperationError(
      "dictionary_network_error",
      lastError instanceof Error
        ? lastError.message
        : `failed to fetch ${file.url}`,
      { cause: lastError, retryable: true },
    );
  }

  private throwIfAborted(signal?: AbortSignal): void {
    if (signal?.aborted) throw this.abortError();
  }

  private abortError(): ProofingOperationError {
    return new ProofingOperationError(
      "request_aborted",
      "dictionary load aborted",
    );
  }

  private isAbort(error: unknown): boolean {
    return isAbortError(error);
  }
}
