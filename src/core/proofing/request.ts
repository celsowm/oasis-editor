import {
  PROOFING_MAX_PARAGRAPH_UTF8_BYTES,
  type ProofingCheckRequest,
  type ProofingOptions,
  type ProofingResult,
  type ProofingSpan,
} from "./contracts.js";
import { canonicalizeLocaleTag } from "./locale.js";
import type {
  ParagraphProjection,
  ProofRunInput,
  ProofRunKind,
} from "./projection.js";

const OBJECT_REPLACEMENT = "\uFFFC";

export interface BuildCheckRequestOptions {
  spelling?: boolean;
  grammar?: boolean;
  suggestions?: boolean;
  listItem?: boolean;
  dictionaryGeneration?: number;
  options?: ProofingOptions;
}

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

function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff;
}

function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff;
}

/** True when `index` falls between the two halves of a surrogate pair. */
export function splitsSurrogatePair(text: string, index: number): boolean {
  if (index <= 0 || index >= text.length) return false;
  return (
    isHighSurrogate(text.charCodeAt(index - 1)) &&
    isLowSurrogate(text.charCodeAt(index))
  );
}

/** Reject unpaired UTF-16 halves; they cannot round-trip through the engine. */
export function hasLoneSurrogate(text: string): boolean {
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (isHighSurrogate(code)) {
      if (index + 1 >= text.length) return true;
      const next = text.charCodeAt(index + 1);
      if (!isLowSurrogate(next)) return true;
      index += 1;
      continue;
    }
    if (isLowSurrogate(code)) return true;
  }
  return false;
}

export function utf8ByteLength(text: string): number {
  let bytes = 0;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (isHighSurrogate(code)) {
      const next = text.charCodeAt(index + 1);
      if (isLowSurrogate(next)) {
        bytes += 4;
        index += 1;
      } else {
        bytes += 3;
      }
    } else if (isLowSurrogate(code)) {
      bytes += 3;
    } else if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

function runKind(run: ProofRunInput): ProofRunKind {
  return run.kind ?? "text";
}

function isSkippedRun(run: ProofRunInput): boolean {
  return runKind(run) !== "text" || run.noProof === true || run.hidden === true;
}

function maskRunText(run: ProofRunInput): string {
  if (runKind(run) === "text" && run.hidden !== true) return run.text;
  // One sentinel per UTF-16 code unit keeps every original offset stable while
  // removing non-prose content (objects, deletions, field codes, hidden text).
  return OBJECT_REPLACEMENT.repeat(run.text.length);
}

function resolveRunLanguage(
  run: ProofRunInput,
  fallbackLanguage: string | null,
  skipped: boolean,
): ProofingResult<string> {
  const explicit = run.language?.trim() ?? "";
  const candidate = explicit || (fallbackLanguage ?? "").trim();
  if (!candidate) {
    if (skipped) return succeed("");
    return fail(
      "missing_language",
      "a checked run needs an explicit language or a document fallback",
    );
  }
  const canonical = canonicalizeLocaleTag(candidate);
  if (!canonical) {
    return fail("invalid_language", `malformed language tag: ${candidate}`);
  }
  return succeed(canonical);
}

function readBoolean(
  values: Record<string, unknown>,
  key: string,
  fallback: boolean,
): ProofingResult<boolean> {
  const value = values[key];
  if (value === undefined) return succeed(fallback);
  if (typeof value !== "boolean") {
    return fail("invalid_request", `${key} must be a boolean`);
  }
  return succeed(value);
}

function readOptionalBoolean(
  values: Record<string, unknown>,
  key: string,
): ProofingResult<boolean | undefined> {
  const value = values[key];
  if (value === undefined) return succeed(undefined);
  if (typeof value !== "boolean") {
    return fail("invalid_request", `${key} must be a boolean`);
  }
  return succeed(value);
}

function validateOptions(
  value: unknown,
): ProofingResult<ProofingOptions | undefined> {
  if (value === undefined) return succeed(undefined);
  if (!isRecord(value)) {
    return fail("invalid_request", "options must be an object");
  }
  const options: ProofingOptions = {};
  for (const key of [
    "ignoreUppercase",
    "ignoreNumbers",
    "ignoreInternet",
  ] as const) {
    const read = readOptionalBoolean(value, key);
    if (!read.ok) return read;
    if (read.value !== undefined) options[key] = read.value;
  }
  return succeed(options);
}

function validateSpanLanguage(
  language: string,
  skip: boolean,
): ProofingResult<string> {
  if (!language) {
    if (skip) return succeed("");
    return fail("invalid_language", "a checked span needs a language tag");
  }
  const canonical = canonicalizeLocaleTag(language);
  if (!canonical) {
    return fail("invalid_language", `malformed language tag: ${language}`);
  }
  // Keep the engine boundary deterministic: callers must pass the canonical
  // spelling, not a case variant the Rust allowlist would classify as Other.
  if (canonical !== language) {
    return fail(
      "invalid_language",
      `language tag ${language} must be canonicalized to ${canonical}`,
    );
  }
  return succeed(canonical);
}

/**
 * Independently validate and normalize a request at the JS boundary.
 *
 * This mirrors the Rust checks for UTF-16 boundaries, the 100,000-byte cap,
 * full partition coverage and enabled-feature flags. It returns normalized
 * defaults rather than trusting a hand-built object.
 */
export function validateCheckRequest(
  value: unknown,
): ProofingResult<ProofingCheckRequest> {
  if (!isRecord(value)) {
    return fail("invalid_request", "check request must be an object");
  }
  if (typeof value.text !== "string") {
    return fail("invalid_request", "text must be a string");
  }
  const text = value.text;
  if (hasLoneSurrogate(text)) {
    return fail("invalid_text", "text contains an unpaired UTF-16 surrogate");
  }
  if (utf8ByteLength(text) > PROOFING_MAX_PARAGRAPH_UTF8_BYTES) {
    return fail(
      "paragraph_too_large",
      `paragraph is ${utf8ByteLength(text)} UTF-8 bytes; cap is ${PROOFING_MAX_PARAGRAPH_UTF8_BYTES}`,
    );
  }

  const spelling = readBoolean(value, "spelling", true);
  if (!spelling.ok) return spelling;
  const grammar = readBoolean(value, "grammar", false);
  if (!grammar.ok) return grammar;
  if (!spelling.value && !grammar.value) {
    return fail(
      "invalid_request",
      "spelling and grammar are both disabled; refusing a meaningless all-clear",
    );
  }

  const suggestions = readOptionalBoolean(value, "suggestions");
  if (!suggestions.ok) return suggestions;
  const listItem = readOptionalBoolean(value, "listItem");
  if (!listItem.ok) return listItem;

  let dictionaryGeneration: number | undefined;
  if (value.dictionaryGeneration !== undefined) {
    if (!isNonNegativeInteger(value.dictionaryGeneration)) {
      return fail(
        "invalid_request",
        "dictionaryGeneration must be a non-negative integer",
      );
    }
    dictionaryGeneration = value.dictionaryGeneration;
  }
  const options = validateOptions(value.options);
  if (!options.ok) return options;

  const rawSpans = value.spans ?? [];
  if (!Array.isArray(rawSpans)) {
    return fail("invalid_spans", "spans must be an array");
  }

  const spans: ProofingSpan[] = [];
  for (let position = 0; position < rawSpans.length; position += 1) {
    const raw = rawSpans[position];
    if (!isRecord(raw)) {
      return fail("invalid_spans", `span ${position} must be an object`);
    }
    const { start, end } = raw;
    if (!Number.isInteger(start) || !Number.isInteger(end)) {
      return fail("invalid_spans", `span ${position} needs integer offsets`);
    }
    if (typeof start !== "number" || typeof end !== "number") {
      return fail("invalid_spans", `span ${position} needs numeric offsets`);
    }
    if (start < 0 || end > text.length || start >= end) {
      return fail(
        "invalid_spans",
        `span ${position} is empty, reversed or out of bounds: ${start}..${end}`,
      );
    }
    if (splitsSurrogatePair(text, start) || splitsSurrogatePair(text, end)) {
      return fail(
        "invalid_spans",
        `span ${position} splits a surrogate pair: ${start}..${end}`,
      );
    }
    if (typeof raw.language !== "string") {
      return fail("invalid_spans", `span ${position} needs a string language`);
    }
    const skip = raw.skip ?? false;
    if (typeof skip !== "boolean") {
      return fail("invalid_spans", `span ${position} skip must be a boolean`);
    }
    const language = validateSpanLanguage(raw.language, skip);
    if (!language.ok) return language;
    spans.push({ start, end, language: language.value, skip });
  }

  if (text.length === 0) {
    if (spans.length > 0) {
      return fail("invalid_spans", "empty text must not carry spans");
    }
  } else {
    if (spans.length === 0) {
      return fail(
        "invalid_spans",
        "non-empty text requires a contiguous span partition covering 100%",
      );
    }
    let expectedStart = 0;
    for (let position = 0; position < spans.length; position += 1) {
      const span = spans[position];
      if (span.start !== expectedStart) {
        return fail(
          "invalid_spans",
          `span ${position} starts at ${span.start} but the partition expects ${expectedStart}`,
        );
      }
      expectedStart = span.end;
    }
    if (expectedStart !== text.length) {
      return fail(
        "invalid_spans",
        `partition covers 0..${expectedStart} but text is 0..${text.length}`,
      );
    }
  }

  return succeed({
    text,
    spans,
    spelling: spelling.value,
    grammar: grammar.value,
    ...(suggestions.value === undefined
      ? {}
      : { suggestions: suggestions.value }),
    ...(listItem.value === undefined ? {} : { listItem: listItem.value }),
    ...(dictionaryGeneration === undefined ? {} : { dictionaryGeneration }),
    ...(options.value === undefined ? {} : { options: options.value }),
  });
}

/**
 * Build a complete check request from one paragraph projection.
 *
 * Adjacent runs with the same canonical language and skip state are merged so a
 * word split between formatting runs stays one word. Non-prose runs are masked
 * with one object-replacement character per UTF-16 unit, preserving every
 * offset in the paragraph.
 */
export function buildParagraphCheckRequest(
  projection: ParagraphProjection,
  options: BuildCheckRequestOptions = {},
): ProofingResult<ProofingCheckRequest> {
  if (!projection || typeof projection.paragraphKey !== "string") {
    return fail("invalid_request", "paragraphKey must be a string");
  }
  if (!Array.isArray(projection.runs)) {
    return fail("invalid_request", "runs must be an array");
  }

  const source = projection.runs.map((run) => run.text).join("");
  if (projection.text !== undefined && projection.text !== source) {
    return fail(
      "invalid_request",
      "projection.text does not match the concatenated runs",
    );
  }

  const fallback = projection.fallbackLanguage?.trim() ?? "";
  let fallbackCanonical: string | null = null;
  if (fallback) {
    fallbackCanonical = canonicalizeLocaleTag(fallback);
    if (!fallbackCanonical) {
      return fail(
        "invalid_language",
        `malformed fallback language tag: ${fallback}`,
      );
    }
  }

  let text = "";
  const spans: ProofingSpan[] = [];
  for (const run of projection.runs) {
    if (typeof run.text !== "string") {
      return fail("invalid_request", "run text must be a string");
    }
    if (run.text.length === 0) continue;
    const skipped = isSkippedRun(run);
    const language = resolveRunLanguage(run, fallbackCanonical, skipped);
    if (!language.ok) return language;

    const start = text.length;
    text += maskRunText(run);
    const end = text.length;
    const previous = spans[spans.length - 1];
    if (
      previous &&
      previous.language === language.value &&
      previous.skip === skipped
    ) {
      previous.end = end;
    } else {
      spans.push({ start, end, language: language.value, skip: skipped });
    }
  }

  return validateCheckRequest({
    text,
    spans,
    spelling: options.spelling ?? true,
    grammar: options.grammar ?? false,
    suggestions: options.suggestions,
    listItem: options.listItem,
    dictionaryGeneration: options.dictionaryGeneration,
    options: options.options,
  });
}
