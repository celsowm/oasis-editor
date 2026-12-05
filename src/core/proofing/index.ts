/**
 * PF-02 proofing contracts and pure snapshot/offset adapters.
 *
 * No DOM, Solid, worker or WASM import belongs in this module tree. The worker
 * provider (PF-03) and editor controller (PF-04) consume these helpers.
 */

export {
  PROOFING_ERROR_CODES,
  PROOFING_LOCALES,
  PROOFING_MAX_PARAGRAPH_UTF8_BYTES,
  PROOFING_MAX_SUGGESTIONS,
  PROOFING_PROTOCOL,
  type ProofingCheckRequest,
  type ProofingCheckResponse,
  type ProofingCheckStatus,
  type ProofingCheckSuccess,
  type ProofingCoverage,
  type ProofingErrorCode,
  type ProofingErrorInfo,
  type ProofingErrorResponse,
  type ProofingFeatureState,
  type ProofingIssue,
  type ProofingIssueKind,
  type ProofingLocale,
  type ProofingOptions,
  type ProofingResult,
  type ProofingSpan,
} from "./contracts.js";
export {
  canonicalizeLocaleTag,
  isProofingLocale,
  normalizeProofingLocale,
  proofingLocaleInfo,
  type ProofingLocaleInfo,
} from "./locale.js";
export {
  buildParagraphCheckRequest,
  hasLoneSurrogate,
  splitsSurrogatePair,
  utf8ByteLength,
  validateCheckRequest,
  type BuildCheckRequestOptions,
} from "./request.js";
export {
  directRunProofStyle,
  projectEditorParagraph,
  type ParagraphProjection,
  type ProofRunInput,
  type ProofRunKind,
  type ProofRunStyle,
  type ProofRunStyleResolver,
} from "./projection.js";
export {
  parseCheckResponse,
  validateCheckResponse,
  type ProofingResponseContext,
} from "./response.js";
