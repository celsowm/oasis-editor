import { describe, expect, it } from "vitest";
import {
  parseDictionaryStatus,
  parseEngineEnvelope,
  parseEngineInfo,
  parseLoadDictionaryResponse,
  parseResetSessionResponse,
  parseSuggestResponse,
  parseWordActionResponse,
  type ProofingResult,
} from "@/core/proofing/index.js";

function json(value: Record<string, unknown>): string {
  return JSON.stringify({ protocol: 1, ok: true, ...value });
}

function valueOf<T>(result: ProofingResult<T>): T {
  if (!result.ok)
    throw new Error(`${result.error.code}: ${result.error.message}`);
  return result.value;
}

function errorOf<T>(result: ProofingResult<T>): string {
  if (result.ok) throw new Error("expected a failure");
  return result.error.code;
}

const INFO = {
  apiVersion: 1,
  wrapperVersion: "1.0.0",
  engines: {
    craftProof: "0.1.0",
    craftLibsRevision: "abc",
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
};

describe("engine response parsers", () => {
  it("parses engine information and rejects protocol or locale drift", () => {
    expect(valueOf(parseEngineInfo(json(INFO))).engines.craftProof).toBe(
      "0.1.0",
    );
    expect(errorOf(parseEngineInfo(json({ ...INFO, protocol: 2 })))).toBe(
      "protocol_mismatch",
    );
    expect(
      errorOf(
        parseEngineInfo(
          json({
            ...INFO,
            locales: [{ ...INFO.locales[0], tag: "pt-br" }],
          }),
        ),
      ),
    ).toBe("invalid_response");
    expect(
      errorOf(
        parseEngineInfo(
          json({
            ...INFO,
            engines: { ...INFO.engines, i18nEmbedded: "no" },
          }),
        ),
      ),
    ).toBe("invalid_response");
  });

  it("parses dictionary status and enforces the requested locale", () => {
    const status = valueOf(
      parseDictionaryStatus(
        json({
          locale: "pt-BR",
          qualified: true,
          installed: true,
          generation: 2,
          dictionary: "pt_BR",
          spelling: "checked",
          grammar: "checked",
        }),
        { locale: "pt-br" },
      ),
    );
    expect(status).toMatchObject({ locale: "pt-BR", generation: 2 });

    expect(
      errorOf(
        parseDictionaryStatus(
          json({
            locale: "en-US",
            qualified: false,
            installed: true,
            generation: 0,
            dictionary: null,
            spelling: "checked",
            grammar: "checked",
          }),
          { locale: "pt-BR" },
        ),
      ),
    ).toBe("invalid_response");

    expect(
      errorOf(
        parseDictionaryStatus(
          json({
            locale: "pt-BR",
            qualified: true,
            installed: true,
            generation: 2,
            dictionary: "pt_BR",
            spelling: "maybe",
            grammar: "checked",
          }),
        ),
      ),
    ).toBe("invalid_response");
  });

  it("parses a confirmed dictionary install", () => {
    const installed = valueOf(
      parseLoadDictionaryResponse(
        json({
          locale: "pt-BR",
          installed: true,
          dictionary: "pt_BR",
          generation: 3,
          spelling: "checked",
          grammar: "checked",
          qualified: true,
        }),
      ),
    );
    expect(installed.generation).toBe(3);

    expect(
      errorOf(
        parseLoadDictionaryResponse(
          json({
            locale: "pt-BR",
            installed: false,
            dictionary: "pt_BR",
            generation: 0,
            spelling: "checked",
            grammar: "checked",
            qualified: true,
          }),
        ),
      ),
    ).toBe("invalid_response");
  });

  it("parses suggestions and rejects word, language or suggestion drift", () => {
    const suggestions = valueOf(
      parseSuggestResponse(
        json({
          word: "errou",
          language: "pt-BR",
          qualified: true,
          suggestions: ["erro"],
        }),
        { word: " errou ", language: "pt-br" },
      ),
    );
    expect(suggestions.suggestions).toEqual(["erro"]);

    expect(
      errorOf(
        parseSuggestResponse(
          json({
            word: "outra",
            language: "pt-BR",
            qualified: true,
            suggestions: [],
          }),
          { word: "errou" },
        ),
      ),
    ).toBe("invalid_response");
    expect(
      errorOf(
        parseSuggestResponse(
          json({
            word: "errou",
            language: "en-US",
            qualified: true,
            suggestions: [],
          }),
          { language: "pt-BR" },
        ),
      ),
    ).toBe("invalid_response");
    expect(
      errorOf(
        parseSuggestResponse(
          json({
            word: "errou",
            language: "pt-BR",
            qualified: true,
            suggestions: [""],
          }),
        ),
      ),
    ).toBe("invalid_response");
  });

  it("parses word actions and rejects an action mismatch", () => {
    const added = valueOf(
      parseWordActionResponse(
        json({ action: "add", word: "PGE-RJ", generation: 4 }),
        "add",
      ),
    );
    expect(added.generation).toBe(4);
    expect(
      errorOf(
        parseWordActionResponse(
          json({ action: "ignore", word: "PGE-RJ", generation: 4 }),
          "add",
        ),
      ),
    ).toBe("invalid_response");
    expect(
      errorOf(
        parseWordActionResponse(
          json({ action: "add", word: "PGE-RJ", generation: -1 }),
          "add",
        ),
      ),
    ).toBe("invalid_response");
  });

  it("parses reset-session metadata and surfaces engine errors", () => {
    const reset = valueOf(
      parseResetSessionResponse(
        json({
          sessionGeneration: 2,
          removedWords: 1,
          ignoredWordsCleared: false,
          note: "recreate the worker",
          generation: 5,
        }),
      ),
    );
    expect(reset.note).toBe("recreate the worker");

    expect(
      errorOf(
        parseResetSessionResponse(
          json({
            sessionGeneration: 2,
            removedWords: -1,
            ignoredWordsCleared: false,
            note: "",
            generation: 5,
          }),
        ),
      ),
    ).toBe("invalid_response");

    expect(
      errorOf(
        parseEngineEnvelope(
          JSON.stringify({
            ok: false,
            protocol: 1,
            error: { code: "dictionary_unavailable", message: "missing" },
          }),
        ),
      ),
    ).toBe("dictionary_unavailable");
    expect(errorOf(parseEngineEnvelope("{"))).toBe("invalid_json");
  });
});
