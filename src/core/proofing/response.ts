import {
  PROOFING_MAX_SUGGESTIONS,
  PROOFING_PROTOCOL,
  type ProofingCheckRequest,
  type ProofingCheckResponse,
  type ProofingCheckStatus,
  type ProofingCheckSuccess,
  type ProofingCoverage,
  type ProofingFeatureState,
  type ProofingIssue,
  type ProofingResult,
} from "./contracts.js";
import { canonicalizeLocaleTag, normalizeProofingLocale } from "./locale.js";
import { hasLoneSurrogate, splitsSurrogatePair } from "./request.js";

export interface ProofingResponseContext {
  /** The request that produced this response, when available. */
  request?: ProofingCheckRequest;
  /** Source text. Defaults to the request text. */
  text?: string;
  /** Generation expected by the caller. */
  dictionaryGeneration?: number;
}

const FEATURE_STATES: readonly ProofingFeatureState[] = [
  "checked",
  "skipped",
  "unavailable",
];

const CHECK_STATUSES: readonly ProofingCheckStatus[] = [
  "ok",
  "partial",
  "unavailable",
];

function fail<T>(code: string, message: string): ProofingResult<T> {
  return { ok: false, error: { code, message } };
}

function succeed<T>(value: T): ProofingResult<T> {
  return { ok: true, value };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isFeatureState(value: unknown): value is ProofingFeatureState {
  return FEATURE_STATES.includes(value as ProofingFeatureState);
}

function isCheckStatus(value: unknown): value is ProofingCheckStatus {
  return CHECK_STATUSES.includes(value as ProofingCheckStatus);
}

function expectedStatus(
  request: ProofingCheckRequest,
  coverage: readonly ProofingCoverage[],
): ProofingCheckStatus {
  // Rust reports empty text as a successful empty result, not "unavailable".
  if (request.text.length === 0) return "ok";
  const states: ProofingFeatureState[] = [];
  for (const entry of coverage) {
    if (request.spelling) states.push(entry.spelling);
    if (request.grammar) states.push(entry.grammar);
  }
  const anyChecked = states.includes("checked");
  if (!anyChecked) return "unavailable";
  return states.every((state) => state === "checked") ? "ok" : "partial";
}

function validateCoverage(
  raw: unknown,
  text: string | null,
): ProofingResult<ProofingCoverage[]> {
  if (!Array.isArray(raw)) {
    return fail("invalid_response", "coverage must be an array");
  }
  const coverage: ProofingCoverage[] = [];
  let expectedStart = 0;
  for (let position = 0; position < raw.length; position += 1) {
    const entry = raw[position];
    if (!isRecord(entry)) {
      return fail("invalid_response", `coverage ${position} must be an object`);
    }
    const { start, end } = entry;
    if (
      typeof start !== "number" ||
      typeof end !== "number" ||
      !Number.isInteger(start) ||
      !Number.isInteger(end)
    ) {
      return fail(
        "invalid_response",
        `coverage ${position} needs integer offsets`,
      );
    }
    if (start < 0 || start >= end) {
      return fail(
        "invalid_response",
        `coverage ${position} is empty, reversed or negative: ${start}..${end}`,
      );
    }
    if (text !== null && end > text.length) {
      return fail(
        "invalid_response",
        `coverage ${position} is out of bounds: ${start}..${end}`,
      );
    }
    if (
      text !== null &&
      (splitsSurrogatePair(text, start) || splitsSurrogatePair(text, end))
    ) {
      return fail(
        "invalid_response",
        `coverage ${position} splits a surrogate pair`,
      );
    }
    if (start !== expectedStart) {
      return fail(
        "invalid_response",
        `coverage ${position} starts at ${start} but the partition expects ${expectedStart}`,
      );
    }
    if (!isFeatureState(entry.spelling) || !isFeatureState(entry.grammar)) {
      return fail(
        "invalid_response",
        `coverage ${position} has an unknown feature state`,
      );
    }
    if (typeof entry.language !== "string") {
      return fail(
        "invalid_response",
        `coverage ${position} needs a string language`,
      );
    }
    if (typeof entry.qualified !== "boolean") {
      return fail(
        "invalid_response",
        `coverage ${position} needs a boolean qualified flag`,
      );
    }
    for (const reasonKey of ["spellingReason", "grammarReason"] as const) {
      const reason = entry[reasonKey];
      if (reason !== undefined && typeof reason !== "string") {
        return fail(
          "invalid_response",
          `coverage ${position}.${reasonKey} must be a string`,
        );
      }
    }
    const spellingReason = entry.spellingReason as string | undefined;
    const grammarReason = entry.grammarReason as string | undefined;
    if (
      (entry.spelling === "checked" || entry.grammar === "checked") &&
      (!entry.language ||
        canonicalizeLocaleTag(entry.language) !== entry.language ||
        normalizeProofingLocale(entry.language) === null)
    ) {
      return fail(
        "invalid_response",
        `coverage ${position} is checked but has an unqualified language`,
      );
    }
    if (
      entry.qualified &&
      (normalizeProofingLocale(entry.language) === null ||
        entry.spelling === "unavailable" ||
        entry.grammar === "unavailable")
    ) {
      return fail(
        "invalid_response",
        `coverage ${position} claims qualification without a checked locale`,
      );
    }
    expectedStart = end;
    coverage.push({
      start,
      end,
      language: entry.language,
      spelling: entry.spelling,
      grammar: entry.grammar,
      qualified: entry.qualified,
      ...(spellingReason === undefined ? {} : { spellingReason }),
      ...(grammarReason === undefined ? {} : { grammarReason }),
    });
  }

  if (text === null) {
    if (coverage.length > 0 && coverage[0].start !== 0) {
      return fail("invalid_response", "coverage must start at 0");
    }
  } else if (text.length === 0) {
    if (coverage.length > 0) {
      return fail("invalid_response", "empty text must have empty coverage");
    }
  } else {
    if (coverage.length === 0) {
      return fail(
        "invalid_response",
        "non-empty text requires coverage for the full paragraph",
      );
    }
    if (expectedStart !== text.length) {
      return fail(
        "invalid_response",
        `coverage covers 0..${expectedStart} but text is 0..${text.length}`,
      );
    }
  }

  return succeed(coverage);
}

function validateIssue(
  raw: unknown,
  position: number,
  coverage: readonly ProofingCoverage[],
  text: string | null,
): ProofingResult<ProofingIssue> {
  if (!isRecord(raw)) {
    return fail("invalid_response", `issue ${position} must be an object`);
  }
  const { start, end } = raw;
  if (
    typeof start !== "number" ||
    typeof end !== "number" ||
    !Number.isInteger(start) ||
    !Number.isInteger(end)
  ) {
    return fail("invalid_response", `issue ${position} needs integer offsets`);
  }
  if (start < 0 || start >= end) {
    return fail(
      "invalid_response",
      `issue ${position} is empty, reversed or negative: ${start}..${end}`,
    );
  }
  if (text !== null) {
    if (end > text.length) {
      return fail(
        "invalid_response",
        `issue ${position} is out of bounds: ${start}..${end}`,
      );
    }
    if (splitsSurrogatePair(text, start) || splitsSurrogatePair(text, end)) {
      return fail(
        "invalid_response",
        `issue ${position} splits a surrogate pair`,
      );
    }
  }
  if (raw.kind !== "spelling" && raw.kind !== "grammar") {
    return fail("invalid_response", `issue ${position} has an unknown kind`);
  }
  if (typeof raw.language !== "string" || !raw.language) {
    return fail("invalid_response", `issue ${position} needs a language`);
  }
  if (canonicalizeLocaleTag(raw.language) !== raw.language) {
    return fail(
      "invalid_response",
      `issue ${position} has a non-canonical language`,
    );
  }
  if (typeof raw.message !== "string") {
    return fail("invalid_response", `issue ${position} needs a message`);
  }
  if (!Array.isArray(raw.suggestions)) {
    return fail(
      "invalid_response",
      `issue ${position} needs a suggestions array`,
    );
  }
  if (raw.suggestions.length > PROOFING_MAX_SUGGESTIONS) {
    return fail(
      "invalid_response",
      `issue ${position} has more than ${PROOFING_MAX_SUGGESTIONS} suggestions`,
    );
  }
  const suggestions: string[] = [];
  for (const suggestion of raw.suggestions) {
    if (typeof suggestion !== "string" || suggestion.length === 0) {
      return fail(
        "invalid_response",
        `issue ${position} has a non-string or empty suggestion`,
      );
    }
    suggestions.push(suggestion);
  }
  if (raw.ruleId !== undefined && typeof raw.ruleId !== "string") {
    return fail(
      "invalid_response",
      `issue ${position}.ruleId must be a string`,
    );
  }

  const container = coverage.find(
    (entry) => entry.start <= start && end <= entry.end,
  );
  if (!container) {
    return fail(
      "invalid_response",
      `issue ${position} is outside the reported coverage`,
    );
  }
  if (container.language !== raw.language) {
    return fail(
      "invalid_response",
      `issue ${position} language does not match its coverage segment`,
    );
  }
  const state =
    raw.kind === "spelling" ? container.spelling : container.grammar;
  if (state !== "checked") {
    return fail(
      "invalid_response",
      `issue ${position} is in a ${state} ${raw.kind} segment`,
    );
  }

  return succeed({
    start,
    end,
    kind: raw.kind,
    language: raw.language,
    message: raw.message,
    suggestions,
    ...(raw.ruleId === undefined ? {} : { ruleId: raw.ruleId }),
  });
}

/**
 * Validate a successful check response against the request that produced it.
 *
 * Besides shape checks, this independently enforces the rules the Rust side
 * promises: full coverage, canonical languages, in-bounds UTF-16 issue ranges,
 * no issues in skipped/unavailable regions, bounded suggestions, matching
 * generations and a truthful status. An engine error response is surfaced as
 * `{ ok: false, error }`.
 */
export function validateCheckResponse(
  value: unknown,
  context: ProofingResponseContext = {},
): ProofingResult<ProofingCheckSuccess> {
  if (!isRecord(value)) {
    return fail("invalid_response", "check response must be an object");
  }
  if (value.protocol !== PROOFING_PROTOCOL) {
    return fail(
      "protocol_mismatch",
      `expected protocol ${PROOFING_PROTOCOL}, got ${String(value.protocol)}`,
    );
  }
  if (value.ok === false) {
    if (!isRecord(value.error)) {
      return fail("invalid_response", "error response needs an error object");
    }
    if (typeof value.error.code !== "string" || !value.error.code) {
      return fail("invalid_response", "error response needs a string code");
    }
    if (
      typeof value.error.message !== "string" ||
      value.error.message.length === 0
    ) {
      return fail("invalid_response", "error response needs a message");
    }
    return fail(value.error.code, value.error.message);
  }
  if (value.ok !== true) {
    return fail("invalid_response", "response needs a boolean ok field");
  }
  if (!isCheckStatus(value.status)) {
    return fail("invalid_response", "response has an unknown status");
  }
  if (!isNonNegativeInteger(value.dictionaryGeneration)) {
    return fail(
      "invalid_response",
      "dictionaryGeneration must be a non-negative integer",
    );
  }

  const request = context.request;
  const text = context.text ?? request?.text ?? null;
  if (text !== null && hasLoneSurrogate(text)) {
    return fail("invalid_text", "response context text has a lone surrogate");
  }

  const expectedGeneration =
    context.dictionaryGeneration ?? request?.dictionaryGeneration;
  if (
    expectedGeneration !== undefined &&
    value.dictionaryGeneration !== expectedGeneration
  ) {
    return fail(
      "stale_dictionary_generation",
      `response generation ${value.dictionaryGeneration} does not match ${expectedGeneration}`,
    );
  }

  const coverage = validateCoverage(value.coverage, text);
  if (!coverage.ok) return coverage;

  if (!Array.isArray(value.issues)) {
    return fail("invalid_response", "issues must be an array");
  }
  const issues: ProofingIssue[] = [];
  for (let position = 0; position < value.issues.length; position += 1) {
    const issue = validateIssue(
      value.issues[position],
      position,
      coverage.value,
      text,
    );
    if (!issue.ok) return issue;
    issues.push(issue.value);
  }

  if (text !== null && text.length === 0 && issues.length > 0) {
    return fail("invalid_response", "empty text must not carry issues");
  }

  if (request) {
    const expected = expectedStatus(request, coverage.value);
    if (value.status !== expected) {
      return fail(
        "invalid_response",
        `status ${value.status} does not match coverage (${expected})`,
      );
    }
  }

  return succeed({
    ok: true,
    protocol: PROOFING_PROTOCOL,
    status: value.status,
    issues,
    coverage: coverage.value,
    dictionaryGeneration: value.dictionaryGeneration,
  });
}

/**
 * Parse the engine's JSON string and validate its shape.
 *
 * A typed engine error is returned as a successful parse of an error response;
 * malformed JSON or a wrong protocol is a local `{ ok: false }` result.
 */
export function parseCheckResponse(
  json: string,
): ProofingResult<ProofingCheckResponse> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return fail("invalid_json", "check response is not valid JSON");
  }
  if (!isRecord(parsed)) {
    return fail("invalid_response", "check response must be an object");
  }
  if (parsed.protocol !== PROOFING_PROTOCOL) {
    return fail(
      "protocol_mismatch",
      `expected protocol ${PROOFING_PROTOCOL}, got ${String(parsed.protocol)}`,
    );
  }
  if (parsed.ok === false) {
    const validated = validateCheckResponse(parsed);
    if (validated.ok) {
      return fail("invalid_response", "error response was not rejected");
    }
    return succeed({
      ok: false,
      protocol: PROOFING_PROTOCOL,
      error: validated.error,
    });
  }
  const validated = validateCheckResponse(parsed);
  return validated.ok ? succeed(validated.value) : validated;
}
