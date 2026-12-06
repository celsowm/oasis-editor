import type { EditorClipboardActions } from "./createEditorClipboardActions.js";
import type { MergeKey } from "@/core/transactionMergeKeys.js";
import type { EditorSelection, EditorState } from "@/core/model.js";
import type { ToolbarStyleState } from "@/ui/toolbarStyleState.js";
import type { TranslateFn } from "@/i18n/index.js";
import type { EditorLogger } from "@/utils/logger.js";
import type { createEditorTableOperations } from "@/app/controllers/useEditorTableOperations.js";
import type { FontDialogInitialValues } from "@/ui/components/Dialogs/FontDialog.js";
import type { ParagraphDialogInitialValues } from "@/ui/components/Dialogs/ParagraphDialog.js";
import type { TablePropertiesDialogInitialValues } from "@/ui/components/Dialogs/TablePropertiesDialog.js";

import { createEditorFontOptions } from "./useEditorFontOptions.js";
import { createFontDialogBridge } from "./useFontDialogBridge.js";
import { createParagraphDialogBridge } from "./useParagraphDialogBridge.js";
import { createTablePropertiesDialogBridge } from "./useTablePropertiesDialogBridge.js";
import { createEditorContextMenuClipboard } from "./useEditorContextMenuClipboard.js";
import { createEditorTableContextMenuActions } from "./createEditorTableContextMenuActions.js";
import { createEditorProofingContextMenu } from "@/app/controllers/useEditorProofingContextMenu.js";
import type { ProofingController } from "@/core/proofing/index.js";
import type { SurfaceHit } from "@/ui/canvas/CanvasHitTestService.js";
import type { ContextMenuItem } from "@/ui/components/ContextMenu/ContextMenu.js";

type EditorTableOperations = ReturnType<typeof createEditorTableOperations>;

interface DialogState<TInitial> {
  isOpen: boolean;
  initial: TInitial;
}

interface ContextMenuState {
  isOpen: boolean;
  x: number;
  y: number;
}

export interface EditorChromeDeps {
  clipboardActions?: EditorClipboardActions;
  state: () => EditorState;
  selection: () => EditorSelection;
  toolbarStyleState: () => ToolbarStyleState;
  isReadOnly: () => boolean;
  t: TranslateFn;
  logger: EditorLogger;
  setFontDialog: (state: DialogState<FontDialogInitialValues>) => void;
  setParagraphDialog: (
    state: DialogState<ParagraphDialogInitialValues>,
  ) => void;
  setTablePropertiesDialog: (
    state: DialogState<TablePropertiesDialogInitialValues>,
  ) => void;
  setContextMenu: (state: ContextMenuState) => void;
  clearPreferredColumn: () => void;
  resetTransactionGrouping: () => void;
  applyTransactionalState: (
    producer: (current: EditorState) => EditorState,
    options?: { mergeKey?: MergeKey },
  ) => void;
  applyTableAwareParagraphEdit: (
    state: EditorState,
    edit: (state: EditorState) => EditorState,
  ) => EditorState;
  focusInput: () => void;
  promptForLink: () => void;
  tableOps: EditorTableOperations;
  /** Optional proofing session and logical pointer hit resolver (PF-07). */
  proofing?: { getController: () => ProofingController | null };
  resolveSurfaceHitAtPoint?: (
    clientX: number,
    clientY: number,
  ) => SurfaceHit | null;
}

/**
 * Owns the editor "chrome": font option catalogues, the font/paragraph/table
 * dialog bridges and the context-menu clipboard wiring. Extracted from
 * `OasisEditorApp` so the composition root only creates and renders contexts
 * instead of mapping every dialog/menu callback by hand (S1).
 */
export function createEditorChrome(
  deps: EditorChromeDeps,
): ReturnType<typeof createEditorChromeImpl> {
  return createEditorChromeImpl(deps);
}

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
function createEditorChromeImpl(deps: EditorChromeDeps) {
  const {
    computeFontFamilyOptions,
    computeFontSizeOptions,
    loadLocalFontFamilyOptions,
  } = createEditorFontOptions({
    state: deps.state,
    toolbarStyleState: deps.toolbarStyleState,
  });

  const fontDialogBridge = createFontDialogBridge({
    toolbarStyleState: deps.toolbarStyleState,
    selection: deps.selection,
    isReadOnly: deps.isReadOnly,
    loadLocalFontFamilyOptions,
    setFontDialog: deps.setFontDialog,
    setContextMenu: deps.setContextMenu,
    clearPreferredColumn: deps.clearPreferredColumn,
    resetTransactionGrouping: deps.resetTransactionGrouping,
    applyTransactionalState: deps.applyTransactionalState,
    focusInput: deps.focusInput,
  });
  const openFontDialog = fontDialogBridge.openFontDialog;

  const paragraphDialogBridge = createParagraphDialogBridge({
    toolbarStyleState: deps.toolbarStyleState,
    isReadOnly: deps.isReadOnly,
    setParagraphDialog: deps.setParagraphDialog,
    setContextMenu: deps.setContextMenu,
    clearPreferredColumn: deps.clearPreferredColumn,
    resetTransactionGrouping: deps.resetTransactionGrouping,
    applyTransactionalState: deps.applyTransactionalState,
    focusInput: deps.focusInput,
  });
  const openParagraphDialog = paragraphDialogBridge.openParagraphDialog;

  const tablePropertiesDialogBridge = createTablePropertiesDialogBridge({
    state: deps.state,
    isReadOnly: deps.isReadOnly,
    setTablePropertiesDialog: deps.setTablePropertiesDialog,
    setContextMenu: deps.setContextMenu,
    clearPreferredColumn: deps.clearPreferredColumn,
    resetTransactionGrouping: deps.resetTransactionGrouping,
    applyTransactionalState: deps.applyTransactionalState,
    focusInput: deps.focusInput,
  });
  const openTablePropertiesDialog =
    tablePropertiesDialogBridge.openTablePropertiesDialog;

  const applyTableContextCommand = (
    producer: (current: EditorState) => EditorState,
    mergeKey: MergeKey,
  ): void => {
    deps.applyTransactionalState(producer, { mergeKey });
    deps.focusInput();
  };

  const proofingContextMenu = deps.proofing
    ? createEditorProofingContextMenu({
        state: deps.state,
        isReadOnly: deps.isReadOnly,
        t: deps.t,
        logger: deps.logger,
        proofing: deps.proofing,
        applyTransactionalState: deps.applyTransactionalState,
        focusInput: deps.focusInput,
      })
    : null;

  const contextMenuClipboard = createEditorContextMenuClipboard({
    clipboardActions: deps.clipboardActions,
    state: deps.state,
    isReadOnly: deps.isReadOnly,
    t: deps.t,
    logger: deps.logger,
    setContextMenu: deps.setContextMenu,
    clearPreferredColumn: deps.clearPreferredColumn,
    resetTransactionGrouping: deps.resetTransactionGrouping,
    applyTransactionalState: deps.applyTransactionalState,
    applyTableAwareParagraphEdit: deps.applyTableAwareParagraphEdit,
    focusInput: deps.focusInput,
    promptForLink: deps.promptForLink,
    openFontDialog,
    openParagraphDialog,
    table: createEditorTableContextMenuActions({
      state: deps.state,
      tableOps: deps.tableOps,
      isInsideTable: tablePropertiesDialogBridge.isInsideTable,
      openTablePropertiesDialog,
      applyTableContextCommand,
    }),
  });

  const buildContextMenuItems = (): ContextMenuItem[] => [
    ...(proofingContextMenu?.buildItems() ?? []),
    ...contextMenuClipboard.buildContextMenuItems(),
  ];

  const openEditorContextMenuAtPoint = (
    clientX: number,
    clientY: number,
    options: { requireProofing?: boolean } = {},
  ): boolean => {
    const targeted =
      proofingContextMenu?.openAtHit(
        deps.resolveSurfaceHitAtPoint?.(clientX, clientY) ?? null,
      ) ?? false;
    // Touch long-press retains its existing selection behavior unless it can
    // offer proofing actions. Mouse/keyboard always keep the ordinary menu.
    if (options.requireProofing && !targeted) return false;
    deps.setContextMenu({ isOpen: true, x: clientX, y: clientY });
    return true;
  };

  const handleEditorContextMenu = (event: MouseEvent): void => {
    event.preventDefault();
    openEditorContextMenuAtPoint(event.clientX, event.clientY);
  };

  const handleEditorContextMenuKeyboard = (
    event: KeyboardEvent & { currentTarget: HTMLTextAreaElement },
  ): void => {
    event.preventDefault();
    proofingContextMenu?.openAtSelection();
    const rect = event.currentTarget.getBoundingClientRect();
    deps.setContextMenu({
      isOpen: true,
      x: rect.left,
      y: rect.bottom,
    });
  };

  const closeContextMenu = (): void => {
    proofingContextMenu?.close();
    contextMenuClipboard.closeContextMenu();
  };

  return {
    computeFontFamilyOptions,
    computeFontSizeOptions,
    applyFontDialogValues: fontDialogBridge.applyFontDialogValues,
    applyParagraphDialogValues:
      paragraphDialogBridge.applyParagraphDialogValues,
    setParagraphDialogDefault: paragraphDialogBridge.setParagraphDialogDefault,
    applyTablePropertiesDialogValues:
      tablePropertiesDialogBridge.applyTablePropertiesDialogValues,
    buildContextMenuItems,
    openEditorContextMenuAtPoint,
    handleEditorContextMenu,
    handleEditorContextMenuKeyboard,
    closeContextMenu,
  };
}
