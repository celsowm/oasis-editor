import { describe, expect, it, vi } from "vitest";
import {
  handleEngineRequest,
  type ProofingWasmEngine,
  type ProofingWorkerRequest,
} from "@/core/proofing/index.js";

function json(value: Record<string, unknown>): string {
  return JSON.stringify({ protocol: 1, ok: true, ...value });
}

function createEngine(overrides: Partial<ProofingWasmEngine> = {}) {
  const calls: Array<{ method: string; args: unknown[] }> = [];
  const engine: ProofingWasmEngine = {
    engine_info: () => {
      calls.push({ method: "engine_info", args: [] });
      return json({ apiVersion: 1, wrapperVersion: "test" });
    },
    check_paragraph: (request: string) => {
      calls.push({ method: "check_paragraph", args: [request] });
      return json({
        status: "ok",
        issues: [],
        coverage: [],
        dictionaryGeneration: 0,
      });
    },
    suggest: (request: string) => {
      calls.push({ method: "suggest", args: [request] });
      return json({
        word: "erro",
        language: "pt-BR",
        qualified: true,
        suggestions: [],
      });
    },
    dictionary_status: (request: string) => {
      calls.push({ method: "dictionary_status", args: [request] });
      return json({ locale: "pt-BR", installed: false });
    },
    load_dictionary: (locale, aff, dic) => {
      calls.push({ method: "load_dictionary", args: [locale, aff, dic] });
      return json({
        locale,
        installed: true,
        dictionary: "pt_BR",
        generation: 1,
      });
    },
    add_word: (word) => {
      calls.push({ method: "add_word", args: [word] });
      return json({ action: "add", word, generation: 1 });
    },
    remove_word: (word) => {
      calls.push({ method: "remove_word", args: [word] });
      return json({ action: "remove", word, generation: 1 });
    },
    ignore_word: (word) => {
      calls.push({ method: "ignore_word", args: [word] });
      return json({ action: "ignore", word, generation: 1 });
    },
    reset_session: () => {
      calls.push({ method: "reset_session", args: [] });
      return json({
        sessionGeneration: 1,
        removedWords: 0,
        ignoredWordsCleared: false,
        note: "",
        generation: 1,
      });
    },
    ...overrides,
  };
  return { engine, calls };
}

const TEXT = "O autor errou.";

describe("worker engine handler", () => {
  it("validates and normalizes a check before calling the engine", () => {
    const { engine, calls } = createEngine();
    const response = handleEngineRequest(engine, {
      id: 1,
      type: "check",
      request: {
        text: TEXT,
        spans: [{ start: 0, end: TEXT.length, language: "pt-BR", skip: false }],
        spelling: true,
      },
    } as ProofingWorkerRequest);
    expect(response).toMatchObject({ id: 1, type: "response" });
    expect(calls).toHaveLength(1);
    const request = JSON.parse(calls[0].args[0] as string);
    expect(request).toMatchObject({
      text: TEXT,
      spelling: true,
      grammar: false,
    });
  });

  it("rejects invalid spans without touching the engine", () => {
    const { engine, calls } = createEngine();
    const response = handleEngineRequest(engine, {
      id: 2,
      type: "check",
      request: {
        text: TEXT,
        spans: [{ start: 1, end: TEXT.length, language: "pt-BR", skip: false }],
        spelling: true,
        grammar: false,
      },
    } as ProofingWorkerRequest);
    expect(response).toMatchObject({
      id: 2,
      type: "failure",
      error: { code: "invalid_spans" },
    });
    expect(calls).toHaveLength(0);
  });

  it("trims and canonicalizes suggestions", () => {
    const { engine, calls } = createEngine();
    handleEngineRequest(engine, {
      id: 3,
      type: "suggest",
      request: { word: "  errou ", language: "pt-br", max: 3 },
    } as ProofingWorkerRequest);
    expect(JSON.parse(calls[0].args[0] as string)).toEqual({
      word: "errou",
      language: "pt-BR",
      max: 3,
    });
  });

  it("rejects malformed dictionary installs", () => {
    const { engine, calls } = createEngine();
    expect(
      handleEngineRequest(engine, {
        id: 4,
        type: "load-dictionary",
        locale: "pt-BR",
        aff: new ArrayBuffer(0),
        dic: new ArrayBuffer(1),
      } as ProofingWorkerRequest),
    ).toMatchObject({
      type: "failure",
      error: { code: "invalid_dictionary" },
    });
    expect(calls).toHaveLength(0);

    const installed = handleEngineRequest(engine, {
      id: 5,
      type: "load-dictionary",
      locale: "PT_br",
      aff: new Uint8Array([1]).buffer,
      dic: new Uint8Array([2]).buffer,
    } as ProofingWorkerRequest);
    expect(installed).toMatchObject({ id: 5, type: "response" });
    expect(calls[0].args[0]).toBe("pt-BR");
    expect(calls[0].args[1]).toBeInstanceOf(Uint8Array);
  });

  it("rejects boot and dispose ownership and unknown types", () => {
    const { engine } = createEngine();
    for (const message of [
      { id: 6, type: "boot", config: {} },
      { id: 7, type: "dispose" },
      { id: 8, type: "unknown" },
    ]) {
      expect(handleEngineRequest(engine, message)).toMatchObject({
        type: "failure",
        error: { code: "invalid_request" },
      });
    }
    expect(handleEngineRequest(engine, { type: "check" })).toBeNull();
  });

  it("converts an engine exception into a typed failure", () => {
    const { engine } = createEngine({
      check_paragraph: () => {
        throw new Error("trap");
      },
    });
    expect(
      handleEngineRequest(engine, {
        id: 9,
        type: "check",
        request: {
          text: TEXT,
          spans: [
            { start: 0, end: TEXT.length, language: "pt-BR", skip: false },
          ],
          spelling: true,
          grammar: false,
        },
      } as ProofingWorkerRequest),
    ).toMatchObject({
      type: "failure",
      error: { code: "worker_crashed", message: "trap" },
    });
  });

  it("dispatches lexicon and session actions", () => {
    const { engine, calls } = createEngine();
    for (const message of [
      { id: 10, type: "add-word", word: "PGE-RJ" },
      { id: 11, type: "remove-word", word: "foo" },
      { id: 12, type: "ignore-word", word: "bar" },
      { id: 13, type: "reset-session" },
    ]) {
      expect(handleEngineRequest(engine, message)).toMatchObject({
        type: "response",
      });
    }
    expect(calls.map((call) => call.method)).toEqual([
      "add_word",
      "remove_word",
      "ignore_word",
      "reset_session",
    ]);
  });
});
