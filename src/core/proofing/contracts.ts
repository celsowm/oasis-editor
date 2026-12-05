/**
 * PF-02 proofing transport contract.
 *
 * These types mirror the JSON boundary exported by `rust/proofing` exactly:
 * camelCase field names, UTF-16 half-open ranges and a versioned protocol. They
 * are deliberately independent of the editor document model so the same
 * contract can be used by tests, workers and future providers.
 */

export const PROOFING_PROTOCOL = 1 as const;

/** Mirrors `MAX_PARAGRAPH_BYTES` in `rust/proofing/src/engine.rs`. */
export const PROOFING_MAX_PARAGRAPH_UTF8_BYTES = 100_000;

/** Mirrors `MAX_SUGGESTIONS` in `rust/proofing/src/engine.rs`. */
export const PROOFING_MAX_SUGGESTIONS = 6;

/**
 * Locales the wrapper may dispatch. `pt-BR` is qualified; the English entries
 * use the crate's built-in word list and remain explicitly unqualified.
 */
export const PROOFING_LOCALES = ["pt-BR", "en-US", "en-GB"] as const;

export type ProofingLocale = (typeof PROOFING_LOCALES)[number];

export type ProofingFeatureState = "checked" | "skipped" | "unavailable";

export type ProofingCheckStatus = "ok" | "partial" | "unavailable";

export type ProofingIssueKind = "spelling" | "grammar";

/** Half-open UTF-16 range in the submitted paragraph text. */
export interface ProofingSpan {
  start: number;
  end: number;
  /** Canonical language tag; empty is only valid on a skipped span. */
  language: string;
  skip: boolean;
}

export interface ProofingOptions {
  ignoreUppercase?: boolean;
  ignoreNumbers?: boolean;
  ignoreInternet?: boolean;
}

export interface ProofingCheckRequest {
  text: string;
  spans: ProofingSpan[];
  spelling: boolean;
  grammar: boolean;
  suggestions?: boolean;
  listItem?: boolean;
  dictionaryGeneration?: number;
  options?: ProofingOptions;
}

export interface ProofingIssue {
  start: number;
  end: number;
  kind: ProofingIssueKind;
  language: string;
  message: string;
  suggestions: string[];
  ruleId?: string;
}

export interface ProofingCoverage {
  start: number;
  end: number;
  language: string;
  spelling: ProofingFeatureState;
  grammar: ProofingFeatureState;
  qualified: boolean;
  spellingReason?: string;
  grammarReason?: string;
}

export interface ProofingCheckSuccess {
  ok: true;
  protocol: typeof PROOFING_PROTOCOL;
  status: ProofingCheckStatus;
  issues: ProofingIssue[];
  coverage: ProofingCoverage[];
  dictionaryGeneration: number;
}

/** Error codes used by the Rust engine and the local validation adapter. */
export const PROOFING_ERROR_CODES = [
  "dictionary_decode_error",
  "dictionary_parse_error",
  "dictionary_unavailable",
  "invalid_dictionary",
  "invalid_json",
  "invalid_language",
  "invalid_request",
  "invalid_response",
  "invalid_spans",
  "invalid_text",
  "invalid_word",
  "missing_language",
  "paragraph_too_large",
  "protocol_mismatch",
  "stale_dictionary_generation",
  "unsupported_dictionary_install",
  "unsupported_language",
  "word_not_found",
] as const;

export type ProofingErrorCode =
  (typeof PROOFING_ERROR_CODES)[number] | (string & {});

export interface ProofingErrorInfo {
  code: ProofingErrorCode;
  message: string;
}

export interface ProofingErrorResponse {
  ok: false;
  protocol: typeof PROOFING_PROTOCOL;
  error: ProofingErrorInfo;
}

export type ProofingCheckResponse =
  ProofingCheckSuccess | ProofingErrorResponse;

/** Local, non-throwing result used by the pure validation helpers. */
export type ProofingResult<T> =
  { ok: true; value: T } | { ok: false; error: ProofingErrorInfo };
