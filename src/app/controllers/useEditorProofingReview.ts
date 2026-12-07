/**
 * PF-08 review-pane/F7 session. Shares the per-editor PF-04 controller with
 * the overlay and context menu, but owns only transient pane/navigation state.
 */

import { createEffect, createSignal, onCleanup } from "solid-js";
import { setSelection } from "@/core/commands/selection.js";
import {
  getActiveZone,
  getParagraphById,
  getParagraphText,
  paragraphOffsetToPosition,
  positionToParagraphOffset,
  syncActiveSectionToSelection,
  type EditorState,
} from "@/core/model.js";
import { applyProofingCorrection } from "@/core/proofing/correction.js";
import {
  findProofingNavigationTarget,
  type ProofingController,
  type ProofingNavigationDirection,
  type ProofingReviewStatus,
  type StoredProofingIssue,
} from "@/core/proofing/index.js";
import { MERGE_KEYS, type MergeKey } from "@/core/transactionMergeKeys.js";
import type { EditorLogger } from "@/utils/logger.js";

export interface ProofingReviewTarget {
  issue: StoredProofingIssue;
  expectedText: string;
  word: string;
  context: string;
}

export type ProofingSuggestionStatus =
  "idle" | "loading" | "ready" | "unavailable";

const EMPTY_STATUS: ProofingReviewStatus = {
  paragraphCount: 0,
  issueCount: 0,
  uncheckedCount: 0,
  pendingCount: 0,
  partialCount: 0,
  unavailableCount: 0,
  skippedCount: 0,
  errorCount: 0,
};

export interface EditorProofingReviewDeps {
  state: () => EditorState;
  proofing: {
    reviewRevision: () => number;
    getController: () => ProofingController | null;
  };
  isReadOnly: () => boolean;
  logger: EditorLogger;
  applyState: (state: EditorState) => void;
  applyTransactionalState: (
    producer: (current: EditorState) => EditorState,
    options?: { mergeKey?: MergeKey },
  ) => void;
  focusInput: () => void;
  scrollToParagraph: (paragraphId: string) => void;
}

function errorCode(error: unknown): string {
  return typeof error === "object" && error !== null && "code" in error
    ? String((error as { code: unknown }).code)
    : "unknown";
}

function boundedContext(text: string, start: number, end: number): string {
  const from = Math.max(0, start - 80);
  const to = Math.min(text.length, end + 80);
  return `${from > 0 ? "…" : ""}${text.slice(from, to)}${to < text.length ? "…" : ""}`;
}

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
export function createEditorProofingReview(deps: EditorProofingReviewDeps) {
  const [panelOpen, setPanelOpen] = createSignal(false);
  const [target, setTarget] = createSignal<ProofingReviewTarget | null>(null);
  const [suggestions, setSuggestions] = createSignal<string[]>([]);
  const [suggestionStatus, setSuggestionStatus] =
    createSignal<ProofingSuggestionStatus>("idle");
  const [lastNavigationWrapped, setLastNavigationWrapped] = createSignal(false);
  let targetGeneration = 0;
  let suggestAbort: AbortController | null = null;

  const issues = (): StoredProofingIssue[] => {
    deps.proofing.reviewRevision();
    const story = getActiveZone(deps.state());
    return (
      deps.proofing.getController()?.listIssuesInDocumentOrder({ story }) ?? []
    );
  };

  const status = (): ProofingReviewStatus => {
    deps.proofing.reviewRevision();
    const story = getActiveZone(deps.state());
    return (
      deps.proofing.getController()?.getReviewStatus({ story }) ?? EMPTY_STATUS
    );
  };

  const clearTarget = (): void => {
    targetGeneration += 1;
    suggestAbort?.abort();
    suggestAbort = null;
    setTarget(null);
    setSuggestions([]);
    setSuggestionStatus("idle");
  };

  const loadSuggestions = (
    issue: StoredProofingIssue,
    generation: number,
  ): void => {
    const controller = deps.proofing.getController();
    if (!controller || issue.kind !== "spelling") return;
    setSuggestionStatus("loading");
    suggestAbort = new AbortController();
    void controller
      .suggest(issue.paragraphKey, issue.id, { signal: suggestAbort.signal })
      .then((items) => {
        if (generation !== targetGeneration) return;
        setSuggestions(items.slice(0, 6));
        setSuggestionStatus("ready");
      })
      .catch((error: unknown) => {
        if (generation !== targetGeneration) return;
        const code = errorCode(error);
        if (code === "request_aborted" || code === "stale_issue") return;
        setSuggestionStatus("unavailable");
        deps.logger.debug("proofing:review:suggestions-unavailable", { code });
      });
  };

  const selectIssue = (issue: StoredProofingIssue): boolean => {
    const state = deps.state();
    const paragraph = getParagraphById(state.document, issue.paragraphKey);
    if (!paragraph) return false;
    const expectedText = getParagraphText(paragraph);
    if (
      issue.start < 0 ||
      issue.end > expectedText.length ||
      issue.start >= issue.end
    ) {
      return false;
    }

    clearTarget();
    const word = expectedText.slice(issue.start, issue.end);
    const current: ProofingReviewTarget = {
      issue,
      expectedText,
      word,
      context: boundedContext(expectedText, issue.start, issue.end),
    };
    setTarget(current);
    setSuggestions(issue.suggestions.slice(0, 6));
    const generation = targetGeneration;
    loadSuggestions(issue, generation);

    let next = setSelection(state, {
      anchor: paragraphOffsetToPosition(paragraph, issue.start),
      focus: paragraphOffsetToPosition(paragraph, issue.end),
    });
    next = syncActiveSectionToSelection(next);
    deps.applyState(next);
    deps.scrollToParagraph(issue.paragraphKey);
    return true;
  };

  const navigate = (direction: ProofingNavigationDirection): boolean => {
    const controller = deps.proofing.getController();
    if (!controller) return false;
    setPanelOpen(true);
    const state = deps.state();
    const selectionParagraph = getParagraphById(
      state.document,
      state.selection.focus.paragraphId,
    );
    if (selectionParagraph) {
      controller.requestCheck(selectionParagraph.id, {
        priority: true,
        reviveIgnoredOnce: false,
      });
    }
    const current = target();
    const reference = {
      paragraphKey:
        current?.issue.paragraphKey ?? state.selection.focus.paragraphId,
      offset: selectionParagraph
        ? positionToParagraphOffset(selectionParagraph, state.selection.focus)
        : 0,
      ...(current ? { issueId: current.issue.id } : {}),
    };
    const result = findProofingNavigationTarget(issues(), reference, direction);
    setLastNavigationWrapped(result?.wrapped ?? false);
    if (!result) {
      clearTarget();
      return true;
    }
    return selectIssue(result.issue);
  };

  const applySuggestion = (replacement: string): void => {
    const current = target();
    if (!current || deps.isReadOnly()) return;
    let failure: string | null = null;
    deps.applyTransactionalState(
      (state) => {
        const result = applyProofingCorrection(state, {
          paragraphKey: current.issue.paragraphKey,
          start: current.issue.start,
          end: current.issue.end,
          replacement,
          expectedText: current.expectedText,
        });
        if (!result.ok) {
          failure = result.error.code;
          return state;
        }
        return result.value.state;
      },
      { mergeKey: MERGE_KEYS.proofingCorrection },
    );
    if (failure) {
      deps.logger.warn("proofing:review:correction-refused", { code: failure });
      return;
    }
    clearTarget();
    deps.focusInput();
  };

  const ignoreOnce = (): void => {
    const current = target();
    const controller = deps.proofing.getController();
    if (!current || !controller) return;
    controller.ignoreOnce(current.issue.paragraphKey, current.issue.id);
    // The old identity is now absent. Navigation falls back to the selected
    // logical position and advances instead of rediscovering this occurrence.
    navigate("next");
    deps.focusInput();
  };

  const runLexiconAction = (
    action: "ignoreAll" | "addWordToDictionary",
  ): void => {
    const current = target();
    const controller = deps.proofing.getController();
    if (!current || !controller) return;
    void controller[action](current.word).catch((error: unknown) => {
      deps.logger.warn("proofing:review:lexicon-refused", {
        action,
        code: errorCode(error),
      });
    });
    clearTarget();
    deps.focusInput();
  };

  createEffect(() => {
    const current = target();
    if (!current) return;
    const stillCurrent = issues().some(
      (issue) =>
        issue.paragraphKey === current.issue.paragraphKey &&
        issue.id === current.issue.id,
    );
    if (!stillCurrent) clearTarget();
  });

  onCleanup(clearTarget);

  return {
    panelOpen,
    isAvailable: (): boolean => deps.proofing.getController() !== null,
    issues,
    status,
    target,
    suggestions,
    suggestionStatus,
    lastNavigationWrapped,
    togglePanel: (): boolean => {
      if (!deps.proofing.getController()) return false;
      if (panelOpen()) clearTarget();
      setPanelOpen(!panelOpen());
      return true;
    },
    close: (): void => {
      clearTarget();
      setPanelOpen(false);
    },
    navigate,
    selectIssue,
    applySuggestion,
    ignoreOnce,
    ignoreAll: (): void => runLexiconAction("ignoreAll"),
    addWordToDictionary: (): void => runLexiconAction("addWordToDictionary"),
    checkAgain: (): boolean => {
      const controller = deps.proofing.getController();
      if (!controller) return false;
      clearTarget();
      controller.requestCheckAll({ priority: true });
      return true;
    },
  };
}

export type EditorProofingReview = ReturnType<
  typeof createEditorProofingReview
>;
