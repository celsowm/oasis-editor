/**
 * PF-07 proofing context-menu actions.
 *
 * Targets a current issue at the logical hit/caret offset, never at whatever
 * selection happens to be active after a right click. Suggestions already on
 * the issue are shown immediately; an optional provider refresh is abortable
 * and its reply is discarded after close, retargeting or a stale issue. All
 * corrections go through the PF-06 typed transaction and all labels/suggestion
 * strings are rendered as text by the existing ContextMenu component.
 */

import { createSignal } from "solid-js";
import {
  getParagraphById,
  getParagraphText,
  positionToParagraphOffset,
  type EditorState,
} from "@/core/model.js";
import { applyProofingCorrection } from "@/core/proofing/correction.js";
import type {
  ProofingController,
  StoredProofingIssue,
} from "@/core/proofing/index.js";
import { MERGE_KEYS, type MergeKey } from "@/core/transactionMergeKeys.js";
import type { TranslateFn } from "@/i18n/index.js";
import type { SurfaceHit } from "@/ui/canvas/CanvasHitTestService.js";
import type { ContextMenuItem } from "@/ui/components/ContextMenu/ContextMenu.js";
import type { EditorLogger } from "@/utils/logger.js";

interface ProofingMenuTarget {
  issue: StoredProofingIssue;
  expectedText: string;
  word: string;
}

type SuggestionStatus = "idle" | "loading" | "ready" | "unavailable";

export interface EditorProofingContextMenuDeps {
  state: () => EditorState;
  isReadOnly: () => boolean;
  t: TranslateFn;
  logger: EditorLogger;
  proofing: { getController: () => ProofingController | null };
  applyTransactionalState: (
    producer: (current: EditorState) => EditorState,
    options?: { mergeKey?: MergeKey },
  ) => void;
  focusInput: () => void;
}

function errorCode(error: unknown): string {
  return typeof error === "object" && error !== null && "code" in error
    ? String((error as { code: unknown }).code)
    : "unknown";
}

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
export function createEditorProofingContextMenu(
  deps: EditorProofingContextMenuDeps,
) {
  const [target, setTarget] = createSignal<ProofingMenuTarget | null>(null);
  const [suggestions, setSuggestions] = createSignal<string[]>([]);
  const [suggestionStatus, setSuggestionStatus] =
    createSignal<SuggestionStatus>("idle");
  let targetGeneration = 0;
  let suggestAbort: AbortController | null = null;

  const clear = (): void => {
    targetGeneration += 1;
    suggestAbort?.abort();
    suggestAbort = null;
    setTarget(null);
    setSuggestions([]);
    setSuggestionStatus("idle");
  };

  const loadSuggestions = (
    current: ProofingMenuTarget,
    generation: number,
  ): void => {
    const controller = deps.proofing.getController();
    if (!controller || current.issue.kind !== "spelling") return;
    setSuggestionStatus("loading");
    suggestAbort = new AbortController();
    void controller
      .suggest(current.issue.paragraphKey, current.issue.id, {
        signal: suggestAbort.signal,
      })
      .then((items) => {
        if (generation !== targetGeneration) return;
        setSuggestions(items);
        setSuggestionStatus("ready");
      })
      .catch((error: unknown) => {
        if (generation !== targetGeneration) return;
        const code = errorCode(error);
        if (code === "request_aborted" || code === "stale_issue") return;
        setSuggestionStatus("unavailable");
        // Sanitized code only: never log source text, words or suggestions.
        deps.logger.debug("proofing:context-menu:suggestions-unavailable", {
          code,
        });
      });
  };

  const setCurrentTarget = (issue: StoredProofingIssue): boolean => {
    const paragraph = getParagraphById(
      deps.state().document,
      issue.paragraphKey,
    );
    if (!paragraph) return false;
    const expectedText = getParagraphText(paragraph);
    const word = expectedText.slice(issue.start, issue.end);
    if (!word) return false;
    const current: ProofingMenuTarget = { issue, expectedText, word };
    setTarget(current);
    setSuggestions(current.issue.suggestions.slice(0, 6));
    const generation = targetGeneration;
    loadSuggestions(current, generation);
    return true;
  };

  /** Target the actual pointer hit; ordinary misses leave no proofing items. */
  const openAtHit = (hit: SurfaceHit | null): boolean => {
    clear();
    if (!hit?.resolvedFromParagraph || hit.insideTextLine !== true) {
      return false;
    }
    const issue = deps.proofing
      .getController()
      ?.findIssueAtOffset(hit.paragraphId, hit.paragraphOffset);
    return issue ? setCurrentTarget(issue) : false;
  };

  /** Shift+F10/Menu key targets the logical caret, including a word's end. */
  const openAtSelection = (): void => {
    clear();
    const selection = deps.state().selection.focus;
    const paragraph = getParagraphById(
      deps.state().document,
      selection.paragraphId,
    );
    if (!paragraph) return;
    const issue = deps.proofing
      .getController()
      ?.findIssueAtOffset(
        selection.paragraphId,
        positionToParagraphOffset(paragraph, selection),
      );
    if (issue) setCurrentTarget(issue);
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
      deps.logger.warn("proofing:context-menu:correction-refused", {
        code: failure,
      });
    }
    deps.focusInput();
  };

  const runLexiconAction = (
    action: "ignoreAll" | "addWordToDictionary",
  ): void => {
    const current = target();
    const controller = deps.proofing.getController();
    if (!current || !controller) return;
    void controller[action](current.word).catch((error: unknown) => {
      deps.logger.warn("proofing:context-menu:lexicon-refused", {
        action,
        code: errorCode(error),
      });
    });
    deps.focusInput();
  };

  const buildItems = (): ContextMenuItem[] => {
    const current = target();
    if (!current) return [];
    const items: ContextMenuItem[] = [];
    const currentSuggestions = suggestions();
    if (currentSuggestions.length > 0) {
      currentSuggestions.forEach((suggestion, index) => {
        items.push({
          id: `proofing-suggestion-${index}`,
          label: suggestion,
          disabled: deps.isReadOnly(),
          testId: `editor-context-menu-proofing-suggestion-${index}`,
          onSelect: () => applySuggestion(suggestion),
        });
      });
    } else if (suggestionStatus() === "loading") {
      items.push({
        id: "proofing-suggestions-loading",
        label: deps.t("proofing.loadingSuggestions"),
        disabled: true,
        testId: "editor-context-menu-proofing-suggestions-loading",
      });
    } else {
      items.push({
        id: "proofing-no-suggestions",
        label: deps.t(
          suggestionStatus() === "unavailable"
            ? "proofing.suggestionsUnavailable"
            : "proofing.noSuggestions",
        ),
        disabled: true,
        testId: "editor-context-menu-proofing-no-suggestions",
      });
    }

    if (current.issue.kind === "grammar") {
      items.push({
        id: "proofing-grammar-explanation",
        label: current.issue.message,
        disabled: true,
        testId: "editor-context-menu-proofing-grammar-explanation",
      });
    }

    items.push({ id: "sep-proofing-actions", type: "separator" });
    items.push({
      id: "proofing-ignore-once",
      label: deps.t("proofing.ignoreOnce"),
      testId: "editor-context-menu-proofing-ignore-once",
      onSelect: () => {
        deps.proofing
          .getController()
          ?.ignoreOnce(current.issue.paragraphKey, current.issue.id);
        deps.focusInput();
      },
    });
    if (current.issue.kind === "spelling") {
      items.push(
        {
          id: "proofing-ignore-all",
          label: deps.t("proofing.ignoreAll"),
          testId: "editor-context-menu-proofing-ignore-all",
          onSelect: () => runLexiconAction("ignoreAll"),
        },
        {
          id: "proofing-add-to-dictionary",
          label: deps.t("proofing.addToDictionary"),
          testId: "editor-context-menu-proofing-add-to-dictionary",
          onSelect: () => runLexiconAction("addWordToDictionary"),
        },
      );
    }
    items.push({ id: "sep-proofing-ordinary", type: "separator" });
    return items;
  };

  return {
    buildItems,
    openAtHit,
    openAtSelection,
    close: clear,
  };
}
