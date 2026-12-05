import { describe, expect, it, vi } from "vitest";
import {
  ProofingDictionaryManager,
  ProofingOperationError,
  validateDictionaryManifest,
  type DictionaryInstaller,
  type DictionaryStore,
  type ProofingDictionaryLocaleSpec,
  type ProofingDictionaryManifest,
  type ProofingDictionaryStatusSuccess,
  type ProofingLoadDictionarySuccess,
  type StoredDictionary,
} from "@/core/proofing/index.js";

const AFF = new Uint8Array([1, 2, 3, 4]);
const DIC = new Uint8Array([5, 6, 7, 8]);
const GOOD_HASH = "a".repeat(64);
const BAD_HASH = "b".repeat(64);

function spec(
  overrides: Partial<ProofingDictionaryLocaleSpec> = {},
): ProofingDictionaryLocaleSpec {
  return {
    bcp47: "pt-BR",
    version: "test-1",
    files: {
      aff: { url: "/dict/pt_BR.aff", bytes: AFF.byteLength, sha256: GOOD_HASH },
      dic: { url: "/dict/pt_BR.dic", bytes: DIC.byteLength, sha256: GOOD_HASH },
    },
    ...overrides,
  };
}

function manifest(
  locales: Record<string, ProofingDictionaryLocaleSpec> = { "pt-BR": spec() },
): ProofingDictionaryManifest {
  return { schemaVersion: 1, locales };
}

function status(
  installed: boolean,
  generation: number,
  locale = "pt-BR",
): ProofingDictionaryStatusSuccess {
  return {
    ok: true,
    protocol: 1,
    locale: locale as ProofingDictionaryStatusSuccess["locale"],
    qualified: true,
    installed,
    generation,
    dictionary: installed ? "pt_BR" : null,
    spelling: installed ? "checked" : "unavailable",
    grammar: "checked",
  };
}

interface FakeInstaller extends DictionaryInstaller {
  statusCalls: number;
  loadCalls: number;
  installGeneration: number;
  confirmDelta: number;
  loadAff: ArrayBuffer | null;
  loadDic: ArrayBuffer | null;
}

function createInstaller(
  overrides: {
    initiallyInstalled?: boolean;
    installGeneration?: number;
    confirmDelta?: number;
    loadError?: Error;
  } = {},
): FakeInstaller {
  const installer: FakeInstaller = {
    statusCalls: 0,
    loadCalls: 0,
    installGeneration: overrides.installGeneration ?? 7,
    confirmDelta: overrides.confirmDelta ?? 0,
    loadAff: null,
    loadDic: null,
    async status(locale) {
      installer.statusCalls += 1;
      const installed =
        (overrides.initiallyInstalled ?? false) || installer.loadCalls > 0;
      return status(
        installed,
        installed ? installer.installGeneration + installer.confirmDelta : 0,
        locale,
      );
    },
    async loadDictionary(
      locale,
      aff,
      dic,
    ): Promise<ProofingLoadDictionarySuccess> {
      installer.loadCalls += 1;
      installer.loadAff = aff;
      installer.loadDic = dic;
      if (overrides.loadError) throw overrides.loadError;
      return {
        ok: true,
        protocol: 1,
        locale,
        installed: true,
        dictionary: "pt_BR",
        generation: installer.installGeneration,
        spelling: "checked",
        grammar: "checked",
        qualified: true,
      };
    },
  };
  // Narrow the installer's status locale type for the interface.
  return installer;
}

interface FakeStore extends DictionaryStore {
  entries: Map<string, StoredDictionary>;
  puts: number;
  deletes: number;
  gets: number;
}

function createStore(entries: StoredDictionary[] = []): FakeStore {
  const store: FakeStore = {
    entries: new Map(entries.map((entry) => [entry.key, entry])),
    puts: 0,
    gets: 0,
    deletes: 0,
    async get(key) {
      store.gets += 1;
      return store.entries.get(key) ?? null;
    },
    async put(entry) {
      store.puts += 1;
      store.entries.set(entry.key, entry);
    },
    async delete(key) {
      store.deletes += 1;
      store.entries.delete(key);
    },
  };
  return store;
}

function storedEntry(pack = spec()): StoredDictionary {
  return {
    key: `pt-BR:${pack.version}:${pack.files.aff.sha256.slice(0, 16)}-${pack.files.dic.sha256.slice(0, 16)}`,
    locale: pack.bcp47,
    version: pack.version,
    affSha256: pack.files.aff.sha256,
    dicSha256: pack.files.dic.sha256,
    aff: AFF.slice(0).buffer,
    dic: DIC.slice(0).buffer,
    storedAt: 1,
  };
}

function createManager(
  options: {
    installer?: FakeInstaller;
    store?: FakeStore;
    fetch?: (url: string) => Promise<{
      ok: boolean;
      status: number;
      arrayBuffer(): Promise<ArrayBuffer>;
    }>;
    digest?: (bytes: ArrayBuffer) => Promise<string>;
    onStatus?: (status: unknown) => void;
    onStorageError?: (error: unknown) => void;
    retry?: { attempts?: number; delayMs?: number; cooldownMs?: number };
    manifestLocales?: Record<string, ProofingDictionaryLocaleSpec>;
  } = {},
) {
  const installer = options.installer ?? createInstaller();
  const store = options.store ?? createStore();
  const fetch =
    options.fetch ??
    (async (url: string) => ({
      ok: true,
      status: 200,
      async arrayBuffer() {
        return (url.endsWith(".aff") ? AFF : DIC).slice(0).buffer;
      },
    }));
  const manager = new ProofingDictionaryManager({
    manifest: manifest(options.manifestLocales),
    store,
    installer,
    fetch,
    digest: options.digest ?? (async () => GOOD_HASH),
    retry: options.retry ?? { attempts: 2, delayMs: 0, cooldownMs: 60_000 },
    ...(options.onStatus === undefined ? {} : { onStatus: options.onStatus }),
    ...(options.onStorageError === undefined
      ? {}
      : { onStorageError: options.onStorageError }),
  });
  return { manager, installer, store };
}

describe("dictionary manifest validation", () => {
  it("accepts a well-formed manifest and canonicalizes nothing implicitly", () => {
    const result = validateDictionaryManifest(manifest());
    expect(result.ok).toBe(true);
  });

  it("rejects malformed schemas, files and duplicate canonical locales", () => {
    const cases: unknown[] = [
      null,
      {},
      { schemaVersion: 2, locales: {} },
      { schemaVersion: 1, locales: {} },
      manifest({ "pt-BR": spec({ bcp47: "pt-br" }) }),
      manifest({ "pt-BR": spec(), "pt-br": spec() }),
      manifest({
        "pt-BR": {
          ...spec(),
          files: {
            aff: { url: "javascript:alert(1)", bytes: 4, sha256: GOOD_HASH },
            dic: spec().files.dic,
          },
        },
      }),
      manifest({
        "pt-BR": {
          ...spec(),
          files: {
            aff: { url: "/a.aff", bytes: 4, sha256: "aa" },
            dic: spec().files.dic,
          },
        },
      }),
    ];
    for (const candidate of cases) {
      expect(validateDictionaryManifest(candidate).ok).toBe(false);
    }
  });
});

describe("dictionary manager", () => {
  it("installs downloaded bytes, confirms readiness, then commits the cache", async () => {
    const updates: string[] = [];
    const { manager, installer, store } = createManager({
      onStatus: (value) => updates.push((value as { state: string }).state),
    });
    const ready = await manager.ensure("pt-br");
    expect(ready).toMatchObject({
      state: "ready",
      locale: "pt-BR",
      generation: 7,
      source: "download",
      qualified: true,
    });
    expect(installer.loadCalls).toBe(1);
    expect(store.puts).toBe(1);
    expect(updates).toContain("loading");
    expect(updates.at(-1)).toBe("ready");
  });

  it("reuses a verified cache entry without fetching", async () => {
    const entry = storedEntry();
    const store = createStore([entry]);
    const fetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      async arrayBuffer() {
        return AFF.slice(0).buffer;
      },
    }));
    const { manager, installer } = createManager({ store, fetch });
    const ready = await manager.ensure("pt-BR");
    expect(ready).toMatchObject({ source: "cache", generation: 7 });
    expect(fetch).not.toHaveBeenCalled();
    expect(installer.loadCalls).toBe(1);
    expect(store.puts).toBe(1);
  });

  it("discards a corrupt cache entry and downloads instead", async () => {
    const entry = storedEntry();
    const store = createStore([entry]);
    const fetch = vi.fn(async (url: string) => ({
      ok: true,
      status: 200,
      async arrayBuffer() {
        return (url.endsWith(".aff") ? AFF : DIC).slice(0).buffer;
      },
    }));
    let digestCalls = 0;
    const { manager } = createManager({
      store,
      fetch,
      digest: async () => {
        digestCalls += 1;
        return digestCalls === 1 ? BAD_HASH : GOOD_HASH;
      },
    });
    const ready = await manager.ensure("pt-BR");
    expect(ready.state).toBe("ready");
    expect(store.deletes).toBe(1);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("trusts an already-installed worker without loading or fetching", async () => {
    const installer = createInstaller({ initiallyInstalled: true });
    const fetch = vi.fn();
    const { manager, store } = createManager({ installer, fetch });
    const ready = await manager.ensure("pt-BR");
    expect(ready).toMatchObject({
      state: "ready",
      source: "cache",
      generation: 7,
    });
    expect(installer.loadCalls).toBe(0);
    expect(fetch).not.toHaveBeenCalled();
    expect(store.puts).toBe(0);
  });

  it("retries a transient 500 response per file", async () => {
    const attempts = new Map<string, number>();
    const fetch = vi.fn(async (url: string) => {
      const attempt = (attempts.get(url) ?? 0) + 1;
      attempts.set(url, attempt);
      if (attempt === 1) {
        return {
          ok: false,
          status: 500,
          async arrayBuffer() {
            return new ArrayBuffer(0);
          },
        };
      }
      return {
        ok: true,
        status: 200,
        async arrayBuffer() {
          return (url.endsWith(".aff") ? AFF : DIC).slice(0).buffer;
        },
      };
    });
    const { manager } = createManager({ fetch });
    await manager.ensure("pt-BR");
    expect(fetch).toHaveBeenCalledTimes(4);
    expect([...attempts.values()]).toEqual([2, 2]);
  });

  it("does not retry a 404, a hash mismatch or a size mismatch", async () => {
    const notFound = vi.fn(async () => ({
      ok: false,
      status: 404,
      async arrayBuffer() {
        return new ArrayBuffer(0);
      },
    }));
    const a = createManager({ fetch: notFound });
    await expect(a.manager.ensure("pt-BR")).rejects.toMatchObject({
      code: "dictionary_not_found",
    });
    expect(notFound).toHaveBeenCalledTimes(2);

    const wrongHash = createManager({ digest: async () => BAD_HASH });
    await expect(wrongHash.manager.ensure("pt-BR")).rejects.toMatchObject({
      code: "dictionary_hash_mismatch",
    });
    expect(wrongHash.store.puts).toBe(0);

    const wrongSize = createManager({
      fetch: async () => ({
        ok: true,
        status: 200,
        async arrayBuffer() {
          return new ArrayBuffer(1);
        },
      }),
    });
    await expect(wrongSize.manager.ensure("pt-BR")).rejects.toMatchObject({
      code: "dictionary_size_mismatch",
    });
  });

  it("fails when readiness is not confirmed after install", async () => {
    const installer = createInstaller({ confirmDelta: -1 });
    const { manager, store } = createManager({ installer });
    await expect(manager.ensure("pt-BR")).rejects.toMatchObject({
      code: "dictionary_install_failed",
    });
    expect(store.puts).toBe(0);
  });

  it("backs off after a retryable failure until forceRetry or the cooldown", async () => {
    const fetch = vi.fn(async () => {
      throw new Error("offline");
    });
    const { manager } = createManager({
      fetch,
      retry: { attempts: 1, delayMs: 0, cooldownMs: 1_000 },
    });
    await expect(manager.ensure("pt-BR")).rejects.toMatchObject({
      code: "dictionary_network_error",
    });
    const calls = fetch.mock.calls.length;
    await expect(manager.ensure("pt-BR")).rejects.toMatchObject({
      code: "dictionary_network_error",
    });
    expect(fetch).toHaveBeenCalledTimes(calls);

    await expect(
      manager.ensure("pt-BR", { forceRetry: true }),
    ).rejects.toMatchObject({ code: "dictionary_network_error" });
    expect(fetch.mock.calls.length).toBeGreaterThan(calls);
  });

  it("uses the built-in list for en-US without a manifest entry", async () => {
    const installer = createInstaller({
      initiallyInstalled: true,
      installGeneration: 3,
    });
    const { manager } = createManager({ installer });
    const ready = await manager.ensure("en-US");
    expect(ready).toMatchObject({
      state: "ready",
      locale: "en-US",
      version: "built-in",
      generation: 3,
      source: "memory",
    });
    expect(installer.loadCalls).toBe(0);
  });

  it("reports unsupported locales and non-retryable storage failures", async () => {
    const storageError = new Error("quota");
    const { manager } = createManager({ onStorageError: () => undefined });
    await expect(manager.ensure("pt-PT")).rejects.toMatchObject({
      code: "unsupported_language",
    });
    expect(manager.getStatus("pt-PT")).toMatchObject({ state: "unsupported" });

    const store = createStore();
    store.put = async () => {
      throw storageError;
    };
    const { manager: second } = createManager({ store });
    await expect(second.ensure("pt-BR")).resolves.toMatchObject({
      state: "ready",
    });
  });

  it("rejects operations after disposal", async () => {
    const { manager } = createManager();
    manager.dispose();
    await expect(manager.ensure("pt-BR")).rejects.toBeInstanceOf(
      ProofingOperationError,
    );
  });
});
