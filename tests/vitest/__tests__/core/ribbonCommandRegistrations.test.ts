import { describe, expect, it, vi } from "vitest";
import { createCommandBuilder, createActionCommandBuilder, createValueCommandBuilder } from "@/plugins/internal/essentialsCommandBuilders.js";
import { buildCoreFormattingCommands } from "@/plugins/internal/essentialsCommandGroups/coreFormatting.js";
import type {
  EssentialsFormattingCapability,
  EssentialsStyleCapability,
  EssentialsFeatureGate,
  EssentialsHistoryCapability,
  EssentialsSelectionCapability,
  EssentialsLinkCapability,
} from "@/plugins/internal/essentialsCapabilities.js";

function commands(gateEnabled: () => boolean, hasToc: () => boolean, hasRevision: () => boolean) {
  const gate: EssentialsFeatureGate = {
    isCommandEnabled: () => gateEnabled(),
  };
  const formatting = {
    insertTableOfContents: vi.fn(() => true),
    updateTableOfContents: vi.fn(() => true),
    hasTableOfContents: hasToc,
    hasRevisionsInSelection: hasRevision,
    hasNavigableRevisions: hasRevision,
    hasNavigableComments: () => true,
    canCreateComment: () => true,
    canReplyToComment: () => true,
    newComment: vi.fn(() => true),
    replyComment: vi.fn(() => true),
    editComment: vi.fn(() => true),
    canEditComment: () => true,
    navigateRevisionNext: vi.fn(() => true),
    navigateRevisionPrevious: vi.fn(() => true),
    navigateCommentNext: vi.fn(() => true),
    navigateCommentPrevious: vi.fn(() => true),
    hasSelectedComment: () => true,
    isSelectedCommentResolved: () => false,
    resolveSelectedComment: vi.fn(() => true),
    reopenSelectedComment: vi.fn(() => true),
    deleteSelectedComment: vi.fn(() => true),
    canDeleteSelectedComment: () => true,
    canManageSelectedComment: () => true,
    acceptRevisions: vi.fn(() => true),
    rejectRevisions: vi.fn(() => true),
    isTrackChangesEnabled: () => true,
    toggleSpellingMarks: vi.fn(() => true),
    toggleGrammarMarks: vi.fn(() => true),
    areMarginsVisible: () => false,
    areParagraphMarksVisible: () => true,
    formatPainterOnce: vi.fn(() => true),
    formatPainterContinuous: vi.fn(() => true),
    cancelFormatPainter: vi.fn(() => true),
    formatPainterMode: () => null,
    canCaptureFormatPainter: () => true,
  } as unknown as EssentialsFormattingCapability;
  const dialog = {
    openFontDialog: vi.fn(),
    openParagraphDialog: vi.fn(),
    requestAcceptAllRevisions: vi.fn(),
    requestRejectAllRevisions: vi.fn(),
  };
  const result = buildCoreFormattingCommands({
    gate,
    style: { state: () => ({}) } as EssentialsStyleCapability,
    selection: { isCollapsed: () => true } as EssentialsSelectionCapability,
    history: { canUndo: () => false, canRedo: () => false } as EssentialsHistoryCapability,
    formatting,
    dialog,
    link: { canPrompt: () => false } as EssentialsLinkCapability,
    command: createCommandBuilder(gate.isCommandEnabled),
    actionCommand: createActionCommandBuilder(gate.isCommandEnabled),
    valueCommand: createValueCommandBuilder(gate.isCommandEnabled),
  });
  return { result, formatting, dialog };
}

describe("Essentials Ribbon command registrations", () => {
  it("exposes proofing visibility toggles with active state and edit gating", () => {
    let enabled = true;
    const { result, formatting } = commands(() => enabled, () => true, () => true);
    formatting.areSpellingMarksVisible = () => true;
    formatting.areGrammarMarksVisible = () => false;
    expect(result.toggleSpellingMarks?.refresh?.().isActive).toBe(true);
    expect(result.toggleGrammarMarks?.refresh?.().isActive).toBe(false);
    expect(result.toggleSpellingMarks?.execute()).toBe(true);
    expect(formatting.toggleSpellingMarks).toHaveBeenCalledOnce();
    expect(result.toggleGrammarMarks?.execute()).toBe(true);
    expect(formatting.toggleGrammarMarks).toHaveBeenCalledOnce();
    enabled = false;
    expect(result.toggleSpellingMarks?.refresh?.().isEnabled).toBe(false);
  });
  it("gates New Comment and Reply by selection, thread presence and edit permission", () => {
    let canCreate = true;
    let canReply = false;
    let editing = true;
    const { result, formatting } = commands(() => editing, () => true, () => true);
    formatting.canCreateComment = () => canCreate;
    formatting.canReplyToComment = () => canReply;
    expect(result.newComment?.refresh?.().isEnabled).toBe(true);
    expect(result.replyComment?.refresh?.().isEnabled).toBe(false);
    expect(result.newComment?.execute()).toBe(true);
    expect(formatting.newComment).toHaveBeenCalledOnce();
    canReply = true;
    expect(result.replyComment?.refresh?.().isEnabled).toBe(true);
    expect(result.replyComment?.execute()).toBe(true);
    expect(formatting.replyComment).toHaveBeenCalledOnce();
    canCreate = false;
    expect(result.newComment?.refresh?.().isEnabled).toBe(false);
    editing = false;
    expect(result.replyComment?.refresh?.().isEnabled).toBe(false);
  });

  it("gates the bulk Accept All / Reject All requests by document revisions", () => {
    const { result, formatting, dialog } = commands(
      () => true,
      () => true,
      () => true,
    );
    let hasDocumentRevisions = false;
    formatting.hasRevisionsInDocument = () => hasDocumentRevisions;

    expect(result.requestAcceptAllRevisions?.refresh?.().isEnabled).toBe(false);
    expect(result.requestRejectAllRevisions?.refresh?.().isEnabled).toBe(false);

    hasDocumentRevisions = true;
    expect(result.requestAcceptAllRevisions?.refresh?.().isEnabled).toBe(true);
    expect(result.requestRejectAllRevisions?.refresh?.().isEnabled).toBe(true);

    expect(result.requestAcceptAllRevisions?.execute()).toBe(true);
    expect(result.requestRejectAllRevisions?.execute()).toBe(true);
    expect(dialog.requestAcceptAllRevisions).toHaveBeenCalledOnce();
    expect(dialog.requestRejectAllRevisions).toHaveBeenCalledOnce();
  });

  it("exposes Edit Comment only with a selected editable comment", () => {
    let editable = true;
    let selected = true;
    const { result, formatting } = commands(() => editable, () => true, () => true);
    formatting.canEditComment = () => selected;
    expect(result.editComment?.refresh?.().isEnabled).toBe(true);
    expect(result.editComment?.execute()).toBe(true);
    expect(formatting.editComment).toHaveBeenCalledOnce();
    selected = false;
    expect(result.editComment?.refresh?.().isEnabled).toBe(false);
    selected = true;
    editable = false;
    expect(result.editComment?.refresh?.().isEnabled).toBe(false);
  });

  it("exposes distinct painter modes and blocks capture in read-only mode", () => {
    let enabled = true;
    let painterMode: "once" | "continuous" | null = null;
    let canCapture = true;
    const { result, formatting } = commands(() => enabled, () => true, () => true);
    formatting.formatPainterMode = () => painterMode;
    formatting.canCaptureFormatPainter = () => canCapture;
    expect(result.formatPainter?.refresh?.().isEnabled).toBe(true);
    expect(result.formatPainter?.execute()).toBe(true);
    expect(formatting.formatPainterOnce).toHaveBeenCalledOnce();
    painterMode = "once";
    expect(result.formatPainter?.refresh?.().isActive).toBe(true);
    expect(result.formatPainterContinuous?.refresh?.().isActive).toBe(false);
    painterMode = "continuous";
    expect(result.formatPainterContinuous?.refresh?.().isActive).toBe(true);
    expect(result.cancelFormatPainter?.refresh?.().isEnabled).toBe(true);
    canCapture = false;
    expect(result.formatPainter?.refresh?.().isEnabled).toBe(false);
    enabled = false;
    expect(result.formatPainterContinuous?.refresh?.().isEnabled).toBe(false);
    painterMode = null;
    expect(result.cancelFormatPainter?.refresh?.().isEnabled).toBe(false);
  });

  it("navigates revisions in read-only mode and disables commands when none exist", () => {
    let navigable = true;
    const { result, formatting } = commands(
      () => true, () => true, () => false,
    );
    formatting.hasNavigableRevisions = () => navigable;
    expect(result.nextRevision?.refresh?.().isEnabled).toBe(true);
    expect(result.previousRevision?.execute()).toBe(true);
    expect(formatting.navigateRevisionPrevious).toHaveBeenCalledOnce();
    navigable = false;
    expect(result.nextRevision?.refresh?.().isEnabled).toBe(false);
    expect(result.previousRevision?.refresh?.().isEnabled).toBe(false);
  });

  it("enables comment Resolve/Reopen only for the matching thread state", () => {
    let selected = true;
    let resolved = false;
    const { result, formatting } = commands(() => true, () => true, () => true);
    formatting.hasSelectedComment = () => selected;
    formatting.canManageSelectedComment = () => selected;
    formatting.canDeleteSelectedComment = () => selected;
    formatting.isSelectedCommentResolved = () => resolved;
    expect(result.resolveComment?.refresh?.().isEnabled).toBe(true);
    expect(result.reopenComment?.refresh?.().isEnabled).toBe(false);
    expect(result.deleteComment?.refresh?.().isEnabled).toBe(true);
    resolved = true;
    expect(result.resolveComment?.refresh?.().isEnabled).toBe(false);
    expect(result.reopenComment?.refresh?.().isEnabled).toBe(true);
    selected = false;
    expect(result.reopenComment?.refresh?.().isEnabled).toBe(false);
    expect(result.deleteComment?.refresh?.().isEnabled).toBe(false);
  });

  it("registers both TOC commands as actual executable actions", () => {
    const { result, formatting } = commands(() => true, () => true, () => true);
    expect(result.insertTableOfContents).toBeDefined();
    expect(result.updateTableOfContents).toBeDefined();
    expect(result.insertTableOfContents?.execute()).toBe(true);
    expect(result.updateTableOfContents?.execute()).toBe(true);
    expect(formatting.insertTableOfContents).toHaveBeenCalledOnce();
    expect(formatting.updateTableOfContents).toHaveBeenCalledOnce();
  });

  it("disables updating an absent TOC and respects read-only mode", () => {
    let enabled = true;
    let toc = false;
    const { result } = commands(() => enabled, () => toc, () => true);
    expect(result.updateTableOfContents?.refresh?.().isEnabled).toBe(false);
    toc = true;
    expect(result.updateTableOfContents?.refresh?.().isEnabled).toBe(true);
    enabled = false;
    expect(result.updateTableOfContents?.refresh?.().isEnabled).toBe(false);
  });

  it("enables accepting or rejecting revisions only for a resolvable selection", () => {
    let selected = false;
    let enabled = true;
    const { result } = commands(() => enabled, () => true, () => selected);
    for (const command of ["acceptRevisions", "rejectRevisions"] as const) {
      expect(result[command]?.refresh?.().isEnabled).toBe(false);
    }
    selected = true;
    for (const command of ["acceptRevisions", "rejectRevisions"] as const) {
      expect(result[command]?.refresh?.().isEnabled).toBe(true);
    }
    enabled = false;
    expect(result.acceptRevisions?.refresh?.().isEnabled).toBe(false);
  });

  it("reports active toggle state instead of always appearing inactive", () => {
    const { result } = commands(() => true, () => true, () => true);
    expect(result.toggleTrackChanges?.refresh?.().isActive).toBe(true);
    expect(result.toggleShowMargins?.refresh?.().isActive).toBe(false);
    expect(result.toggleShowParagraphMarks?.refresh?.().isActive).toBe(true);
  });
});
