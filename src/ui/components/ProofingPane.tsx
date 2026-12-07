import { For, Show, createMemo, type JSX } from "solid-js";
import type { EditorProofingReview } from "@/app/controllers/useEditorProofingReview.js";
import { useI18n } from "@/i18n/I18nContext.js";
import { Button } from "@/ui/public/Button.js";
import { Text } from "@/ui/public/Text.js";

export interface ProofingPaneProps {
  review: EditorProofingReview;
  isReadOnly: () => boolean;
  onClose: () => void;
}

/** Accessible editor-local spelling/grammar review drawer (PF-08). */
export function ProofingPane(props: ProofingPaneProps): JSX.Element {
  const t = useI18n();
  const current = createMemo(() => props.review.target());
  const coverageMessage = createMemo((): string => {
    if (!props.review.isAvailable()) return t("proofing.featureUnavailable");
    const status = props.review.status();
    if (status.pendingCount > 0) {
      return `${t("proofing.checking")} (${status.pendingCount})`;
    }
    if (status.unavailableCount > 0) {
      return `${t("proofing.languageDataUnavailable")} (${status.unavailableCount})`;
    }
    if (status.errorCount > 0) {
      return `${t("proofing.checkFailed")} (${status.errorCount})`;
    }
    if (status.uncheckedCount > 0) {
      return `${t("proofing.uncheckedAreas")} (${status.uncheckedCount})`;
    }
    if (status.partialCount > 0 || status.skippedCount > 0) {
      return t("proofing.incompleteCoverage");
    }
    return status.issueCount === 0
      ? t("proofing.noIssues")
      : `${t("proofing.issueCount")}: ${status.issueCount}`;
  });

  return (
    <div
      role="region"
      class="oasis-review-comments-panel oasis-proofing-panel"
      aria-label={t("proofing.reviewPane")}
      data-testid="proofing-panel"
    >
      <div class="oasis-review-comments-heading">
        <Text as="strong">{t("proofing.reviewPane")}</Text>
        <Button
          size="sm"
          variant="ghost"
          onClick={props.onClose}
          data-testid="proofing-panel-close"
          aria-label={t("generic.close")}
        >
          ✕
        </Button>
      </div>

      <Text
        as="p"
        aria-live="polite"
        class="oasis-proofing-status"
        data-testid="proofing-panel-status"
      >
        {coverageMessage()}
      </Text>
      <Show when={props.review.lastNavigationWrapped()}>
        <Text as="p" data-testid="proofing-panel-wrapped">
          {t("proofing.navigationWrapped")}
        </Text>
      </Show>

      <Show when={current()} keyed>
        {(issueTarget): JSX.Element => (
          <div
            role="group"
            class="oasis-proofing-current"
            aria-label={t("proofing.currentIssue")}
            data-testid="proofing-current-issue"
          >
            <Text as="strong" class="oasis-proofing-word">
              {issueTarget.word}
            </Text>
            <Text as="p">{issueTarget.issue.message}</Text>
            <Text as="p" class="oasis-proofing-context">
              {issueTarget.context}
            </Text>

            <div
              class="oasis-proofing-suggestions"
              aria-label={t("proofing.suggestions")}
            >
              <For each={props.review.suggestions()}>
                {(suggestion, index): JSX.Element => (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={props.isReadOnly()}
                    onClick={(): void =>
                      props.review.applySuggestion(suggestion)
                    }
                    data-testid={`proofing-panel-suggestion-${index()}`}
                  >
                    {suggestion}
                  </Button>
                )}
              </For>
              <Show
                when={
                  props.review.suggestions().length === 0 &&
                  props.review.suggestionStatus() === "loading"
                }
              >
                <Text
                  as="span"
                  data-testid="proofing-panel-suggestions-loading"
                >
                  {t("proofing.loadingSuggestions")}
                </Text>
              </Show>
              <Show
                when={
                  props.review.suggestions().length === 0 &&
                  props.review.suggestionStatus() !== "loading"
                }
              >
                <Text as="span">
                  {t(
                    props.review.suggestionStatus() === "unavailable"
                      ? "proofing.suggestionsUnavailable"
                      : "proofing.noSuggestions",
                  )}
                </Text>
              </Show>
            </div>

            <div class="oasis-proofing-actions">
              <Button
                size="sm"
                variant="ghost"
                onClick={props.review.ignoreOnce}
                data-testid="proofing-panel-ignore-once"
              >
                {t("proofing.ignoreOnce")}
              </Button>
              <Show when={issueTarget.issue.kind === "spelling"}>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={props.review.ignoreAll}
                  data-testid="proofing-panel-ignore-all"
                >
                  {t("proofing.ignoreAll")}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={props.review.addWordToDictionary}
                  data-testid="proofing-panel-add-to-dictionary"
                >
                  {t("proofing.addToDictionary")}
                </Button>
              </Show>
            </div>
          </div>
        )}
      </Show>

      <Show when={props.review.issues().length > 0}>
        <ul class="oasis-proofing-issue-list" data-testid="proofing-issue-list">
          <For each={props.review.issues()}>
            {(issue, index): JSX.Element => (
              <li>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={(): void => {
                    props.review.selectIssue(issue);
                  }}
                  data-testid={`proofing-panel-issue-${index()}`}
                >
                  {index() + 1}. {issue.message}
                </Button>
              </li>
            )}
          </For>
        </ul>
      </Show>

      <div class="oasis-proofing-actions oasis-proofing-navigation">
        <Button
          size="sm"
          variant="ghost"
          onClick={(): void => {
            props.review.navigate("previous");
          }}
          data-testid="proofing-panel-previous"
        >
          {t("proofing.previous")}
        </Button>
        <Button
          size="sm"
          variant="primary"
          onClick={(): void => {
            props.review.navigate("next");
          }}
          data-testid="proofing-panel-next"
        >
          {t("proofing.next")}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={props.review.checkAgain}
          data-testid="proofing-panel-check-again"
        >
          {t("proofing.checkAgain")}
        </Button>
      </div>
    </div>
  );
}
