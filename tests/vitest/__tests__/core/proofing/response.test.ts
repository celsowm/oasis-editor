import { describe, expect, it } from "vitest";
import {
  parseCheckResponse,
  validateCheckResponse,
  type ProofingCheckRequest,
  type ProofingCoverage,
  type ProofingIssue,
  type ProofingResult,
} from "@/core/proofing/index.js";

function valueOf<T>(result: ProofingResult<T>): T {
  if (!result.ok) {
    throw new Error(`${result.error.code}: ${result.error.message}`);
  }
  return result.value;
}

function errorOf<T>(result: ProofingResult<T>): string {
  if (result.ok) throw new Error("expected a failure");
  return result.error.code;
}

function coverage(
  start: number,
  end: number,
  overrides: Partial<ProofingCoverage> = {},
): ProofingCoverage {
  return {
    start,
    end,
    language: "pt-BR",
    spelling: "checked",
    grammar: "skipped",
    qualified: true,
    ...overrides,
  };
}

function issue(
  start: number,
  end: number,
  overrides: Partial<ProofingIssue> = {},
): ProofingIssue {
  return {
    start,
    end,
    kind: "spelling",
    language: "pt-BR",
    message: "palavra desconhecida",
    suggestions: ["contestação"],
    ...overrides,
  };
}

function response(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    ok: true,
    protocol: 1,
    status: "ok",
    issues: [],
    coverage: [],
    dictionaryGeneration: 3,
    ...overrides,
  };
}

const TEXT = "O autor apresentou a contestaçao.";

const request: ProofingCheckRequest = {
  text: TEXT,
  spans: [{ start: 0, end: TEXT.length, language: "pt-BR", skip: false }],
  spelling: true,
  grammar: false,
  dictionaryGeneration: 3,
};

describe("check response validation", () => {
  it("parses a successful response", () => {
    const parsed = valueOf(
      parseCheckResponse(
        JSON.stringify(
          response({
            coverage: [coverage(0, TEXT.length)],
            issues: [issue(20, 30)],
          }),
        ),
      ),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw new Error("unreachable");
    expect(parsed.issues).toHaveLength(1);
    expect(parsed.issues[0].suggestions).toEqual(["contestação"]);
  });

  it("parses a typed engine error without throwing", () => {
    const parsed = valueOf(
      parseCheckResponse(
        JSON.stringify({
          ok: false,
          protocol: 1,
          error: {
            code: "dictionary_unavailable",
            message: "pt-BR dictionary is not installed",
          },
        }),
      ),
    );
    expect(parsed.ok).toBe(false);
    if (parsed.ok) throw new Error("unreachable");
    expect(parsed.error).toEqual({
      code: "dictionary_unavailable",
      message: "pt-BR dictionary is not installed",
    });
  });

  it("rejects malformed JSON and protocol mismatches", () => {
    expect(errorOf(parseCheckResponse("{"))).toBe("invalid_json");
    expect(
      errorOf(parseCheckResponse(JSON.stringify(response({ protocol: 2 })))),
    ).toBe("protocol_mismatch");
  });

  it("surfaces an engine error response through validation", () => {
    const result = validateCheckResponse({
      ok: false,
      protocol: 1,
      error: { code: "invalid_spans", message: "gap" },
    });
    expect(errorOf(result)).toBe("invalid_spans");
  });

  it("checks the full coverage partition", () => {
    expect(
      errorOf(
        validateCheckResponse(
          response({ coverage: [coverage(0, 10), coverage(11, TEXT.length)] }),
          { request },
        ),
      ),
    ).toBe("invalid_response");

    expect(
      errorOf(
        validateCheckResponse(
          response({ coverage: [coverage(0, TEXT.length + 1)] }),
          { request },
        ),
      ),
    ).toBe("invalid_response");
  });

  it("requires empty coverage for empty text", () => {
    const emptyRequest: ProofingCheckRequest = {
      text: "",
      spans: [],
      spelling: true,
      grammar: false,
    };
    expect(
      valueOf(
        validateCheckResponse(response({ coverage: [] }), {
          request: emptyRequest,
        }),
      ).status,
    ).toBe("ok");
    expect(
      errorOf(
        validateCheckResponse(
          response({
            coverage: [coverage(0, 1)],
            dictionaryGeneration: 3,
          }),
          { request: emptyRequest },
        ),
      ),
    ).toBe("invalid_response");
  });

  it("rejects stale dictionary generations", () => {
    expect(
      errorOf(
        validateCheckResponse(
          response({
            coverage: [coverage(0, TEXT.length)],
            dictionaryGeneration: 2,
          }),
          { request },
        ),
      ),
    ).toBe("stale_dictionary_generation");
    expect(
      errorOf(
        validateCheckResponse(
          response({
            coverage: [coverage(0, TEXT.length)],
            dictionaryGeneration: 2,
          }),
          { request, dictionaryGeneration: 3 },
        ),
      ),
    ).toBe("stale_dictionary_generation");
  });

  it("recomputes the status from the request and coverage", () => {
    const ok = response({ coverage: [coverage(0, TEXT.length)] });
    expect(valueOf(validateCheckResponse(ok, { request })).status).toBe("ok");

    expect(
      errorOf(
        validateCheckResponse(
          response({ status: "partial", coverage: [coverage(0, TEXT.length)] }),
          { request },
        ),
      ),
    ).toBe("invalid_response");

    const unavailable = response({
      status: "unavailable",
      coverage: [
        coverage(0, TEXT.length, { spelling: "unavailable", qualified: false }),
      ],
    });
    expect(
      valueOf(validateCheckResponse(unavailable, { request })).status,
    ).toBe("unavailable");
  });

  it("accepts a partial response when only part of the covered text is checked", () => {
    const partial = response({
      status: "partial",
      coverage: [
        coverage(0, 10),
        coverage(10, TEXT.length, {
          spelling: "unavailable",
          qualified: false,
        }),
      ],
    });
    expect(valueOf(validateCheckResponse(partial, { request })).status).toBe(
      "partial",
    );
  });

  it("rejects checked or qualified coverage for unqualified languages", () => {
    const checkedPtPt = response({
      coverage: [coverage(0, TEXT.length, { language: "pt-PT" })],
    });
    expect(errorOf(validateCheckResponse(checkedPtPt, { request }))).toBe(
      "invalid_response",
    );

    const ptPtRequest: ProofingCheckRequest = {
      ...request,
      spans: [{ ...request.spans[0], language: "pt-PT" }],
    };
    const qualifiedUnavailable = response({
      status: "unavailable",
      coverage: [
        coverage(0, TEXT.length, {
          language: "pt-PT",
          spelling: "unavailable",
          qualified: true,
        }),
      ],
    });
    expect(
      errorOf(
        validateCheckResponse(qualifiedUnavailable, { request: ptPtRequest }),
      ),
    ).toBe("invalid_response");
  });

  it("rejects issues outside coverage, in skipped regions or across segments", () => {
    const skipped = response({
      status: "unavailable",
      coverage: [coverage(0, TEXT.length, { spelling: "skipped" })],
      issues: [issue(0, 5)],
    });
    expect(errorOf(validateCheckResponse(skipped, { request }))).toBe(
      "invalid_response",
    );

    const outside = response({
      coverage: [coverage(0, 10)],
      issues: [issue(11, 12)],
    });
    expect(errorOf(validateCheckResponse(outside, { request }))).toBe(
      "invalid_response",
    );

    const crossing = response({
      coverage: [coverage(0, 10), coverage(10, TEXT.length)],
      issues: [issue(9, 11)],
    });
    expect(errorOf(validateCheckResponse(crossing, { request }))).toBe(
      "invalid_response",
    );
  });

  it("rejects issue language mismatches and non-canonical tags", () => {
    expect(
      errorOf(
        validateCheckResponse(
          response({
            coverage: [coverage(0, TEXT.length)],
            issues: [issue(0, 5, { language: "en-US" })],
          }),
          { request },
        ),
      ),
    ).toBe("invalid_response");

    expect(
      errorOf(
        validateCheckResponse(
          response({
            coverage: [coverage(0, TEXT.length)],
            issues: [issue(0, 5, { language: "pt-br" })],
          }),
          { request },
        ),
      ),
    ).toBe("invalid_response");
  });

  it("rejects grammar issues when grammar was not checked", () => {
    expect(
      errorOf(
        validateCheckResponse(
          response({
            coverage: [coverage(0, TEXT.length)],
            issues: [issue(0, 5, { kind: "grammar" })],
          }),
          { request },
        ),
      ),
    ).toBe("invalid_response");
  });

  it("bounds suggestions and rejects malformed suggestions", () => {
    expect(
      errorOf(
        validateCheckResponse(
          response({
            coverage: [coverage(0, TEXT.length)],
            issues: [
              issue(0, 5, {
                suggestions: ["a", "b", "c", "d", "e", "f", "g"],
              }),
            ],
          }),
          { request },
        ),
      ),
    ).toBe("invalid_response");

    expect(
      errorOf(
        validateCheckResponse(
          response({
            coverage: [coverage(0, TEXT.length)],
            issues: [issue(0, 5, { suggestions: [""] })],
          }),
          { request },
        ),
      ),
    ).toBe("invalid_response");
  });

  it("rejects issue ranges that split a surrogate pair", () => {
    const emojiRequest: ProofingCheckRequest = {
      text: "Olá 😀",
      spans: [{ start: 0, end: 6, language: "pt-BR", skip: false }],
      spelling: true,
      grammar: false,
    };
    expect(
      errorOf(
        validateCheckResponse(
          response({
            coverage: [coverage(0, 6)],
            issues: [issue(4, 5)],
          }),
          { request: emojiRequest },
        ),
      ),
    ).toBe("invalid_response");
  });
});
