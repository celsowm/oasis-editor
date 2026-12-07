/**
 * PF-04 per-editor proofing controller.
 *
 * Owns the document snapshot, the dirty-paragraph queue, bounded in-flight
 * engine requests and stale-reply rejection for one editor. It is pure
 * TypeScript: no DOM, no Solid, no direct worker access — the engine is
 * reached through the structural `ProofingControllerProvider` interface, which
 * the PF-03 `ProofingProvider` already satisfies.
 *
 * Invariants:
 * - Checking happens once per *logical* paragraph key, never per render
 *   occurrence; `updateDocument` diffs by key + content fingerprint, so only
 *   edited paragraphs (or paragraphs whose effective style inheritance
 *   changed) are re-queued.
 * - A document swap (new document id) bumps the epoch, clears the store and
 *   rejects every reply from the previous epoch.
 * - Queue entries are coalesced by key and dispatched latest-version-wins;
 *   explicit `requestCheck(..., { priority: true })` bypasses the debounce.
 * - In-flight requests are bounded (`maxInFlight`) and abortable; a reply is
 *   discarded when the paragraph version, epoch or dictionary generation no
 *   longer matches the dispatch.
 * - IME composition suppresses dispatch and marker reporting for the affected
 *   paragraphs until composition ends.
 *
 * The controller never blocks the caller: all engine work is asynchronous and
 * results land in the observable `ProofingIssueStore`.
 */

import type { EditorDocument } from "@/core/model.js";
import type {
  ProofingCheckRequest,
  ProofingCheckResponse,
  ProofingOptions,
  ProofingSuggestRequest,
  ProofingSuggestSuccess,
} from "./contracts.js";
import {
  buildProofingSnapshot,
  type ProofingSnapshotParagraph,
  type ProofingStoryZone,
} from "./document-snapshot.js";
import { isProofingOperationError, ProofingOperationError } from "./errors.js";
import {
  ProofingIssueStore,
  type ParagraphProofingState,
  type ProofingIssueStoreListener,
  type StoredProofingIssue,
} from "./issue-store.js";
import { buildParagraphCheckRequest } from "./request.js";

/**
 * Structural subset of the PF-03 provider the controller relies on. Keeping
 * this narrow lets tests substitute a deterministic fake without workers.
 */
export interface ProofingControllerProvider {
  check(
    request: ProofingCheckRequest,
    options?: { signal?: AbortSignal },
  ): Promise<ProofingCheckResponse>;
  /** Current engine dictionary/lexicon generation, if known. */
  getGeneration(): number | null;
  /** Optional lazy suggestions (PF-07); the PF-03 provider implements this. */
  suggest?(
    request: ProofingSuggestRequest,
    options?: { signal?: AbortSignal },
  ): Promise<ProofingSuggestSuccess>;
  /** Optional lexicon actions (PF-06); the PF-03 provider implements all. */
  addWord?(word: string): Promise<unknown>;
  removeWord?(word: string): Promise<unknown>;
  ignoreWord?(word: string): Promise<unknown>;
}

export interface ProofingControllerFeatureOptions {
  spelling: boolean;
  grammar: boolean;
  /** Ask the engine for suggestions alongside issues. */
  suggestions: boolean;
  options?: ProofingOptions;
}

export interface ProofingReviewStatus {
  paragraphCount: number;
  issueCount: number;
  uncheckedCount: number;
  pendingCount: number;
  partialCount: number;
  unavailableCount: number;
  skippedCount: number;
  errorCount: number;
}

export interface ProofingControllerOptions {
  provider: ProofingControllerProvider;
  store?: ProofingIssueStore;
  /** Document fallback language for runs without an explicit language. */
  fallbackLanguage?: string | null;
  features?: Partial<ProofingControllerFeatureOptions>;
  /** Debounce after enqueueing before the first dispatch. Default 250 ms. */
  debounceMs?: number;
  /** Maximum concurrent engine requests. Default 4. */
  maxInFlight?: number;
  /** Clock for `checkedAt` timestamps; injectable for deterministic tests. */
  now?: () => number;
}

export const PROOFING_CONTROLLER_DEFAULT_DEBOUNCE_MS = 250;
export const PROOFING_CONTROLLER_DEFAULT_MAX_IN_FLIGHT = 4;

const DEFAULT_FEATURES: ProofingControllerFeatureOptions = {
  spelling: true,
  grammar: false,
  suggestions: true,
};

interface ParagraphRecord {
  snapshot: ProofingSnapshotParagraph;
  /** Fingerprint of everything that changes the engine request. */
  version: string;
}

interface QueueEntry {
  key: string;
  priority: number;
  sequence: number;
}

interface InFlightEntry {
  key: string;
  version: string;
  epoch: number;
  /** Options generation at dispatch; a later setFeatures makes the reply stale. */
  optionsGeneration: number;
  generation: number | null;
  abort: AbortController;
}

/**
 * Fingerprint of the request-relevant projection: text, per-run language,
 * noProof/hidden, run kind, list participation and the fallback language.
 * Formatting that does not affect proofing (bold, color, …) is excluded, so
 * pure styling edits do not re-check the paragraph.
 */
function fingerprintParagraph(snapshot: ProofingSnapshotParagraph): string {
  // Structured JSON, not concatenation: field boundaries can never collide.
  return JSON.stringify([
    snapshot.listItem,
    snapshot.projection.fallbackLanguage ?? null,
    snapshot.projection.runs.map((run) => [
      run.text,
      run.language ?? null,
      run.noProof === true,
      run.hidden === true,
      run.kind ?? "text",
    ]),
  ]);
}

export class ProofingController {
  private readonly provider: ProofingControllerProvider;
  private readonly store: ProofingIssueStore;
  private readonly debounceMs: number;
  private readonly maxInFlight: number;
  private readonly now: () => number;
  private features: ProofingControllerFeatureOptions;
  private fallbackLanguage: string | null;

  private lastDocument: EditorDocument | null = null;
  private documentId: string | null = null;
  private epoch = 0;
  private optionsGeneration = 0;
  private readonly paragraphs = new Map<string, ParagraphRecord>();
  private readonly queue = new Map<string, QueueEntry>();
  private readonly inFlight = new Map<string, InFlightEntry>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private sequence = 0;
  private disposed = false;

  constructor(options: ProofingControllerOptions) {
    this.provider = options.provider;
    this.store = options.store ?? new ProofingIssueStore();
    this.debounceMs = Math.max(
      0,
      options.debounceMs ?? PROOFING_CONTROLLER_DEFAULT_DEBOUNCE_MS,
    );
    this.maxInFlight = Math.max(
      1,
      Math.floor(
        options.maxInFlight ?? PROOFING_CONTROLLER_DEFAULT_MAX_IN_FLIGHT,
      ),
    );
    this.now = options.now ?? ((): number => Date.now());
    this.features = { ...DEFAULT_FEATURES, ...options.features };
    this.fallbackLanguage = options.fallbackLanguage ?? null;
  }

  /** Observable result store; renderers and menus read from here. */
  get issueStore(): ProofingIssueStore {
    return this.store;
  }

  /** Monotonic document epoch; bumps on every document swap. */
  get currentEpoch(): number {
    return this.epoch;
  }

  /** Monotonic counter bumped on every feature/options change. */
  get currentOptionsGeneration(): number {
    return this.optionsGeneration;
  }

  get queuedCount(): number {
    return this.queue.size;
  }

  get inFlightCount(): number {
    return this.inFlight.size;
  }

  get paragraphCount(): number {
    return this.paragraphs.size;
  }

  get activeFeatures(): ProofingControllerFeatureOptions {
    return { ...this.features };
  }

  subscribe(listener: ProofingIssueStoreListener): () => void {
    return this.store.subscribe(listener);
  }

  getState(key: string): ParagraphProofingState | undefined {
    return this.store.get(key);
  }

  listIssues(
    options: { includeSuppressed?: boolean; includeIgnoredOnce?: boolean } = {},
  ): StoredProofingIssue[] {
    return this.store.listIssues(options);
  }

  /**
   * Current issues in logical document order (not Map insertion order), with
   * per-paragraph ranges sorted deterministically. Optionally scope to one
   * story for F7/review-pane navigation.
   */
  listIssuesInDocumentOrder(
    options: { story?: ProofingStoryZone } = {},
  ): StoredProofingIssue[] {
    const ordered: StoredProofingIssue[] = [];
    for (const [key, record] of this.paragraphs) {
      if (options.story && record.snapshot.zone !== options.story) continue;
      const state = this.store.get(key);
      if (!state || state.suppressed) continue;
      const issues = state.issues
        .filter((issue) => !this.store.isIgnoredOnce(key, issue.id))
        .sort(
          (left, right) =>
            left.start - right.start ||
            left.end - right.end ||
            left.id.localeCompare(right.id),
        );
      ordered.push(...issues);
    }
    return ordered;
  }

  /** Coverage/status for the review pane, optionally scoped to one story. */
  getReviewStatus(
    options: { story?: ProofingStoryZone } = {},
  ): ProofingReviewStatus {
    const status: ProofingReviewStatus = {
      paragraphCount: 0,
      issueCount: 0,
      uncheckedCount: 0,
      pendingCount: 0,
      partialCount: 0,
      unavailableCount: 0,
      skippedCount: 0,
      errorCount: 0,
    };
    for (const [key, record] of this.paragraphs) {
      if (options.story && record.snapshot.zone !== options.story) continue;
      status.paragraphCount += 1;
      const state = this.store.get(key);
      if (!state || state.status === "unchecked") status.uncheckedCount += 1;
      if (state?.status === "queued" || state?.status === "checking") {
        status.pendingCount += 1;
      }
      if (state?.status === "partial") status.partialCount += 1;
      if (state?.status === "unavailable") status.unavailableCount += 1;
      if (state?.status === "skipped") status.skippedCount += 1;
      if (state?.status === "error") status.errorCount += 1;
    }
    status.issueCount = this.listIssuesInDocumentOrder(options).length;
    return status;
  }

  /** One currently visible issue, or null after ignore/suppression/removal. */
  getIssue(paragraphKey: string, issueId: string): StoredProofingIssue | null {
    const state = this.store.get(paragraphKey);
    if (!state || state.suppressed) return null;
    const issue = state.issues.find((candidate) => candidate.id === issueId);
    if (!issue || this.store.isIgnoredOnce(paragraphKey, issueId)) return null;
    return issue;
  }

  /**
   * Logical hit lookup for context menus. Caret offsets at a word's right edge
   * select the issue ending there; between two adjacent issues the one starting
   * at the offset wins. Never falls back to the current selection.
   */
  findIssueAtOffset(
    paragraphKey: string,
    offset: number,
  ): StoredProofingIssue | null {
    if (!Number.isInteger(offset) || offset < 0) return null;
    const state = this.store.get(paragraphKey);
    if (!state || state.suppressed) return null;
    const issues = state.issues.filter(
      (issue) => !this.store.isIgnoredOnce(paragraphKey, issue.id),
    );
    return (
      issues.find((issue) => issue.start <= offset && offset < issue.end) ??
      issues.find((issue) => issue.start < issue.end && issue.end === offset) ??
      null
    );
  }

  /**
   * Fetch at most six lazy suggestions for a current issue. The exact word is
   * sliced from the checked projection, never from a native selection. A reply
   * arriving after the issue/text changed is rejected as `stale_issue`.
   */
  async suggest(
    paragraphKey: string,
    issueId: string,
    options: { signal?: AbortSignal } = {},
  ): Promise<string[]> {
    if (this.disposed) {
      throw new ProofingOperationError(
        "provider_disposed",
        "proofing controller was disposed",
      );
    }
    const suggest = this.provider.suggest;
    if (!suggest) {
      throw new ProofingOperationError(
        "unsupported_operation",
        "proofing provider does not support suggest",
      );
    }
    const issue = this.getIssue(paragraphKey, issueId);
    const record = this.paragraphs.get(paragraphKey);
    if (!issue || !record) {
      throw new ProofingOperationError(
        "stale_issue",
        "proofing issue is no longer current",
      );
    }
    const version = record.version;
    const text =
      record.snapshot.projection.text ??
      record.snapshot.projection.runs.map((run) => run.text).join("");
    const response = await suggest.call(
      this.provider,
      {
        word: text.slice(issue.start, issue.end),
        language: issue.language,
        max: 6,
      },
      options,
    );
    if (
      this.disposed ||
      this.paragraphs.get(paragraphKey)?.version !== version ||
      this.getIssue(paragraphKey, issueId) === null
    ) {
      throw new ProofingOperationError(
        "stale_issue",
        "proofing issue changed while suggestions were loading",
      );
    }
    return response.suggestions.slice(0, 6);
  }

  /** All known logical paragraph keys, in snapshot order. */
  keys(): string[] {
    return [...this.paragraphs.keys()];
  }

  /**
   * Rebuild the document snapshot and queue only new or changed paragraphs.
   * A new document id bumps the epoch and wipes previous results.
   */
  updateDocument(document: EditorDocument): void {
    if (this.disposed) return;
    this.lastDocument = document;
    // The very first document is not a swap; only a real id change is.
    const swapped = this.documentId !== null && document.id !== this.documentId;
    this.documentId = document.id;
    if (swapped) {
      this.epoch += 1;
      this.paragraphs.clear();
      this.queue.clear();
      this.store.clear();
      this.abortAllInFlight();
    }

    const snapshot = buildProofingSnapshot(document, {
      fallbackLanguage: this.fallbackLanguage,
    });
    const next = new Map<string, ParagraphRecord>();
    for (const entry of snapshot) {
      next.set(entry.key, {
        snapshot: entry,
        version: fingerprintParagraph(entry),
      });
    }

    for (const key of [...this.paragraphs.keys()]) {
      if (!next.has(key)) {
        this.paragraphs.delete(key);
        this.queue.delete(key);
        this.store.remove(key);
      }
    }
    for (const [key, record] of next) {
      const previous = this.paragraphs.get(key);
      this.paragraphs.set(key, record);
      if (!previous || previous.version !== record.version) {
        // Ignore Once only survives while the paragraph is unchanged.
        this.store.clearIgnoredOnce(key);
        this.enqueue(key, 0);
      }
    }
    this.schedule();
  }

  /**
   * Queue one paragraph for checking. `priority` (used by explicit review
   * actions such as F7) bypasses the debounce and dispatches immediately.
   * @returns false when the key is unknown to the current snapshot.
   */
  requestCheck(
    key: string,
    options: { priority?: boolean; reviveIgnoredOnce?: boolean } = {},
  ): boolean {
    if (this.disposed) return false;
    if (!this.paragraphs.has(key)) return false;
    const priority = options.priority === true ? 1 : 0;
    if (priority && options.reviveIgnoredOnce !== false) {
      // Check Again revives occurrences hidden by Ignore Once. F7 opts out:
      // navigation alone must never make an ignored occurrence reappear.
      this.store.clearIgnoredOnce(key);
    }
    this.enqueue(key, priority);
    if (priority) {
      this.clearTimer();
      this.flush();
    } else {
      this.schedule();
    }
    return true;
  }

  /** Queue every known paragraph (e.g. after enabling the feature). */
  requestCheckAll(options: { priority?: boolean } = {}): void {
    if (this.disposed) return;
    const priority = options.priority === true ? 1 : 0;
    if (priority) this.store.clearIgnoredOnce();
    for (const key of this.paragraphs.keys()) this.enqueue(key, priority);
    if (priority) {
      this.clearTimer();
      this.flush();
    } else {
      this.schedule();
    }
  }

  /** Change spelling/grammar/suggestion/option settings; re-checks everything. */
  setFeatures(features: Partial<ProofingControllerFeatureOptions>): void {
    if (this.disposed) return;
    const next: ProofingControllerFeatureOptions = {
      spelling: features.spelling ?? this.features.spelling,
      grammar: features.grammar ?? this.features.grammar,
      suggestions: features.suggestions ?? this.features.suggestions,
      options: features.options ?? this.features.options,
    };
    if (
      next.spelling === this.features.spelling &&
      next.grammar === this.features.grammar &&
      next.suggestions === this.features.suggestions &&
      next.options === this.features.options
    ) {
      return;
    }
    this.features = next;
    this.optionsGeneration += 1;
    this.requestCheckAll();
  }

  /** Change the document fallback language; re-projects and re-checks all. */
  setFallbackLanguage(language: string | null): void {
    if (this.disposed || language === this.fallbackLanguage) return;
    this.fallbackLanguage = language;
    if (this.lastDocument) this.updateDocument(this.lastDocument);
  }

  /**
   * IME composition over the given paragraphs: while active, queued work for
   * them is dropped and their markers are suppressed; when composition ends
   * they are re-queued.
   */
  setCompositionActive(keys: Iterable<string>, active: boolean): void {
    if (this.disposed) return;
    const list = [...keys];
    if (list.length === 0) return;
    this.store.setSuppressed(list, active);
    if (active) {
      for (const key of list) this.queue.delete(key);
    } else {
      for (const key of list) {
        if (this.paragraphs.has(key)) this.enqueue(key, 0);
      }
      this.schedule();
    }
  }

  /**
   * The engine dictionary/lexicon generation changed (word added, session
   * reset, dictionary reinstalled): re-check every paragraph that was checked
   * against a different generation.
   */
  invalidateForDictionaryGeneration(): void {
    if (this.disposed) return;
    const generation = this.provider.getGeneration();
    for (const state of this.store.entriesSnapshot()) {
      if (
        state.dictionaryGeneration !== null &&
        state.dictionaryGeneration !== generation
      ) {
        this.enqueue(state.key, 0);
      }
    }
    this.schedule();
  }

  /**
   * Ignore Once: hide one current occurrence until the paragraph text changes
   * or an explicit recheck revives it. Returns false when the paragraph or
   * issue is unknown.
   */
  ignoreOnce(paragraphKey: string, issueId: string): boolean {
    if (this.disposed) return false;
    if (!this.paragraphs.has(paragraphKey)) return false;
    return this.store.ignoreOnce(paragraphKey, issueId);
  }

  /**
   * Ignore All: suppress the normalized word for this session through the
   * engine's ignore list, then re-check paragraphs checked against the old
   * generation. Scoped to this controller's provider (per-editor worker).
   */
  async ignoreAll(word: string): Promise<void> {
    await this.lexiconAction("ignoreWord")(word);
    this.invalidateForDictionaryGeneration();
  }

  /**
   * Add to Dictionary: persists the word in the engine's user dictionary for
   * this provider session. Host/user permission and durable persistence are
   * the caller's responsibility (PF-06 does not write storage).
   */
  async addWordToDictionary(word: string): Promise<void> {
    await this.lexiconAction("addWord")(word);
    this.invalidateForDictionaryGeneration();
  }

  /** Remove a word previously added to the user dictionary. */
  async removeWordFromDictionary(word: string): Promise<void> {
    await this.lexiconAction("removeWord")(word);
    this.invalidateForDictionaryGeneration();
  }

  private lexiconAction(
    name: "addWord" | "removeWord" | "ignoreWord",
  ): (word: string) => Promise<unknown> {
    if (this.disposed) {
      throw new ProofingOperationError(
        "provider_disposed",
        "proofing controller was disposed",
      );
    }
    const action = this.provider[name];
    if (!action) {
      throw new ProofingOperationError(
        "unsupported_operation",
        `proofing provider does not support ${name}`,
      );
    }
    return action.bind(this.provider);
  }

  /** Stop all work. In-flight requests are aborted; the store is cleared. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearTimer();
    this.queue.clear();
    this.abortAllInFlight();
    this.paragraphs.clear();
    this.lastDocument = null;
    this.store.clear();
  }

  private enqueue(key: string, priority: number): void {
    const existing = this.queue.get(key);
    if (existing) {
      // Coalesce: keep the earliest position but never lower the priority.
      existing.priority = Math.max(existing.priority, priority);
      return;
    }
    this.queue.set(key, { key, priority, sequence: this.sequence });
    this.sequence += 1;
    this.store.markQueued(key);
  }

  private schedule(): void {
    if (this.disposed || this.timer !== null || this.queue.size === 0) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flush();
    }, this.debounceMs);
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private flush(): void {
    if (this.disposed) return;
    this.clearTimer();
    while (this.inFlight.size < this.maxInFlight) {
      const entry = this.takeNextDispatchable();
      if (!entry) break;
      const record = this.paragraphs.get(entry.key);
      if (!record) continue; // deleted as vanished inside takeNextDispatchable
      this.queue.delete(entry.key);
      this.dispatch(record);
    }
  }

  /**
   * Highest-priority, oldest dispatchable entry. Vanished and suppressed
   * entries are dropped; in-flight entries stay queued (their stale replies
   * re-dispatch them) but never block other paragraphs from using free
   * in-flight capacity.
   */
  private takeNextDispatchable(): QueueEntry | null {
    let best: QueueEntry | null = null;
    for (const entry of [...this.queue.values()]) {
      const record = this.paragraphs.get(entry.key);
      if (!record || this.store.get(entry.key)?.suppressed) {
        this.queue.delete(entry.key);
        continue;
      }
      if (this.inFlight.has(entry.key)) continue;
      if (
        !best ||
        entry.priority > best.priority ||
        (entry.priority === best.priority && entry.sequence < best.sequence)
      ) {
        best = entry;
      }
    }
    return best;
  }

  private dispatch(record: ParagraphRecord): void {
    const key = record.snapshot.key;
    const generation = this.provider.getGeneration();
    const build = buildParagraphCheckRequest(record.snapshot.projection, {
      spelling: this.features.spelling,
      grammar: this.features.grammar,
      suggestions: this.features.suggestions,
      listItem: record.snapshot.listItem,
      dictionaryGeneration: generation ?? undefined,
      options: this.features.options,
    });
    if (!build.ok) {
      // Refused before dispatch (size cap, missing language, invalid spans).
      this.store.setFailure(key, "skipped", build.error.code);
      return;
    }
    const abort = new AbortController();
    const inFlight: InFlightEntry = {
      key,
      version: record.version,
      epoch: this.epoch,
      optionsGeneration: this.optionsGeneration,
      generation,
      abort,
    };
    this.inFlight.set(key, inFlight);
    this.store.markChecking(key);
    void this.runCheck(build.value, inFlight);
  }

  private async runCheck(
    request: ProofingCheckRequest,
    inFlight: InFlightEntry,
  ): Promise<void> {
    try {
      const response = await this.provider.check(request, {
        signal: inFlight.abort.signal,
      });
      this.handleReply(inFlight, response);
    } catch (error) {
      if (this.isStale(inFlight)) return;
      const code = isProofingOperationError(error)
        ? error.code
        : "worker_crashed";
      this.store.setFailure(inFlight.key, "error", code);
    } finally {
      this.inFlight.delete(inFlight.key);
      // Capacity may have freed up; keep draining the queue without debounce.
      this.flush();
    }
  }

  private handleReply(
    inFlight: InFlightEntry,
    response: ProofingCheckResponse,
  ): void {
    if (this.isStale(inFlight)) return;
    // A fresh reply supersedes any queued duplicate of the same paragraph.
    this.queue.delete(inFlight.key);
    if (!response.ok) {
      if (response.error.code === "stale_dictionary_generation") {
        // The dictionary moved on between dispatch and execution. That is a
        // routing race, not a failed check: re-check against the new
        // generation instead of leaving a permanent error in the review pane.
        this.enqueue(inFlight.key, 0);
        this.schedule();
        return;
      }
      this.store.setFailure(inFlight.key, "error", response.error.code);
      return;
    }
    const currentGeneration = this.provider.getGeneration();
    if (
      (inFlight.generation !== null &&
        response.dictionaryGeneration !== inFlight.generation) ||
      (currentGeneration !== null &&
        response.dictionaryGeneration !== currentGeneration)
    ) {
      // The engine dictionary moved on before this reply landed; drop it and
      // re-check against the current generation instead of trusting it.
      this.enqueue(inFlight.key, 0);
      this.schedule();
      return;
    }
    this.store.setResult(inFlight.key, {
      issues: response.issues,
      coverage: response.coverage,
      status: response.status,
      dictionaryGeneration: response.dictionaryGeneration,
      checkedAt: this.now(),
    });
  }

  private isStale(inFlight: InFlightEntry): boolean {
    if (this.disposed) return true;
    if (inFlight.epoch !== this.epoch) return true;
    // A setFeatures after dispatch makes the reply stale even when the
    // paragraph text is unchanged; the queued re-check must survive.
    if (inFlight.optionsGeneration !== this.optionsGeneration) return true;
    const current = this.paragraphs.get(inFlight.key);
    return !current || current.version !== inFlight.version;
  }

  private abortAllInFlight(): void {
    for (const entry of this.inFlight.values()) {
      try {
        entry.abort.abort();
      } catch {
        // Abort is best effort.
      }
    }
    this.inFlight.clear();
  }
}
