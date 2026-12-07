import { describe, expect, it, vi } from "vitest";
import {
  ProofingOperationError,
  ProofingProvider,
  createMemoryDictionaryStore,
  createPtBrDictionaryManifest,
  type ProofingCheckRequest,
  type ProofingDictionaryManifest,
  type ProofingWorkerLike,
  type ProofingWorkerRequest,
} from "@/core/proofing/index.js";

function json(value: Record<string, unknown>): string {
  return JSON.stringify({ protocol: 1, ok: true, ...value });
}

const ENGINE_INFO = json({
  apiVersion: 1,
  wrapperVersion: "test",
  engines: {
    craftProof: "test",
    craftLibsRevision: "test",
    i18nEmbedded: false,
  },
  locales: [
    {
      tag: "pt-BR",
      qualified: true,
      spelling: "requires-installed-dictionary",
      grammar: "available",
    },
  ],
});

const AFF = new Uint8Array([1, 2, 3, 4]).buffer;
const DIC = new Uint8Array([5, 6, 7, 8]).buffer;
const HASH = "a".repeat(64);

export function testManifest(): ProofingDictionaryManifest {
  return {
    schemaVersion: 1,
    locales: {
      "pt-BR": {
        bcp47: "pt-BR",
        version: "test-1",
        files: {
          aff: { url: "/dict/pt_BR.aff", bytes: AFF.byteLength, sha256: HASH },
          dic: { url: "/dict/pt_BR.dic", bytes: DIC.byteLength, sha256: HASH },
        },
      },
    },
  };
}

interface FakeWorkerOptions {
  hangCheck?: boolean;
  badGeneration?: boolean;
}

interface FakeWorker {
  worker: ProofingWorkerLike;
  messages: ProofingWorkerRequest[];
  terminated: boolean;
  crash: () => void;
  crashMessageError: () => void;
}

export function createFakeWorker(options: FakeWorkerOptions = {}): FakeWorker {
  const listeners = {
    message: new Set<(event: MessageEvent<unknown>) => void>(),
    error: new Set<(event: Event) => void>(),
    messageerror: new Set<(event: MessageEvent<unknown>) => void>(),
  };
  const messages: ProofingWorkerRequest[] = [];
  let installed = false;
  let generation = 0;

  const emit = (type: "message" | "error" | "messageerror", event: unknown) => {
    for (const listener of listeners[type]) {
      listener(event as never);
    }
  };

  const respond = (message: ProofingWorkerRequest) => {
    const { id } = message;
    const reply = (payload: string) =>
      emit("message", { data: { id, type: "response", payload } });
    const failure = (code: string, text: string) =>
      emit("message", {
        data: { id, type: "failure", error: { code, message: text } },
      });

    switch (message.type) {
      case "boot":
        reply(ENGINE_INFO);
        return;
      case "dictionary-status":
        reply(
          json({
            locale: "pt-BR",
            qualified: true,
            installed,
            generation,
            dictionary: installed ? "pt_BR" : null,
            spelling: installed ? "checked" : "unavailable",
            grammar: "checked",
          }),
        );
        return;
      case "load-dictionary": {
        const aff = new Uint8Array(message.aff);
        const dic = new Uint8Array(message.dic);
        if (aff.byteLength === 0 || dic.byteLength === 0) {
          failure("invalid_dictionary", "empty");
          return;
        }
        installed = true;
        generation += 1;
        reply(
          json({
            locale: "pt-BR",
            installed: true,
            dictionary: "pt_BR",
            generation,
            spelling: "checked",
            grammar: "checked",
            qualified: true,
          }),
        );
        return;
      }
      case "check": {
        if (options.hangCheck) return;
        const request = message.request;
        const requestGeneration = request.dictionaryGeneration ?? generation;
        const language = request.spans[0]?.language || "pt-BR";
        const ancestry = installed
          ? {
              status: "ok",
              spelling: "checked" as const,
              grammar: "skipped" as const,
              qualified: true,
            }
          : {
              status: "unavailable",
              spelling: "unavailable" as const,
              grammar: "skipped" as const,
              qualified: false,
            };
        const issueStart = request.text.indexOf("errou");
        reply(
          json({
            status: ancestry.status,
            dictionaryGeneration: options.badGeneration
              ? requestGeneration + 99
              : requestGeneration,
            coverage:
              request.text.length === 0
                ? []
                : [
                    {
                      start: 0,
                      end: request.text.length,
                      language,
                      spelling: ancestry.spelling,
                      grammar: ancestry.grammar,
                      qualified: ancestry.qualified,
                    },
                  ],
            issues:
              installed && issueStart >= 0
                ? [
                    {
                      start: issueStart,
                      end: issueStart + 5,
                      kind: "spelling",
                      language,
                      message: "palavra desconhecida",
                      suggestions: ["erro"],
                    },
                  ]
                : [],
          }),
        );
        return;
      }
      case "suggest":
        if (!installed) {
          failure(
            "dictionary_unavailable",
            "pt-BR dictionary is not installed",
          );
          return;
        }
        reply(
          json({
            word: message.request.word,
            language: "pt-BR",
            qualified: true,
            suggestions: ["erro", "enterro"],
          }),
        );
        return;
      case "add-word":
      case "ignore-word":
        generation += 1;
        reply(
          json({
            action: message.type === "add-word" ? "add" : "ignore",
            word: message.word,
            generation,
          }),
        );
        return;
      case "remove-word":
        generation += 1;
        reply(
          json({
            action: "remove",
            word: message.word,
            generation,
          }),
        );
        return;
      case "reset-session":
        generation += 1;
        reply(
          json({
            sessionGeneration: generation,
            removedWords: 1,
            ignoredWordsCleared: false,
            note: "test",
            generation,
          }),
        );
        return;
      default:
        failure("invalid_request", "unknown");
    }
  };

  const worker = {
    postMessage(message: unknown): void {
      const typed = message as ProofingWorkerRequest;
      messages.push(typed);
      queueMicrotask(() => respond(typed));
    },
    addEventListener(type: string, listener: unknown): void {
      (listeners as Record<string, Set<unknown>>)[type].add(listener);
    },
    removeEventListener(type: string, listener: unknown): void {
      (listeners as Record<string, Set<unknown>>)[type].delete(listener);
    },
    terminate(): void {
      fake.terminated = true;
    },
  } as unknown as ProofingWorkerLike;

  const fake: FakeWorker = {
    worker,
    messages,
    terminated: false,
    crash: () => emit("error", { message: "boom" }),
    crashMessageError: () => emit("messageerror", {}),
  };
  return fake;
}

function request(text = "O autor errou."): ProofingCheckRequest {
  return {
    text,
    spans: [{ start: 0, end: text.length, language: "pt-BR", skip: false }],
    spelling: true,
    grammar: false,
  };
}

function providerFixture(options: FakeWorkerOptions = {}) {
  const workers: FakeWorker[] = [];
  const factory = vi.fn(() => {
    const fake = createFakeWorker(options);
    workers.push(fake);
    return fake.worker;
  });
  const fetch = vi.fn(async (url: string) => ({
    ok: true,
    status: 200,
    async arrayBuffer() {
      return url.endsWith(".aff") ? AFF.slice(0) : DIC.slice(0);
    },
  }));
  const provider = new ProofingProvider({
    workerFactory: factory,
    boot: {
      wasmModuleUrl: "/proofing/oasis_proofing_wasm.js",
      wasmBinaryUrl: "/proofing/oasis_proofing_wasm_bg.wasm",
    },
    manifest: testManifest(),
    store: createMemoryDictionaryStore(),
    fetch,
    digest: async () => HASH,
    retry: { attempts: 1, delayMs: 0, cooldownMs: 60_000 },
  });
  return { provider, workers, factory, fetch };
}

describe("proofing provider", () => {
  it("is lazy until the first proofing action", () => {
    const { provider, factory } = providerFixture();
    expect(factory).not.toHaveBeenCalled();
    expect(provider.getStatus()).toMatchObject({
      state: "idle",
      error: null,
      engineInfo: null,
    });
    provider.dispose();
  });

  it("boots, installs a verified dictionary and checks a paragraph", async () => {
    const { provider, workers, factory, fetch } = providerFixture();
    const result = await provider.check(request());
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("unreachable");
    expect(result.status).toBe("ok");
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0].suggestions).toEqual(["erro"]);
    expect(result.dictionaryGeneration).toBe(1);
    expect(factory).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(workers[0].messages.map((message) => message.type)).toEqual([
      "boot",
      "dictionary-status",
      "load-dictionary",
      "dictionary-status",
      "check",
    ]);
    expect(workers[0].messages.at(-1)).toMatchObject({
      type: "check",
      request: { dictionaryGeneration: 1 },
    });
    provider.dispose();
  });

  it("refreshes the captured generation after installing the dictionary", async () => {
    const { provider, workers } = providerFixture();
    // The startup status probe reports the engine's pre-install generation.
    // A controller that dispatches from that value must not send it after the
    // install has advanced the generation.
    await provider.dictionaryStatus("pt-BR");
    expect(provider.getGeneration()).toBe(0);

    const result = await provider.check({
      ...request(),
      dictionaryGeneration: 0,
    });
    expect(result.ok).toBe(true);
    expect(workers[0].messages.at(-1)).toMatchObject({
      type: "check",
      request: { dictionaryGeneration: 1 },
    });
    provider.dispose();
  });

  it("reuses a warm worker and ready locale", async () => {
    const { provider, workers, factory, fetch } = providerFixture();
    await provider.check(request());
    await provider.check(request());
    expect(factory).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(2);
    const types = workers[0].messages.map((message) => message.type);
    expect(types.filter((type) => type === "check")).toHaveLength(2);
    expect(types.filter((type) => type === "load-dictionary")).toHaveLength(1);
    provider.dispose();
  });

  it("reports unavailable instead of throwing when the dictionary cannot load", async () => {
    const workers: FakeWorker[] = [];
    const factory = vi.fn(() => {
      const fake = createFakeWorker();
      workers.push(fake);
      return fake.worker;
    });
    const fetch = vi.fn(async () => {
      throw new Error("offline");
    });
    const provider = new ProofingProvider({
      workerFactory: factory,
      boot: {
        wasmModuleUrl: "/proofing/oasis_proofing_wasm.js",
        wasmBinaryUrl: "/proofing/oasis_proofing_wasm_bg.wasm",
      },
      manifest: testManifest(),
      store: createMemoryDictionaryStore(),
      fetch,
      digest: async () => HASH,
      retry: { attempts: 1, delayMs: 0, cooldownMs: 60_000 },
    });

    const first = await provider.check(request());
    expect(first.ok).toBe(true);
    if (!first.ok) throw new Error("unreachable");
    expect(first.status).toBe("unavailable");
    expect(first.issues).toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(2);

    // Inside the cooldown the manager must not hammer the network again.
    const second = await provider.check(request());
    expect(second.ok).toBe(true);
    if (!second.ok) throw new Error("unreachable");
    expect(second.status).toBe("unavailable");
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(provider.getDictionaryStatus("pt-BR")).toMatchObject({
      state: "error",
      retryable: true,
    });
    provider.dispose();
  });

  it("rejects a stale or inconsistent engine reply and drops the worker", async () => {
    const { provider, workers } = providerFixture({ badGeneration: true });
    await expect(provider.check(request())).rejects.toMatchObject({
      code: "stale_dictionary_generation",
    });
    expect(workers[0].terminated).toBe(true);
    provider.dispose();
  });

  it("recovers once from a worker timeout and reinstalls from memory", async () => {
    let call = 0;
    const factory = vi.fn(() => {
      call += 1;
      return createFakeWorker({ hangCheck: call === 1 }).worker;
    });
    const provider = new ProofingProvider({
      workerFactory: factory,
      boot: {
        wasmModuleUrl: "/proofing/oasis_proofing_wasm.js",
        wasmBinaryUrl: "/proofing/oasis_proofing_wasm_bg.wasm",
      },
      manifest: testManifest(),
      store: createMemoryDictionaryStore(),
      fetch: async (url: string) => ({
        ok: true,
        status: 200,
        async arrayBuffer() {
          return url.endsWith(".aff") ? AFF.slice(0) : DIC.slice(0);
        },
      }),
      digest: async () => HASH,
      retry: { attempts: 1, delayMs: 0, cooldownMs: 60_000 },
      requestTimeoutMs: 10,
    });

    const result = await provider.check(request());
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("unreachable");
    expect(result.status).toBe("ok");
    expect(factory).toHaveBeenCalledTimes(2);
    provider.dispose();
  });

  it("recreates a crashed worker on the next action", async () => {
    const { provider, workers, factory } = providerFixture();
    await provider.check(request());
    workers[0].crash();
    expect(provider.getStatus().state).toBe("error");

    const result = await provider.check(request());
    expect(result.ok).toBe(true);
    expect(factory).toHaveBeenCalledTimes(2);
    provider.dispose();
  });

  it("honours an aborted signal before creating a worker", async () => {
    const { provider, factory } = providerFixture();
    await expect(
      provider.check(request(), { signal: AbortSignal.abort() }),
    ).rejects.toMatchObject({ code: "request_aborted" });
    expect(factory).not.toHaveBeenCalled();
    provider.dispose();
  });

  it("suggests, adds words and invalidates the cached generation", async () => {
    const { provider, workers } = providerFixture();
    expect((await provider.check(request())).ok).toBe(true);
    expect(
      (await provider.suggest({ word: " errou ", language: "pt-br" }))
        .suggestions,
    ).toEqual(["erro", "enterro"]);
    const added = await provider.addWord("PGE-RJ");
    expect(added.generation).toBe(2);
    expect(provider.getGeneration()).toBe(2);
    expect((await provider.check(request())).ok).toBe(true);
    const checks = workers[0].messages.filter(
      (message) => message.type === "check",
    );
    expect(checks.at(-1)).toMatchObject({
      request: { dictionaryGeneration: 2 },
    });
    provider.dispose();
  });

  it("publishes status transitions and rejects after disposal", async () => {
    const { provider } = providerFixture();
    const states: string[] = [];
    const unsubscribe = provider.subscribe((status) =>
      states.push(status.state),
    );
    await provider.check(request());
    expect(states).toContain("booting");
    expect(states).toContain("ready");
    unsubscribe();
    provider.dispose();
    expect(provider.getStatus().state).toBe("disposed");
    await expect(provider.check(request())).rejects.toBeInstanceOf(
      ProofingOperationError,
    );
  });

  it("builds the pinned pt-BR manifest without widening the allowlist", () => {
    const manifest = createPtBrDictionaryManifest({
      baseUrl: "/base/proofing/dictionaries",
    });
    expect(manifest.locales["pt-BR"].files.aff.url).toBe(
      "/base/proofing/dictionaries/pt_BR.aff",
    );
    expect(manifest.locales["pt-BR"].files.dic.sha256).toHaveLength(64);
    expect(manifest.locales["pt-BR"].license?.redistribution).toBe(
      "approved",
    );
  });
});
