import { applyUnderlineStyle } from "@/core/commands/textFormatting.js";
import type { EditorUnderlineStyle } from "@/core/model.js";
import { MERGE_KEYS } from "@/core/transactionMergeKeys.js";
import {
  insertPageBreakAtSelection,
  insertSectionBreakAtSelection,
  setParagraphNamedStyle,
  setParagraphStyle,
  updateSectionSettings,
} from "@/core/commands/block.js";
import { insertFootnote } from "@/core/commands/footnotes.js";
import {
  acceptAllRevisions,
  acceptRevisionsInSelection,
  rejectAllRevisions,
  rejectRevisionsInSelection,
  toggleTrackChanges,
  toggleRevisionMarkup,
  setReviewDisplayMode,
} from "@/core/commands/history.js";
import {
  applyShowMarkup,
  type ShowMarkupPayload,
} from "@/core/commands/reviewMarkup.js";
import {
  getSelectedImageCaption,
  setSelectedImageCaption,
  setSelectedImageAlt,
  setSelectedImageWidthCm,
  setSelectedImageHeightCm,
  applySelectedImageCropAspect,
  applySelectedImageCropFill,
  applySelectedImageCropFit,
  resetSelectedImageCrop,
  setSelectedImageCropShape,
  setSelectedImageBorder,
  flipSelectedImage,
  rotateSelectedImageByStep,
  setSelectedImageTransparency,
  resetSelectedImage,
  type ImageBorderPatch,
  type ImageCropAspectMode,
} from "@/core/commands/image.js";
import {
  getLinkAtSelection,
  setLinkAtSelection,
} from "@/core/commands/link.js";
import {
  clearParagraphListAtSelection,
  indentParagraphList,
  outdentParagraphList,
  setParagraphListFormat,
  setParagraphListStartAt,
  splitListItemAtSelection,
  toggleParagraphList,
} from "@/core/commands/list.js";
import {
  changeSelectedTextCase,
  clearSelectedTextFormatting,
  setTextStyleValue,
  toggleCharacterBorder,
  toggleTextStyle,
} from "@/core/commands/text.js";
import {
  getActiveSectionIndex,
  findParagraphTableLocation,
  getParagraphs,
  getParagraphText,
  getRunImage,
  positionToParagraphOffset,
  type EditorParagraphListStyle,
  type EditorParagraphStyle,
  type EditorSection,
  type EditorSectionBreakType,
  type EditorState,
  type EditorTextStyle,
  EditorParagraphNode,
} from "@/core/model.js";
import { normalizeSelection } from "@/core/selection.js";
import type { TextCaseMode } from "@/core/commands/text.js";
import type {
  BooleanStyleKey,
  ParagraphStyleKey,
  ToolbarStyleState,
} from "@/ui/toolbarStyleState.js";
import type { EditorLogger } from "@/utils/logger.js";
import type {
  EditorTransactionPort,
  FocusInputPort,
  SelectedImageQueryPort,
} from "./controllerPorts.js";

export interface EditorCommandsControllerDeps
  extends EditorTransactionPort, FocusInputPort, SelectedImageQueryPort {
  state: EditorState;
  logger: EditorLogger;
  applySelectionAwareTextCommand: (
    command: (current: EditorState) => EditorState,
  ) => void;
  toolbarStyleState: () => ToolbarStyleState;
  selectionCollapsed: () => boolean;
  openLinkDialog: (initialHref: string) => void;
  openImageAltDialog: (initialAlt: string) => void;
  openImageCaptionDialog: (initialCaption: string) => void;
  openFontDialog: () => void;
  openParagraphDialog: (tabPosition?: number) => void;
  imageCaptionLabel: () => string;
}

/**
 * Parses a crop aspect-ratio preset id into an {@link ImageCropAspectMode}.
 * Accepts `"a:b"` / `"a/b"` ratios and the reset aliases `reset`/`fit`/`fill`.
 * Returns `null` for unrecognized input.
 */
function parseCropAspectPreset(preset: string): ImageCropAspectMode | null {
  const value = preset.trim().toLowerCase();
  if (value === "reset" || value === "fit" || value === "fill") {
    return "reset";
  }
  const parts = value.split(/[:/]/);
  if (parts.length !== 2) {
    return null;
  }
  const a = Number(parts[0]);
  const b = Number(parts[1]);
  if (!Number.isFinite(a) || !Number.isFinite(b) || a <= 0 || b <= 0) {
    return null;
  }
  return a / b;
}

export function createEditorCommandsController(
  deps: EditorCommandsControllerDeps,
): ReturnType<typeof createEditorCommandsControllerImpl> {
  return createEditorCommandsControllerImpl(deps);
}

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
function createEditorCommandsControllerImpl(
  deps: EditorCommandsControllerDeps,
) {
  const {
    state,
    logger,
    applyState,
    applyTransactionalState,
    applySelectionAwareTextCommand,
    applySelectionAwareParagraphCommand,
    applyTableAwareParagraphEdit,
    focusInput,
    clearPreferredColumn,
    resetTransactionGrouping,
    toolbarStyleState,
    selectionCollapsed,
    selectedImageRun,
  } = deps;

  // Ceremony wrappers: each owns the clearPreferredColumn → resetTransactionGrouping
  // → apply → focusInput sequence so call sites only supply the domain logic.

  const execState = (next: EditorState): void => {
    clearPreferredColumn();
    resetTransactionGrouping();
    applyState(next);
    focusInput();
  };

  const execText = (producer: (current: EditorState) => EditorState): void => {
    clearPreferredColumn();
    resetTransactionGrouping();
    applySelectionAwareTextCommand(producer);
    focusInput();
  };

  const execParagraph = (
    producer: (current: EditorState) => EditorState,
  ): void => {
    clearPreferredColumn();
    resetTransactionGrouping();
    applySelectionAwareParagraphCommand(producer);
    focusInput();
  };

  const execTransactional = (
    producer: (current: EditorState) => EditorState,
    options?: Parameters<typeof applyTransactionalState>[1],
  ): void => {
    clearPreferredColumn();
    resetTransactionGrouping();
    applyTransactionalState(producer, options);
    focusInput();
  };

  const getSelectedParagraphRange = (): EditorParagraphNode[] => {
    const normalized = normalizeSelection(state);
    return getParagraphs(state).slice(
      normalized.startIndex,
      normalized.endIndex + 1,
    );
  };

  const selectionTouchesList = (): boolean =>
    getSelectedParagraphRange().some((paragraph): boolean =>
      Boolean(paragraph.list),
    );

  const focusedParagraph = (): EditorParagraphNode | null => {
    const focusParagraphId = state.selection.focus.paragraphId;
    return (
      getParagraphs(state).find(
        (paragraph): boolean => paragraph.id === focusParagraphId,
      ) ?? null
    );
  };

  const handleListTab = (direction: "indent" | "outdent"): boolean => {
    if (
      findParagraphTableLocation(
        state.document,
        state.selection.focus.paragraphId,
        getActiveSectionIndex(state),
      )
    ) {
      return false;
    }

    if (!selectionTouchesList()) {
      return false;
    }

    execParagraph((current): EditorState =>
      direction === "indent"
        ? indentParagraphList(current)
        : outdentParagraphList(current),
    );
    return true;
  };

  const handleListEnter = (): boolean => {
    const paragraph = focusedParagraph();
    if (!paragraph?.list) {
      return false;
    }

    // Branching apply: ceremony wraps both branches manually.
    clearPreferredColumn();
    resetTransactionGrouping();
    if (selectionCollapsed() && getParagraphText(paragraph).length === 0) {
      applySelectionAwareParagraphCommand((current): EditorState =>
        clearParagraphListAtSelection(current),
      );
    } else {
      applyTransactionalState(
        (current): EditorState =>
          applyTableAwareParagraphEdit(current, (temp): EditorState =>
            splitListItemAtSelection(temp),
          ),
        { mergeKey: MERGE_KEYS.splitListItem },
      );
    }
    focusInput();
    return true;
  };

  const handleListBoundaryBackspace = (
    event: KeyboardEvent & { currentTarget: HTMLTextAreaElement },
  ): boolean => {
    const paragraph = focusedParagraph();
    if (!paragraph?.list || !selectionCollapsed()) {
      return false;
    }

    const paragraphOffset = positionToParagraphOffset(
      paragraph,
      state.selection.focus,
    );
    if (paragraphOffset !== 0) {
      return false;
    }

    // Extra step between apply and focusInput: ceremony is manual here.
    clearPreferredColumn();
    resetTransactionGrouping();
    applySelectionAwareParagraphCommand((current): EditorState =>
      outdentParagraphList(current),
    );
    event.currentTarget.value = "";
    focusInput();
    return true;
  };

  const selectionTableLocation = (): string => {
    const sel = state.selection;
    const secIdx = getActiveSectionIndex(state);
    const anchorLoc = findParagraphTableLocation(
      state.document,
      sel.anchor.paragraphId,
      secIdx,
    );
    const focusLoc = findParagraphTableLocation(
      state.document,
      sel.focus.paragraphId,
      secIdx,
    );
    if (anchorLoc && focusLoc && anchorLoc.blockIndex === focusLoc.blockIndex) {
      return ` [table b${anchorLoc.blockIndex} r${anchorLoc.rowIndex}:c${anchorLoc.cellIndex}→r${focusLoc.rowIndex}:c${focusLoc.cellIndex}]`;
    }
    return "";
  };

  const applyBooleanStyleCommand = (key: BooleanStyleKey): void => {
    if (selectionCollapsed()) {
      return;
    }
    const sel = state.selection;
    logger.info(
      `toggleStyle:${key} at ${sel.anchor.paragraphId}:${sel.anchor.runId}[${sel.anchor.offset}..${sel.focus.offset}]${selectionTableLocation()}`,
    );
    execText((current): EditorState => toggleTextStyle(current, key));
  };

  const applyUnderlineStyleCommand = (
    style: EditorUnderlineStyle | null,
  ): void => {
    if (selectionCollapsed()) return;
    execText((current): EditorState => applyUnderlineStyle(current, style));
  };

  const applyToggleCharacterBorderCommand = (): void => {
    if (selectionCollapsed()) {
      return;
    }
    execText((current): EditorState => toggleCharacterBorder(current));
  };

  const applyValueStyleCommand = <
    K extends
      | "styleId"
      | "fontFamily"
      | "fontSize"
      | "color"
      | "highlight"
      | "shading"
      | "language"
      | "textEffect"
      | "link"
      | "underlineStyle",
  >(
    key: K,
    value: EditorTextStyle[K] | null,
  ): void => {
    if (selectionCollapsed()) {
      return;
    }
    const sel = state.selection;
    logger.info(
      `setStyle:${key}=${JSON.stringify(value)} at ${sel.anchor.paragraphId}:${sel.anchor.runId}[${sel.anchor.offset}..${sel.focus.offset}]${selectionTableLocation()}`,
    );
    execText((current): EditorState => setTextStyleValue(current, key, value));
  };

  const applyChangeTextCaseCommand = (mode: TextCaseMode): void => {
    if (selectionCollapsed()) {
      return;
    }
    execText((current): EditorState => changeSelectedTextCase(current, mode));
  };

  const applyClearFormattingCommand = (): void => {
    if (selectionCollapsed()) {
      return;
    }
    execText((current): EditorState => clearSelectedTextFormatting(current));
  };

  const applyParagraphStyleCommand = <K extends ParagraphStyleKey>(
    key: K,
    value: EditorParagraphStyle[K] | null,
  ): void => {
    execParagraph((current): EditorState =>
      setParagraphStyle(current, key, value),
    );
  };

  const toggleParagraphFlagCommand = (
    key:
      "pageBreakBefore" | "keepWithNext" | "keepLinesTogether" | "widowControl",
  ): void => {
    const nextValue = !toolbarStyleState()[key];
    // `widowControl` defaults to on, so turning it off needs an explicit
    // `false` (deleting the key would resolve back to the default true); the
    // other pagination flags default to off and clear with null.
    if (key === "widowControl") {
      applyParagraphStyleCommand(key, nextValue);
    } else {
      applyParagraphStyleCommand(key, nextValue ? true : null);
    }
  };

  const applyParagraphListCommand = (
    kind: NonNullable<EditorParagraphListStyle["kind"]>,
  ): void => {
    execParagraph((current): EditorState => toggleParagraphList(current, kind));
  };

  const handleListFormatChange = (
    format: EditorParagraphListStyle["format"],
  ): void => {
    execParagraph((current): EditorState =>
      setParagraphListFormat(current, format),
    );
  };

  const handleListStartAtChange = (startAt: number | null): void => {
    execParagraph((current): EditorState =>
      setParagraphListStartAt(current, startAt),
    );
  };

  const applyInsertSectionBreakCommand = (
    breakType: EditorSectionBreakType,
  ): void => {
    execState(insertSectionBreakAtSelection(state, breakType));
  };

  const applyInsertPageBreakCommand = (): void => {
    execTransactional((current): EditorState =>
      applyTableAwareParagraphEdit(current, (temp): EditorState =>
        insertPageBreakAtSelection(temp),
      ),
    );
  };

  const canInsertFootnoteCommand = (): boolean =>
    (state.activeZone ?? "main") === "main";

  const applyInsertFootnoteCommand = (): void => {
    if (!canInsertFootnoteCommand()) {
      return;
    }
    execTransactional((current): EditorState => insertFootnote(current));
  };

  const handleStyleChange = (styleId: string): void => {
    execParagraph((current): EditorState =>
      setParagraphNamedStyle(current, styleId || null),
    );
  };

  const applyUpdateSectionSettingsCommand = (
    sectionIndex: number,
    settings: Partial<EditorSection>,
  ): void => {
    execState(updateSectionSettings(state, sectionIndex, settings));
  };

  const applyToggleTrackChangesCommand = (): void => {
    execTransactional(toggleTrackChanges);
  };

  const applyToggleRevisionMarkupCommand = (): void => {
    execState(toggleRevisionMarkup(state));
  };

  const applySetReviewDisplayModeCommand = (
    mode: import("@/core/model.js").EditorState["reviewDisplayMode"],
  ): void => {
    execState(setReviewDisplayMode(state, mode));
  };

  // Show Markup is a view filter: keep it off the undo stack, like the
  // existing display-mode and markup-painting toggles.
  const applyShowMarkupCommand = (payload: ShowMarkupPayload): void => {
    execState(applyShowMarkup(state, payload));
  };

  const applyToggleShowMarginsCommand = (): void => {
    applyState({ ...state, showMargins: !state.showMargins });
    focusInput();
  };

  const applyToggleShowParagraphMarksCommand = (): void => {
    applyState({ ...state, showParagraphMarks: !state.showParagraphMarks });
    focusInput();
  };

  // Revision decisions are document edits: they belong on the undo stack so a
  // mis-clicked Accept All / Reject All can be reverted with one undo.
  const applyAcceptRevisionsCommand = (): void => {
    execTransactional((current): EditorState =>
      acceptRevisionsInSelection(current),
    );
  };

  const applyRejectRevisionsCommand = (): void => {
    execTransactional((current): EditorState =>
      rejectRevisionsInSelection(current),
    );
  };

  const applyAcceptAllRevisionsCommand = (): void => {
    execTransactional((current): EditorState => acceptAllRevisions(current));
  };

  const applyRejectAllRevisionsCommand = (): void => {
    execTransactional((current): EditorState => rejectAllRevisions(current));
  };

  const applyLinkCommand = (href: string | null): void => {
    const activeLink = getLinkAtSelection(state);
    if (selectionCollapsed() && !activeLink) {
      return;
    }
    execTransactional(
      (current): EditorState => setLinkAtSelection(current, href),
      {
        mergeKey: MERGE_KEYS.link,
      },
    );
  };

  const promptForLink = (): void => {
    const activeLink = getLinkAtSelection(state) ?? "";
    if (selectionCollapsed() && !activeLink) {
      return;
    }
    deps.openLinkDialog(activeLink);
  };

  const openFontDialogCommand = (): void => deps.openFontDialog();
  const openParagraphDialogCommand = (tabPosition?: number): void =>
    deps.openParagraphDialog(tabPosition);
  const openStylesDialogCommand = (): void => {
    logger.warn("stylesDialog not yet implemented");
  };
  const openPageSetupDialogCommand = (): void => {
    logger.warn("pageSetupDialog not yet implemented");
  };

  const removeLinkCommand = (): void => {
    applyLinkCommand(null);
  };

  const applyImageAltCommand = (alt: string): void => {
    const run = selectedImageRun();
    if (!run) {
      return;
    }
    execTransactional(
      (current): EditorState => setSelectedImageAlt(current, alt),
      {
        mergeKey: MERGE_KEYS.imageAlt,
      },
    );
  };

  const promptForImageAlt = (): void => {
    const run = selectedImageRun();
    if (!run) {
      return;
    }
    const currentAlt = getRunImage(run.run)?.alt ?? "";
    deps.openImageAltDialog(currentAlt);
  };

  const applyImageCaptionCommand = (caption: string): void => {
    const run = selectedImageRun();
    if (!run) {
      return;
    }
    execTransactional(
      (current): EditorState =>
        setSelectedImageCaption(current, caption, deps.imageCaptionLabel()),
      { mergeKey: MERGE_KEYS.imageCaption },
    );
  };

  const promptForImageCaption = (): void => {
    const run = selectedImageRun();
    if (!run) {
      return;
    }
    deps.openImageCaptionDialog(getSelectedImageCaption(state) ?? "");
  };

  const applyImageWidthCmCommand = (cm: number): void => {
    if (!selectedImageRun() || !Number.isFinite(cm) || cm <= 0) {
      return;
    }
    execTransactional(
      (current): EditorState => setSelectedImageWidthCm(current, cm),
      { mergeKey: MERGE_KEYS.imageResize },
    );
  };

  const applyImageHeightCmCommand = (cm: number): void => {
    if (!selectedImageRun() || !Number.isFinite(cm) || cm <= 0) {
      return;
    }
    execTransactional(
      (current): EditorState => setSelectedImageHeightCm(current, cm),
      { mergeKey: MERGE_KEYS.imageResize },
    );
  };

  const applyImageCropAspectCommand = (preset: string): void => {
    if (!selectedImageRun()) {
      return;
    }
    const mode = parseCropAspectPreset(preset);
    if (mode === null) {
      return;
    }
    execTransactional(
      (current): EditorState =>
        mode === "reset"
          ? resetSelectedImageCrop(current)
          : applySelectedImageCropAspect(current, mode),
      { mergeKey: MERGE_KEYS.imageCrop },
    );
  };

  const applyImageCropShapeCommand = (preset: string): void => {
    if (!selectedImageRun()) return;
    execTransactional(
      (current): EditorState => setSelectedImageCropShape(current, preset),
      { mergeKey: MERGE_KEYS.imageCrop },
    );
  };

  const applyImageCropFillCommand = (): void => {
    if (!selectedImageRun()) return;
    execTransactional(
      (current): EditorState => applySelectedImageCropFill(current),
      { mergeKey: MERGE_KEYS.imageCrop },
    );
  };

  const applyImageCropFitCommand = (): void => {
    if (!selectedImageRun()) return;
    execTransactional(
      (current): EditorState => applySelectedImageCropFit(current),
      { mergeKey: MERGE_KEYS.imageCrop },
    );
  };

  const resetImageCropCommand = (): void => {
    if (!selectedImageRun()) return;
    execTransactional(
      (current): EditorState => resetSelectedImageCrop(current),
      { mergeKey: MERGE_KEYS.imageCrop },
    );
  };

  const applyImageBorderCommand = (patch: ImageBorderPatch): void => {
    if (!selectedImageRun()) {
      return;
    }
    execTransactional((current): EditorState =>
      setSelectedImageBorder(current, patch),
    );
  };

  const flipImageCommand = (axis: "horizontal" | "vertical"): void => {
    if (!selectedImageRun()) return;
    execTransactional(
      (current): EditorState => flipSelectedImage(current, axis),
      { mergeKey: MERGE_KEYS.imageFlip },
    );
  };

  const rotateImageCommand = (direction: "left" | "right"): void => {
    if (!selectedImageRun()) return;
    execTransactional(
      (current): EditorState => rotateSelectedImageByStep(current, direction),
      { mergeKey: MERGE_KEYS.imageRotate },
    );
  };

  const applyImageTransparencyCommand = (transparency: number | null): void => {
    if (!selectedImageRun()) return;
    execTransactional(
      (current): EditorState =>
        setSelectedImageTransparency(current, transparency ?? 0),
      { mergeKey: MERGE_KEYS.imageTransparency },
    );
  };

  const resetImageCommand = (): void => {
    if (!selectedImageRun()) return;
    execTransactional((current): EditorState => resetSelectedImage(current), {
      mergeKey: MERGE_KEYS.imageReset,
    });
  };

  return {
    applyBooleanStyleCommand,
    applyToggleCharacterBorderCommand,
    applyValueStyleCommand,
    applyUnderlineStyleCommand,
    applyChangeTextCaseCommand,
    applyClearFormattingCommand,
    applyParagraphStyleCommand,
    toggleParagraphFlagCommand,
    applyParagraphListCommand,
    handleListFormatChange,
    handleListStartAtChange,
    applyInsertSectionBreakCommand,
    applyInsertPageBreakCommand,
    canInsertFootnoteCommand,
    applyInsertFootnoteCommand,
    handleStyleChange,
    applyUpdateSectionSettingsCommand,
    applyToggleTrackChangesCommand,
    applyToggleRevisionMarkupCommand,
    applySetReviewDisplayModeCommand,
    applyShowMarkupCommand,
    applyToggleShowMarginsCommand,
    applyToggleShowParagraphMarksCommand,
    applyAcceptRevisionsCommand,
    applyRejectRevisionsCommand,
    applyAcceptAllRevisionsCommand,
    applyRejectAllRevisionsCommand,
    applyLinkCommand,
    promptForLink,
    openFontDialog: openFontDialogCommand,
    openParagraphDialog: openParagraphDialogCommand,
    openStylesDialog: openStylesDialogCommand,
    openPageSetupDialog: openPageSetupDialogCommand,
    removeLinkCommand,
    applyImageAltCommand,
    promptForImageAlt,
    applyImageCaptionCommand,
    promptForImageCaption,
    applyImageWidthCmCommand,
    applyImageHeightCmCommand,
    applyImageCropAspectCommand,
    applyImageCropShapeCommand,
    applyImageCropFillCommand,
    applyImageCropFitCommand,
    resetImageCropCommand,
    applyImageBorderCommand,
    flipImageCommand,
    rotateImageCommand,
    applyImageTransparencyCommand,
    resetImageCommand,
    handleListTab,
    handleListEnter,
    handleListBoundaryBackspace,
  };
}
