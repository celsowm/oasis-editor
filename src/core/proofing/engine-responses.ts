import {
  PROOFING_PROTOCOL,
  type ProofingDictionaryStatusSuccess,
  type ProofingEngineInfo,
  type ProofingErrorInfo,
  type ProofingErrorResponse,
  type ProofingLoadDictionarySuccess,
  type ProofingResetSessionSuccess,
  type ProofingResult,
  type ProofingSuggestSuccess,
  type ProofingWordAction,
  type ProofingWordActionSuccess,
} from "./contracts.js";
import { canonicalizeLocaleTag } from "./locale.js";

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

/**
 * Parse the common envelope shared by every engine entry point and surface a
 * typed engine error. Returns the object on success so each entry point can
 * validate its own fields.
 */
export function parseEngineEnvelope(
  json: string,
): ProofingResult<Record<string, unknown>> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json) as unknown;
  } catch {
    return fail("invalid_json", "engine response is not valid JSON");
  }
  if (!isRecord(parsed)) {
    return fail("invalid_response", "engine response must be an object");
  }
  if (parsed.protocol !== PROOFING_PROTOCOL) {
    return fail(
      "protocol_mismatch",
      `expected protocol ${PROOFING_PROTOCOL}, got ${String(parsed.protocol)}`,
    );
  }
  if (parsed.ok === false) {
    if (!isRecord(parsed.error)) {
      return fail("invalid_response", "error response needs an error object");
    }
    if (
      typeof parsed.error.code !== "string" ||
      !parsed.error.code ||
      typeof parsed.error.message !== "string" ||
      !parsed.error.message
    ) {
      return fail(
        "invalid_response",
        "error response needs a code and message",
      );
    }
    return fail(parsed.error.code, parsed.error.message);
  }
  if (parsed.ok !== true) {
    return fail("invalid_response", "response needs a boolean ok field");
  }
  return succeed(parsed);
}

function engineErrorResult<T>(
  result: ProofingResult<Record<string, unknown>>,
): ProofingResult<T> {
  return result.ok ? fail("invalid_response", "unreachable") : result;
}

export function parseEngineInfo(
  json: string,
): ProofingResult<ProofingEngineInfo> {
  const parsed = parseEngineEnvelope(json);
  if (!parsed.ok) return engineErrorResult(parsed);
  const value = parsed.value;
  if (value.apiVersion !== PROOFING_PROTOCOL) {
    return fail(
      "protocol_mismatch",
      `apiVersion ${String(value.apiVersion)} does not match ${PROOFING_PROTOCOL}`,
    );
  }
  if (typeof value.wrapperVersion !== "string" || !value.wrapperVersion) {
    return fail("invalid_response", "engine info needs wrapperVersion");
  }
  if (!isRecord(value.engines)) {
    return fail("invalid_response", "engine info needs an engines object");
  }
  const { craftProof, craftLibsRevision, i18nEmbedded } = value.engines;
  if (
    typeof craftProof !== "string" ||
    typeof craftLibsRevision !== "string" ||
    typeof i18nEmbedded !== "boolean"
  ) {
    return fail("invalid_response", "engine info engines object is malformed");
  }
  if (!Array.isArray(value.locales)) {
    return fail("invalid_response", "engine info needs a locales array");
  }
  const locales: ProofingEngineInfo["locales"] = [];
  for (const [position, entry] of value.locales.entries()) {
    if (!isRecord(entry)) {
      return fail("invalid_response", `locale ${position} must be an object`);
    }
    if (
      typeof entry.tag !== "string" ||
      canonicalizeLocaleTag(entry.tag) !== entry.tag
    ) {
      return fail(
        "invalid_response",
        `locale ${position} has a non-canonical tag`,
      );
    }
    if (
      typeof entry.qualified !== "boolean" ||
      typeof entry.spelling !== "string" ||
      typeof entry.grammar !== "string"
    ) {
      return fail("invalid_response", `locale ${position} is malformed`);
    }
    locales.push({
      tag: entry.tag,
      qualified: entry.qualified,
      spelling: entry.spelling,
      grammar: entry.grammar,
    });
  }
  return succeed({
    ok: true,
    protocol: PROOFING_PROTOCOL,
    apiVersion: PROOFING_PROTOCOL,
    wrapperVersion: value.wrapperVersion,
    engines: {
      craftProof,
      craftLibsRevision,
      i18nEmbedded,
    },
    locales,
  });
}

export interface DictionaryStatusContext {
  locale?: string;
}

export function parseDictionaryStatus(
  json: string,
  context: DictionaryStatusContext = {},
): ProofingResult<ProofingDictionaryStatusSuccess> {
  const parsed = parseEngineEnvelope(json);
  if (!parsed.ok) return engineErrorResult(parsed);
  const value = parsed.value;
  if (typeof value.locale !== "string" || !value.locale) {
    return fail("invalid_response", "dictionary status needs a locale");
  }
  if (canonicalizeLocaleTag(value.locale) !== value.locale) {
    return fail(
      "invalid_response",
      "dictionary status has a non-canonical locale",
    );
  }
  if (
    context.locale !== undefined &&
    canonicalizeLocaleTag(context.locale) !== value.locale
  ) {
    return fail(
      "invalid_response",
      `dictionary status returned ${value.locale} for ${context.locale}`,
    );
  }
  if (typeof value.qualified !== "boolean") {
    return fail("invalid_response", "dictionary status needs a qualified flag");
  }
  if (typeof value.installed !== "boolean") {
    return fail(
      "invalid_response",
      "dictionary status needs an installed flag",
    );
  }
  if (!isNonNegativeInteger(value.generation)) {
    return fail(
      "invalid_response",
      "dictionary status needs a non-negative generation",
    );
  }
  if (value.dictionary !== null && typeof value.dictionary !== "string") {
    return fail(
      "invalid_response",
      "dictionary status dictionary must be a string or null",
    );
  }
  if (
    (value.spelling !== "checked" && value.spelling !== "unavailable") ||
    (value.grammar !== "checked" && value.grammar !== "unavailable")
  ) {
    return fail(
      "invalid_response",
      "dictionary status has an unknown feature state",
    );
  }
  return succeed({
    ok: true,
    protocol: PROOFING_PROTOCOL,
    locale: value.locale as ProofingDictionaryStatusSuccess["locale"],
    qualified: value.qualified,
    installed: value.installed,
    generation: value.generation,
    dictionary: value.dictionary as string | null,
    spelling: value.spelling,
    grammar: value.grammar,
  });
}

function parseLoadDictionary(
  json: string,
): ProofingResult<ProofingLoadDictionarySuccess> {
  const parsed = parseEngineEnvelope(json);
  if (!parsed.ok) return engineErrorResult(parsed);
  const value = parsed.value;
  if (value.installed !== true) {
    return fail(
      "invalid_response",
      "load_dictionary must report installed:true",
    );
  }
  if (typeof value.locale !== "string" || !value.locale) {
    return fail("invalid_response", "load_dictionary needs a locale");
  }
  if (canonicalizeLocaleTag(value.locale) !== value.locale) {
    return fail(
      "invalid_response",
      "load_dictionary has a non-canonical locale",
    );
  }
  if (typeof value.dictionary !== "string" || !value.dictionary) {
    return fail("invalid_response", "load_dictionary needs a dictionary name");
  }
  if (!isNonNegativeInteger(value.generation) || value.generation === 0) {
    return fail(
      "invalid_response",
      "load_dictionary needs a positive generation",
    );
  }
  if (
    value.spelling !== "checked" ||
    value.grammar !== "checked" ||
    typeof value.qualified !== "boolean"
  ) {
    return fail("invalid_response", "load_dictionary readiness is malformed");
  }
  return succeed({
    ok: true,
    protocol: PROOFING_PROTOCOL,
    locale: value.locale as ProofingLoadDictionarySuccess["locale"],
    installed: true,
    dictionary: value.dictionary,
    generation: value.generation,
    spelling: "checked",
    grammar: "checked",
    qualified: value.qualified,
  });
}

export { parseLoadDictionary as parseLoadDictionaryResponse };

export function parseSuggestResponse(
  json: string,
  context: { word?: string; language?: string } = {},
): ProofingResult<ProofingSuggestSuccess> {
  const parsed = parseEngineEnvelope(json);
  if (!parsed.ok) return engineErrorResult(parsed);
  const value = parsed.value;
  if (typeof value.word !== "string" || !value.word) {
    return fail("invalid_response", "suggest response needs a word");
  }
  if (context.word !== undefined && value.word !== context.word.trim()) {
    return fail(
      "invalid_response",
      `suggest response word ${value.word} does not match ${context.word}`,
    );
  }
  if (typeof value.language !== "string" || !value.language) {
    return fail("invalid_response", "suggest response needs a language");
  }
  if (canonicalizeLocaleTag(value.language) !== value.language) {
    return fail(
      "invalid_response",
      "suggest response has a non-canonical language",
    );
  }
  if (
    context.language !== undefined &&
    canonicalizeLocaleTag(context.language) !== value.language
  ) {
    return fail(
      "invalid_response",
      `suggest response language ${value.language} does not match ${context.language}`,
    );
  }
  if (typeof value.qualified !== "boolean") {
    return fail("invalid_response", "suggest response needs a qualified flag");
  }
  if (!Array.isArray(value.suggestions)) {
    return fail("invalid_response", "suggest response needs suggestions");
  }
  const suggestions: string[] = [];
  for (const suggestion of value.suggestions) {
    if (typeof suggestion !== "string" || suggestion.length === 0) {
      return fail(
        "invalid_response",
        "suggest response has a non-string or empty suggestion",
      );
    }
    suggestions.push(suggestion);
  }
  return succeed({
    ok: true,
    protocol: PROOFING_PROTOCOL,
    word: value.word,
    language: value.language as ProofingSuggestSuccess["language"],
    qualified: value.qualified,
    suggestions,
  });
}

export function parseWordActionResponse(
  json: string,
  action: ProofingWordAction,
): ProofingResult<ProofingWordActionSuccess> {
  const parsed = parseEngineEnvelope(json);
  if (!parsed.ok) return engineErrorResult(parsed);
  const value = parsed.value;
  if (value.action !== action) {
    return fail(
      "invalid_response",
      `expected action ${action}, got ${String(value.action)}`,
    );
  }
  if (typeof value.word !== "string" || !value.word) {
    return fail("invalid_response", "word action needs a word");
  }
  if (!isNonNegativeInteger(value.generation)) {
    return fail(
      "invalid_response",
      "word action needs a non-negative generation",
    );
  }
  return succeed({
    ok: true,
    protocol: PROOFING_PROTOCOL,
    action,
    word: value.word,
    generation: value.generation,
  });
}

export function parseResetSessionResponse(
  json: string,
): ProofingResult<ProofingResetSessionSuccess> {
  const parsed = parseEngineEnvelope(json);
  if (!parsed.ok) return engineErrorResult(parsed);
  const value = parsed.value;
  if (!isNonNegativeInteger(value.sessionGeneration)) {
    return fail(
      "invalid_response",
      "reset session needs a non-negative sessionGeneration",
    );
  }
  if (!isNonNegativeInteger(value.removedWords)) {
    return fail(
      "invalid_response",
      "reset session needs a non-negative removedWords",
    );
  }
  if (typeof value.ignoredWordsCleared !== "boolean") {
    return fail(
      "invalid_response",
      "reset session needs an ignoredWordsCleared flag",
    );
  }
  if (typeof value.note !== "string") {
    return fail("invalid_response", "reset session needs a note");
  }
  if (!isNonNegativeInteger(value.generation)) {
    return fail(
      "invalid_response",
      "reset session needs a non-negative generation",
    );
  }
  return succeed({
    ok: true,
    protocol: PROOFING_PROTOCOL,
    sessionGeneration: value.sessionGeneration,
    removedWords: value.removedWords,
    ignoredWordsCleared: value.ignoredWordsCleared,
    note: value.note,
    generation: value.generation,
  });
}

export function engineErrorResponse(
  error: ProofingErrorInfo,
): ProofingErrorResponse {
  return {
    ok: false as const,
    protocol: PROOFING_PROTOCOL,
    error,
  };
}
