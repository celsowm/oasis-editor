/**
 * Transient, observable store for proofing results.
 *
 * The store holds the *current* issues and coverage per logical paragraph.
 * It owns no history, is never serialized into the document and is bounded:
 * once the configured capacity is exceeded the least recently written entries
 * are evicted (entries currently queued or in flight are never evicted).
 *
 * Rendering, navigation and menus read from this store; writing to it only
 * happens from proofing code after validated engine replies.
 */

import type { ProofingCoverage, ProofingIssue } from "./contracts.js";

export type ProofingParagraphStatus =
  /** Never checked since the last invalidation. */
  | "unchecked"
  /** Waiting in the controller queue (issues from before may still be shown). */
  | "queued"
  /** A request is in flight. */
  | "checking"
  /** Checked; every requested feature ran to completion. */
  | "ok"
  /** Checked, but some coverage was skipped or unavailable. */
  | "partial"
  /** Nothing could be checked (missing dictionary, disabled engine…). */
  | "unavailable"
  /** The request failed; `error` carries a sanitized code. */
  | "error"
  /** Refused before dispatch (e.g. paragraph exceeds the size cap). */
  | "skipped";

export interface StoredProofingIssue extends ProofingIssue {
  /** Stable identity within the paragraph: kind, range and message. */
  id: string;
  paragraphKey: string;
}

export interface ParagraphProofingState {
  /** Logical paragraph key (paragraph id), never a page/screen index. */
  key: string;
  status: ProofingParagraphStatus;
  issues: readonly StoredProofingIssue[];
  coverage: readonly ProofingCoverage[];
  /** Dictionary generation the result was computed against. */
  dictionaryGeneration: number | null;
  /** Epoch-millisecond timestamp of the last completed check, or null. */
  checkedAt: number | null;
  /** Sanitized failure code when status is `error` or `skipped`. */
  error: string | null;
  /**
   * True while an IME composition is active over (or near) this paragraph.
   * Suppressed paragraphs keep their last known issues but report none.
   */
  suppressed: boolean;
}

export interface SetParagraphResultInput {
  issues: readonly ProofingIssue[];
  coverage: readonly ProofingCoverage[];
  status: Extract<ProofingParagraphStatus, "ok" | "partial" | "unavailable">;
  dictionaryGeneration: number | null;
  checkedAt: number;
}

export type ProofingIssueStoreListener = () => void;

export interface ProofingIssueStoreOptions {
  /** Maximum number of paragraph entries retained. Defaults to 500. */
  maxEntries?: number;
}

export const PROOFING_ISSUE_STORE_DEFAULT_MAX_ENTRIES = 500;

function issueId(issue: ProofingIssue): string {
  let hash = 2166136261 >>> 0;
  for (let index = 0; index < issue.message.length; index += 1) {
    hash ^= issue.message.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `${issue.kind}:${issue.start}:${issue.end}:${(hash >>> 0).toString(16)}`;
}

export class ProofingIssueStore {
  private readonly maxEntries: number;
  private readonly entries = new Map<string, ParagraphProofingState>();
  private readonly ignoredOnceByParagraph = new Map<string, Set<string>>();
  private readonly listeners = new Set<ProofingIssueStoreListener>();
  private revisionCount = 0;

  constructor(options: ProofingIssueStoreOptions = {}) {
    const requested =
      options.maxEntries ?? PROOFING_ISSUE_STORE_DEFAULT_MAX_ENTRIES;
    this.maxEntries = Math.max(1, Math.floor(requested));
  }

  /** Monotonic revision; incremented on every mutation. */
  get revision(): number {
    return this.revisionCount;
  }

  get size(): number {
    return this.entries.size;
  }

  get(key: string): ParagraphProofingState | undefined {
    return this.entries.get(key);
  }

  has(key: string): boolean {
    return this.entries.has(key);
  }

  entriesSnapshot(): ParagraphProofingState[] {
    return [...this.entries.values()];
  }

  /**
   * Marks a paragraph as waiting for a (re-)check without discarding the
   * issues from the previous run. A paragraph that was never checked gets an
   * empty `unchecked` entry.
   */
  markQueued(key: string): void {
    const previous = this.entries.get(key);
    this.write(key, {
      key,
      status: "queued",
      issues: previous?.issues ?? [],
      coverage: previous?.coverage ?? [],
      dictionaryGeneration: previous?.dictionaryGeneration ?? null,
      checkedAt: previous?.checkedAt ?? null,
      error: null,
      suppressed: previous?.suppressed ?? false,
    });
  }

  markChecking(key: string): void {
    const previous = this.entries.get(key);
    this.write(key, {
      key,
      status: "checking",
      issues: previous?.issues ?? [],
      coverage: previous?.coverage ?? [],
      dictionaryGeneration: previous?.dictionaryGeneration ?? null,
      checkedAt: previous?.checkedAt ?? null,
      error: null,
      suppressed: previous?.suppressed ?? false,
    });
  }

  /** Records a completed check. Previously stored issues are replaced. */
  setResult(key: string, result: SetParagraphResultInput): void {
    const previous = this.entries.get(key);
    const seen = new Set<string>();
    const issues: StoredProofingIssue[] = [];
    for (const issue of result.issues) {
      const id = issueId(issue);
      if (seen.has(id)) continue;
      seen.add(id);
      issues.push({ ...issue, id, paragraphKey: key });
    }
    this.write(key, {
      key,
      status: result.status,
      issues,
      coverage: result.coverage.map((entry) => ({ ...entry })),
      dictionaryGeneration: result.dictionaryGeneration,
      checkedAt: result.checkedAt,
      error: null,
      suppressed: previous?.suppressed ?? false,
    });
  }

  /** Records a terminal failure or refusal without discarding prior issues. */
  setFailure(
    key: string,
    status: Extract<ProofingParagraphStatus, "error" | "skipped">,
    code: string,
  ): void {
    const previous = this.entries.get(key);
    this.write(key, {
      key,
      status,
      issues: previous?.issues ?? [],
      coverage: previous?.coverage ?? [],
      dictionaryGeneration: previous?.dictionaryGeneration ?? null,
      checkedAt: previous?.checkedAt ?? null,
      error: code,
      suppressed: previous?.suppressed ?? false,
    });
  }

  /** Drop a paragraph (e.g. it left the document). */
  remove(key: string): boolean {
    const removed = this.entries.delete(key);
    this.ignoredOnceByParagraph.delete(key);
    if (removed) this.bump();
    return removed;
  }

  clear(): void {
    this.ignoredOnceByParagraph.clear();
    if (this.entries.size === 0) return;
    this.entries.clear();
    this.bump();
  }

  /**
   * Ignore Once: suppress one current occurrence. The caller (controller)
   * clears the suppression when the paragraph text changes or on an explicit
   * recheck. Returns false when the issue is not currently stored.
   */
  ignoreOnce(key: string, issueId: string): boolean {
    const entry = this.entries.get(key);
    if (!entry || !entry.issues.some((issue) => issue.id === issueId)) {
      return false;
    }
    let set = this.ignoredOnceByParagraph.get(key);
    if (!set) {
      set = new Set();
      this.ignoredOnceByParagraph.set(key, set);
    }
    if (set.has(issueId)) return false;
    set.add(issueId);
    this.bump();
    return true;
  }

  /** Clear Ignore Once for one paragraph, or for all when key is omitted. */
  clearIgnoredOnce(key?: string): boolean {
    const changed =
      key === undefined
        ? this.ignoredOnceByParagraph.size > 0
        : this.ignoredOnceByParagraph.delete(key);
    if (key === undefined) this.ignoredOnceByParagraph.clear();
    if (changed) this.bump();
    return changed;
  }

  isIgnoredOnce(key: string, issueId: string): boolean {
    return this.ignoredOnceByParagraph.get(key)?.has(issueId) === true;
  }

  /** Suppress or restore marker rendering for the given paragraphs. */
  setSuppressed(keys: Iterable<string>, suppressed: boolean): boolean {
    let changed = false;
    for (const key of keys) {
      const entry = this.entries.get(key);
      if (!entry) {
        if (suppressed) {
          this.entries.set(key, {
            key,
            status: "unchecked",
            issues: [],
            coverage: [],
            dictionaryGeneration: null,
            checkedAt: null,
            error: null,
            suppressed: true,
          });
          changed = true;
        }
        continue;
      }
      if (entry.suppressed === suppressed) continue;
      this.entries.set(key, { ...entry, suppressed });
      changed = true;
    }
    if (changed) {
      this.evictIfNeeded();
      this.bump();
    }
    return changed;
  }

  /**
   * All issues, optionally including IME-suppressed paragraphs and
   * ignored-once occurrences (both hidden by default, matching renderers and
   * navigation commands).
   */
  listIssues(
    options: { includeSuppressed?: boolean; includeIgnoredOnce?: boolean } = {},
  ): StoredProofingIssue[] {
    const includeSuppressed = options.includeSuppressed === true;
    const includeIgnoredOnce = options.includeIgnoredOnce === true;
    const out: StoredProofingIssue[] = [];
    for (const entry of this.entries.values()) {
      if (!includeSuppressed && entry.suppressed) continue;
      const ignored = this.ignoredOnceByParagraph.get(entry.key);
      for (const issue of entry.issues) {
        if (!includeIgnoredOnce && ignored?.has(issue.id)) continue;
        out.push(issue);
      }
    }
    return out;
  }

  issueCount(
    options: { includeSuppressed?: boolean; includeIgnoredOnce?: boolean } = {},
  ): number {
    return this.listIssues(options).length;
  }

  subscribe(listener: ProofingIssueStoreListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private write(key: string, state: ParagraphProofingState): void {
    // Delete-then-set keeps Map insertion order as a recency order for LRU.
    this.entries.delete(key);
    this.entries.set(key, state);
    this.evictIfNeeded();
    this.bump();
  }

  private evictIfNeeded(): void {
    while (this.entries.size > this.maxEntries) {
      const victim = this.findEvictionCandidate();
      if (!victim) return;
      this.entries.delete(victim);
    }
  }

  private findEvictionCandidate(): string | null {
    for (const [key, entry] of this.entries) {
      if (entry.status !== "checking" && entry.status !== "queued") {
        return key;
      }
    }
    return null;
  }

  private bump(): void {
    this.revisionCount += 1;
    for (const listener of [...this.listeners]) {
      try {
        listener();
      } catch {
        // Listeners are UI hooks; a throwing listener must not corrupt the store.
      }
    }
  }
}
