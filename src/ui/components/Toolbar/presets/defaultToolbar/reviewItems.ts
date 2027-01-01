import type { TranslateFn } from "@/i18n/index.js";
import type { ToolbarItem } from "@/ui/components/Toolbar/schema/items.js";
import { ReviewDisplayModeButton } from "@/ui/components/Toolbar/ReviewDisplayModeButton.js";
import { ShowMarkupButton } from "@/ui/components/Toolbar/ShowMarkupButton.js";

export function appendReviewItems(items: ToolbarItem[], t: TranslateFn): void {
  // --- Review: proofing, language, then tracked revisions ---
  items.push({
    type: "toggle",
    id: "editor-toolbar-proofing-panel",
    testId: "editor-toolbar-proofing-panel",
    iconName: "reviewPane",
    labelKey: "ribbon.reviewShort.spelling",
    tooltipKey: "proofing.reviewPane",
    command: "toggleProofingPanel",
    ribbonSize: "large",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-proofing-check-again",
    testId: "editor-toolbar-proofing-check-again",
    iconName: "reviewNext",
    labelKey: "ribbon.reviewShort.recheck",
    tooltipKey: "proofing.checkAgain",
    command: "checkProofingAgain",
    ribbonSize: "large",
  });
  items.push({
    type: "toggle",
    id: "editor-toolbar-spelling-marks",
    testId: "editor-toolbar-spelling-marks",
    iconName: "eye",
    labelKey: "ribbon.reviewShort.spellingMarks",
    tooltipKey: "proofing.showSpellingMarks",
    command: "toggleSpellingMarks",
  });
  items.push({
    type: "toggle",
    id: "editor-toolbar-grammar-marks",
    testId: "editor-toolbar-grammar-marks",
    iconName: "eye",
    labelKey: "ribbon.reviewShort.grammarMarks",
    tooltipKey: "proofing.showGrammarMarks",
    command: "toggleGrammarMarks",
  });
  items.push({
    type: "select",
    id: "editor-toolbar-proofing-language",
    testId: "editor-toolbar-proofing-language",
    width: "wide",
    labelKey: "proofing.setLanguage",
    tooltipKey: "proofing.setLanguage",
    command: "setProofingLanguage",
    value: (api) => api.commands.state("setProofingLanguage").value,
    options: () => [
      { value: "", label: t("proofing.languageDefault") },
      { value: "__mixed", label: t("proofing.languageMixed") },
      { value: "pt-BR", label: "Português (Brasil)" },
      { value: "en-US", label: "English (United States)" },
      { value: "en-GB", label: "English (United Kingdom)" },
      { value: "es-ES", label: "Español (España)" },
    ],
  });
  items.push({
    type: "toggle",
    id: "editor-toolbar-no-proof",
    testId: "editor-toolbar-no-proof",
    iconName: "eye",
    labelKey: "ribbon.reviewShort.noProof",
    tooltipKey: "proofing.doNotCheck",
    command: "noProof",
  });
  items.push({
    type: "toggle",
    id: "editor-toolbar-track-changes",
    testId: "editor-toolbar-track-changes",
    iconName: "reviewTrackChanges",
    labelKey: "toolbar.trackChanges",
    tooltipKey: "toolbar.trackChanges",
    command: "toggleTrackChanges",
    ribbonSize: "large",
  });
  items.push({
    type: "toggle",
    id: "editor-toolbar-revision-markup",
    testId: "editor-toolbar-revision-markup",
    iconName: "reviewMarkup",
    labelKey: "ribbon.reviewShort.markup",
    tooltipKey: "toolbar.revisionMarkup",
    command: "toggleRevisionMarkup",
  });
  items.push({
    type: "custom",
    id: "editor-toolbar-display-for-review",
    testId: "editor-toolbar-display-for-review",
    render: (api) => ReviewDisplayModeButton({ api }),
  });
  items.push({
    type: "custom",
    id: "editor-toolbar-show-markup",
    testId: "editor-toolbar-show-markup",
    render: (api) => ShowMarkupButton({ api }),
  });
  items.push({
    type: "toggle",
    id: "editor-toolbar-revisions-panel",
    testId: "editor-toolbar-revisions-panel",
    iconName: "reviewPane",
    labelKey: "ribbon.reviewShort.pane",
    tooltipKey: "toolbar.revisionsPanel",
    command: "toggleRevisionsPanel",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-accept-revisions",
    testId: "editor-toolbar-accept-revisions",
    iconName: "reviewAccept",
    labelKey: "toolbar.accept",
    tooltipKey: "toolbar.accept",
    command: "acceptRevisions",
    ribbonSize: "large",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-reject-revisions",
    testId: "editor-toolbar-reject-revisions",
    iconName: "reviewReject",
    labelKey: "toolbar.reject",
    tooltipKey: "toolbar.reject",
    command: "rejectRevisions",
    ribbonSize: "large",
  });

  items.push({
    type: "button",
    id: "editor-toolbar-accept-all-revisions",
    testId: "editor-toolbar-accept-all-revisions",
    iconName: "reviewAcceptAll",
    labelKey: "toolbar.acceptAll",
    tooltipKey: "toolbar.acceptAll",
    command: "requestAcceptAllRevisions",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-reject-all-revisions",
    testId: "editor-toolbar-reject-all-revisions",
    iconName: "reviewRejectAll",
    labelKey: "toolbar.rejectAll",
    tooltipKey: "toolbar.rejectAll",
    command: "requestRejectAllRevisions",
  });

  items.push({
    type: "button",
    id: "editor-toolbar-previous-revision",
    testId: "editor-toolbar-previous-revision",
    iconName: "reviewPrevious",
    labelKey: "ribbon.reviewShort.previous",
    tooltipKey: "toolbar.previousRevision",
    command: "previousRevision",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-next-revision",
    testId: "editor-toolbar-next-revision",
    iconName: "reviewNext",
    labelKey: "ribbon.reviewShort.nextRevision",
    tooltipKey: "toolbar.nextRevision",
    command: "nextRevision",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-new-comment",
    testId: "editor-toolbar-new-comment",
    iconName: "commentNew",
    labelKey: "toolbar.newComment",
    tooltipKey: "toolbar.newComment",
    command: "newComment",
    ribbonSize: "large",
  });
  items.push({
    type: "toggle",
    id: "editor-toolbar-comments-panel",
    testId: "editor-toolbar-comments-panel",
    iconName: "commentsPane",
    labelKey: "review.commentsPanel",
    tooltipKey: "review.commentsPanel",
    command: "toggleCommentsPanel",
    ribbonSize: "large",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-reply-comment",
    testId: "editor-toolbar-reply-comment",
    iconName: "commentReply",
    labelKey: "ribbon.replyComment",
    tooltipKey: "toolbar.replyComment",
    command: "replyComment",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-edit-comment",
    testId: "editor-toolbar-edit-comment",
    iconName: "commentEdit",
    labelKey: "ribbon.reviewShort.edit",
    tooltipKey: "toolbar.editComment",
    command: "editComment",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-previous-comment",
    testId: "editor-toolbar-previous-comment",
    iconName: "commentPrevious",
    labelKey: "ribbon.reviewShort.previous",
    tooltipKey: "toolbar.previousComment",
    command: "previousComment",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-next-comment",
    testId: "editor-toolbar-next-comment",
    iconName: "commentNext",
    labelKey: "ribbon.reviewShort.nextComment",
    tooltipKey: "toolbar.nextComment",
    command: "nextComment",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-resolve-comment",
    testId: "editor-toolbar-resolve-comment",
    iconName: "commentResolve",
    labelKey: "ribbon.reviewShort.resolve",
    tooltipKey: "toolbar.resolveComment",
    command: "resolveComment",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-reopen-comment",
    testId: "editor-toolbar-reopen-comment",
    iconName: "commentReopen",
    labelKey: "ribbon.reviewShort.reopen",
    tooltipKey: "toolbar.reopenComment",
    command: "reopenComment",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-delete-comment",
    testId: "editor-toolbar-delete-comment",
    iconName: "commentDelete",
    labelKey: "ribbon.reviewShort.delete",
    tooltipKey: "toolbar.deleteComment",
    command: "deleteComment",
  });
}
