import { describe, expect, it } from "vitest";
import type { EditorParagraphNode, EditorTextRun } from "@/core/model.js";
import {
  buildParagraphCheckRequest,
  canonicalizeLocaleTag,
  directRunProofStyle,
  hasLoneSurrogate,
  normalizeProofingLocale,
  proofingLocaleInfo,
  projectEditorParagraph,
  utf8ByteLength,
  validateCheckRequest,
  type ProofingErrorInfo,
  type ProofingResult,
} from "@/core/proofing/index.js";

function valueOf<T>(result: ProofingResult<T>): T {
  if (!result.ok) {
    throw new Error(`${result.error.code}: ${result.error.message}`);
  }
  return result.value;
}

function errorOf<T>(result: ProofingResult<T>): ProofingErrorInfo {
  if (result.ok) throw new Error("expected a failure");
  return result.error;
}

let nextRunId = 0;

function run(text: string, extra: Partial<EditorTextRun> = {}): EditorTextRun {
  nextRunId += 1;
  return {
    id: `run-${nextRunId}`,
    kind: "text",
    text,
    ...extra,
  } as EditorTextRun;
}

function paragraph(runs: EditorTextRun[]): EditorParagraphNode {
  return { id: "p1", type: "paragraph", runs };
}

describe("proofing locale allowlist", () => {
  it("canonicalizes case and separators without widening the allowlist", () => {
    expect(canonicalizeLocaleTag("pt-br")).toBe("pt-BR");
    expect(canonicalizeLocaleTag("PT_BR")).toBe("pt-BR");
    expect(canonicalizeLocaleTag("en-us")).toBe("en-US");
    expect(canonicalizeLocaleTag("en-GB")).toBe("en-GB");
    expect(canonicalizeLocaleTag("zh-hant-tw")).toBe("zh-Hant-TW");
    expect(canonicalizeLocaleTag("x-none")).toBe("x-none");
    expect(canonicalizeLocaleTag("")).toBeNull();
    expect(canonicalizeLocaleTag(" pt BR ")).toBeNull();
    expect(canonicalizeLocaleTag("pt--BR")).toBeNull();
  });

  it("classifies supported, qualified and dictionary-backed locales", () => {
    expect(normalizeProofingLocale("pt-br")).toBe("pt-BR");
    expect(proofingLocaleInfo("pt-BR")).toMatchObject({
      supported: true,
      qualified: true,
      requiresInstalledDictionary: true,
    });
    expect(proofingLocaleInfo("en-US")).toMatchObject({
      supported: true,
      qualified: false,
      requiresInstalledDictionary: false,
    });
    expect(proofingLocaleInfo("pt-PT")).toMatchObject({
      canonical: "pt-PT",
      supported: false,
      qualified: false,
      locale: null,
    });
    expect(normalizeProofingLocale("pt")).toBeNull();
  });
});

describe("UTF-16 helpers", () => {
  it("detects lone surrogates and counts UTF-8 bytes like Rust", () => {
    expect(hasLoneSurrogate("coração")).toBe(false);
    expect(hasLoneSurrogate("😀")).toBe(false);
    expect(hasLoneSurrogate("\uD83D")).toBe(true);
    expect(hasLoneSurrogate("\uDE00")).toBe(true);
    expect(utf8ByteLength("a")).toBe(1);
    expect(utf8ByteLength("á")).toBe(2);
    expect(utf8ByteLength("€")).toBe(3);
    expect(utf8ByteLength("😀")).toBe(4);
  });
});

describe("paragraph projection", () => {
  it("builds a full span for a simple paragraph", () => {
    const text = "O autor apresentou a contestaçao.";
    const request = valueOf(
      buildParagraphCheckRequest({
        paragraphKey: "p1",
        runs: [{ text, language: "pt-BR" }],
      }),
    );
    expect(request.text).toBe(text);
    expect(request.spans).toEqual([
      { start: 0, end: text.length, language: "pt-BR", skip: false },
    ]);
    expect(request.spelling).toBe(true);
    expect(request.grammar).toBe(false);
  });

  it("accepts empty text with no spans", () => {
    const request = valueOf(
      buildParagraphCheckRequest({
        paragraphKey: "p1",
        text: "",
        runs: [{ text: "", language: "pt-BR" }],
      }),
    );
    expect(request.text).toBe("");
    expect(request.spans).toEqual([]);
  });

  it("merges a word split by formatting after canonicalizing the language", () => {
    const request = valueOf(
      buildParagraphCheckRequest({
        paragraphKey: "p1",
        runs: [
          { text: "con", language: "pt-BR" },
          { text: "testação", language: "pt-br" },
        ],
      }),
    );
    expect(request.text).toBe("contestação");
    expect(request.spans).toEqual([
      { start: 0, end: 11, language: "pt-BR", skip: false },
    ]);
  });

  it("never merges across a skipped or differently-spoken boundary", () => {
    const request = valueOf(
      buildParagraphCheckRequest({
        paragraphKey: "p1",
        runs: [
          { text: "Olá ", language: "pt-BR" },
          { text: "ignore ", language: "pt-BR", noProof: true },
          { text: "mundo", language: "pt-BR" },
          { text: " world", language: "en-US" },
        ],
      }),
    );
    expect(request.text).toBe("Olá ignore mundo world");
    expect(request.spans).toEqual([
      { start: 0, end: 4, language: "pt-BR", skip: false },
      { start: 4, end: 11, language: "pt-BR", skip: true },
      { start: 11, end: 16, language: "pt-BR", skip: false },
      { start: 16, end: 22, language: "en-US", skip: false },
    ]);
  });

  it("passes unsupported but valid locales through as unavailable work", () => {
    const request = valueOf(
      buildParagraphCheckRequest({
        paragraphKey: "p1",
        runs: [{ text: "Olá", language: "pt-PT" }],
      }),
    );
    expect(request.spans[0]).toMatchObject({
      language: "pt-PT",
      skip: false,
    });
  });

  it("requires a language on checked runs and supports a document fallback", () => {
    const missing = buildParagraphCheckRequest({
      paragraphKey: "p1",
      runs: [{ text: "Olá" }],
    });
    expect(errorOf(missing).code).toBe("missing_language");

    const fallback = valueOf(
      buildParagraphCheckRequest({
        paragraphKey: "p1",
        fallbackLanguage: "pt-br",
        runs: [{ text: "Olá" }],
      }),
    );
    expect(fallback.spans[0].language).toBe("pt-BR");
  });

  it("masks non-prose and hidden runs without moving any offset", () => {
    const runs = [
      { text: "A ", language: "pt-BR" },
      { text: "\uFFFC", language: "pt-BR", kind: "object" as const },
      { text: "velho", language: "pt-BR", kind: "deleted" as const },
      { text: "PAGE", language: "pt-BR", kind: "field" as const },
      { text: "oculto", language: "pt-BR", hidden: true },
      { text: " fim", language: "pt-BR" },
    ];
    const source = runs.map((entry) => entry.text).join("");
    const request = valueOf(
      buildParagraphCheckRequest({ paragraphKey: "p1", runs }),
    );
    expect(request.text).toBe(`A ${"\uFFFC".repeat(16)} fim`);
    expect(request.text).toHaveLength(source.length);
    expect(request.text).not.toContain("velho");
    expect(request.text).not.toContain("PAGE");
    expect(request.text).not.toContain("oculto");
    expect(request.spans).toEqual([
      { start: 0, end: 2, language: "pt-BR", skip: false },
      { start: 2, end: 18, language: "pt-BR", skip: true },
      { start: 18, end: 22, language: "pt-BR", skip: false },
    ]);
  });

  it("merges a surrogate pair split by formatting, but rejects an unmergeable split", () => {
    const merged = valueOf(
      buildParagraphCheckRequest({
        paragraphKey: "p1",
        runs: [
          { text: "\uD83D", language: "pt-BR" },
          { text: "\uDE00", language: "pt-BR" },
        ],
      }),
    );
    expect(merged.text).toBe("😀");
    expect(merged.spans).toEqual([
      { start: 0, end: 2, language: "pt-BR", skip: false },
    ]);

    const split = buildParagraphCheckRequest({
      paragraphKey: "p1",
      runs: [
        { text: "\uD83D", language: "pt-BR" },
        { text: "\uDE00", language: "en-US" },
      ],
    });
    expect(errorOf(split).code).toBe("invalid_spans");
  });

  it("rejects lone surrogates in prose", () => {
    const result = buildParagraphCheckRequest({
      paragraphKey: "p1",
      runs: [{ text: "a\uD83Db", language: "pt-BR" }],
    });
    expect(errorOf(result).code).toBe("invalid_text");
  });

  it("enforces the UTF-8 paragraph cap", () => {
    const accepted = valueOf(
      buildParagraphCheckRequest({
        paragraphKey: "p1",
        runs: [{ text: "a".repeat(100_000), language: "pt-BR" }],
      }),
    );
    expect(accepted.text).toHaveLength(100_000);

    const rejected = buildParagraphCheckRequest({
      paragraphKey: "p1",
      runs: [{ text: "á".repeat(50_001), language: "pt-BR" }],
    });
    expect(errorOf(rejected).code).toBe("paragraph_too_large");
  });

  it("rejects disabled features and stale snapshot text", () => {
    const disabled = buildParagraphCheckRequest(
      {
        paragraphKey: "p1",
        runs: [{ text: "Olá", language: "pt-BR" }],
      },
      { spelling: false, grammar: false },
    );
    expect(errorOf(disabled).code).toBe("invalid_request");

    const stale = buildParagraphCheckRequest({
      paragraphKey: "p1",
      text: "outra coisa",
      runs: [{ text: "Olá", language: "pt-BR" }],
    });
    expect(errorOf(stale).code).toBe("invalid_request");
  });
});

describe("request validation", () => {
  const text = "Olá mundo";
  const valid = {
    text,
    spans: [{ start: 0, end: text.length, language: "pt-BR", skip: false }],
    spelling: true,
    grammar: false,
  };

  it("normalizes defaults and accepts a full partition", () => {
    const request = valueOf(validateCheckRequest(valid));
    expect(request.spelling).toBe(true);
    expect(request.grammar).toBe(false);
    expect(request.spans).toHaveLength(1);
  });

  it("rejects gaps, overlaps, empty spans, bad endpoints and stale coverage", () => {
    const cases: unknown[] = [
      { ...valid, spans: [] },
      {
        ...valid,
        spans: [{ start: 0, end: 3, language: "pt-BR", skip: false }],
      },
      {
        ...valid,
        spans: [{ start: 1, end: text.length, language: "pt-BR", skip: false }],
      },
      {
        ...valid,
        spans: [
          { start: 0, end: 5, language: "pt-BR", skip: false },
          { start: 4, end: text.length, language: "pt-BR", skip: false },
        ],
      },
      {
        ...valid,
        spans: [{ start: 0, end: 0, language: "pt-BR", skip: false }],
      },
      {
        ...valid,
        spans: [
          { start: 0, end: text.length + 1, language: "pt-BR", skip: false },
        ],
      },
    ];
    for (const candidate of cases) {
      expect(errorOf(validateCheckRequest(candidate)).code).toBe(
        "invalid_spans",
      );
    }
  });

  it("rejects non-canonical and missing checked languages", () => {
    const nonCanonical = validateCheckRequest({
      ...valid,
      spans: [{ start: 0, end: text.length, language: "pt-br", skip: false }],
    });
    expect(errorOf(nonCanonical).code).toBe("invalid_language");

    const missing = validateCheckRequest({
      ...valid,
      spans: [{ start: 0, end: text.length, skip: false }],
    });
    expect(errorOf(missing).code).toBe("invalid_spans");
  });

  it("accepts an empty language on skipped spans only", () => {
    const skipped = valueOf(
      validateCheckRequest({
        text,
        spelling: true,
        grammar: false,
        spans: [{ start: 0, end: text.length, language: "", skip: true }],
      }),
    );
    expect(skipped.spans[0]).toMatchObject({ language: "", skip: true });

    const checked = validateCheckRequest({
      text,
      spelling: true,
      grammar: false,
      spans: [{ start: 0, end: text.length, language: "", skip: false }],
    });
    expect(errorOf(checked).code).toBe("invalid_language");
  });

  it("rejects spans on empty text and around lone surrogates", () => {
    expect(
      errorOf(
        validateCheckRequest({
          text: "",
          spelling: true,
          spans: [{ start: 0, end: 0, language: "pt-BR", skip: false }],
        }),
      ).code,
    ).toBe("invalid_spans");

    const split = validateCheckRequest({
      text: "😀",
      spelling: true,
      spans: [{ start: 0, end: 1, language: "pt-BR", skip: false }],
    });
    expect(errorOf(split).code).toBe("invalid_spans");
  });
});

describe("editor paragraph adapter", () => {
  it("maps run kinds, tracked deletions and direct formatting", () => {
    const editorParagraph = paragraph([
      run("Olá ", {
        styles: { language: { value: "pt-BR" } },
      }),
      run("oculto", {
        styles: { hidden: true, language: { value: "pt-BR" } },
      }),
      run("\uFFFC", { kind: "image" }),
      run("PAGE", { kind: "fieldInstruction" }),
      run("removido", {
        styles: { language: { value: "pt-BR" } },
        revision: { id: "r1", type: "delete", author: "a", date: 0 },
      }),
      run(" fim", {
        styles: { language: { value: "pt-BR" }, noProof: true },
      }),
    ]);
    const projection = projectEditorParagraph(editorParagraph);
    expect(projection.paragraphKey).toBe("p1");
    expect(projection.runs.map((entry) => entry.kind)).toEqual([
      "text",
      "text",
      "object",
      "field",
      "deleted",
      "text",
    ]);
    expect(projection.runs.map((entry) => entry.hidden)).toEqual([
      false,
      true,
      false,
      false,
      false,
      false,
    ]);
    expect(directRunProofStyle(editorParagraph.runs[5])).toMatchObject({
      language: "pt-BR",
      noProof: true,
    });

    const request = valueOf(
      buildParagraphCheckRequest(projection, { grammar: true }),
    );
    expect(request.grammar).toBe(true);
    expect(request.text).toContain("\uFFFC");
    expect(request.spans.some((span) => span.skip)).toBe(true);
  });

  it("uses the supplied effective-style resolver", () => {
    const editorParagraph = paragraph([run("Olá")]);
    const projection = projectEditorParagraph(editorParagraph, () => ({
      language: "en-GB",
      skip: true,
    }));
    expect(projection.runs[0]).toMatchObject({
      language: "en-GB",
      noProof: true,
    });
  });
});
