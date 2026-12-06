/**
 * Proofing core: PF-02 contracts/adapters plus the PF-03 worker provider.
 *
 * Everything here is side-effect free at import time. The worker provider and
 * its dictionary manager only touch Worker, IndexedDB or fetch on the first
 * action, so SSR and hosts that never enable proofing stay unaffected.
 */

export {
  PROOFING_ERROR_CODES,
  PROOFING_LOCALES,
  PROOFING_MAX_PARAGRAPH_UTF8_BYTES,
  PROOFING_MAX_SUGGESTIONS,
  PROOFING_PROTOCOL,
  type ProofingCheckRequest,
  type ProofingCheckResponse,
  type ProofingDictionaryStatusSuccess,
  type ProofingEngineInfo,
  type ProofingLoadDictionarySuccess,
  type ProofingResetSessionSuccess,
  type ProofingSuggestRequest,
  type ProofingSuggestSuccess,
  type ProofingWordAction,
  type ProofingWordActionSuccess,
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
export {
  parseDictionaryStatus,
  parseEngineEnvelope,
  parseEngineInfo,
  parseLoadDictionaryResponse,
  parseResetSessionResponse,
  parseSuggestResponse,
  parseWordActionResponse,
  type DictionaryStatusContext,
} from "./engine-responses.js";
export {
  ProofingOperationError,
  isProofingOperationError,
  proofingErrorInfo,
} from "./errors.js";
export {
  dictionaryCacheKey,
  validateDictionaryManifest,
  type ProofingDictionaryFileSpec,
  type ProofingDictionaryLicense,
  type ProofingDictionaryLocaleSpec,
  type ProofingDictionaryManifest,
} from "./dictionary-manifest.js";
export {
  createFallbackDictionaryStore,
  createMemoryDictionaryStore,
  type DictionaryStore,
  type StoredDictionary,
} from "./dictionary-store.js";
export {
  createIndexedDbDictionaryStore,
  type IndexedDbDictionaryStoreOptions,
} from "./dictionary-idb-store.js";
export {
  ProofingDictionaryManager,
  type DictionaryDigest,
  type DictionaryFetch,
  type DictionaryFetchResponse,
  type DictionaryInstaller,
  type DictionaryLoadPhase,
  type DictionaryManagerOptions,
  type DictionarySource,
  type ProofingDictionaryReady,
  type ProofingDictionaryStatus,
} from "./dictionary-manager.js";
export {
  PT_BR_DICTIONARY,
  createPtBrDictionaryManifest,
  type PtBrDictionaryManifestOptions,
} from "./dictionary-preset.js";
export {
  ProofingProvider,
  type ProofingProviderOptions,
  type ProofingProviderStatus,
  type ProofingRequestOptions,
  type ProofingStatusListener,
} from "./provider.js";
export {
  createProofingProvider,
  type CreateProofingProviderOptions,
} from "./create-provider.js";
export {
  createModuleProofingWorker,
  createUrlProofingWorker,
} from "./worker-factory.js";
export {
  isProofingWorkerRequest,
  isProofingWorkerResponse,
  workerFailure,
  workerSuccess,
  type ProofingWorkerBootConfig,
  type ProofingWorkerFactory,
  type ProofingWorkerFailure,
  type ProofingWorkerLike,
  type ProofingWorkerRequest,
  type ProofingWorkerResponse,
  type ProofingWorkerState,
  type ProofingWorkerSuccess,
} from "./worker-protocol.js";
export {
  handleEngineRequest,
  type ProofingWasmEngine,
} from "./worker-handler.js";
export {
  buildProofingSnapshot,
  type ProofingSnapshotOptions,
  type ProofingSnapshotParagraph,
  type ProofingStoryZone,
} from "./document-snapshot.js";
export {
  PROOFING_ISSUE_STORE_DEFAULT_MAX_ENTRIES,
  ProofingIssueStore,
  type ParagraphProofingState,
  type ProofingIssueStoreListener,
  type ProofingIssueStoreOptions,
  type ProofingParagraphStatus,
  type SetParagraphResultInput,
  type StoredProofingIssue,
} from "./issue-store.js";
export {
  PROOFING_CONTROLLER_DEFAULT_DEBOUNCE_MS,
  PROOFING_CONTROLLER_DEFAULT_MAX_IN_FLIGHT,
  ProofingController,
  type ProofingControllerFeatureOptions,
  type ProofingControllerOptions,
  type ProofingControllerProvider,
  type ProofingReviewStatus,
} from "./controller.js";
export {
  clearProofingLanguage,
  setProofingLanguage,
  type ProofingLanguageField,
} from "./language.js";
export {
  findProofingNavigationTarget,
  type ProofingNavigationDirection,
  type ProofingNavigationReference,
  type ProofingNavigationResult,
} from "./navigation.js";
export {
  applyProofingCorrection,
  type ProofingCorrectionErrorCode,
  type ProofingCorrectionInput,
  type ProofingCorrectionSuccess,
} from "./correction.js";
