import type { EditorClipboardActions } from "./createEditorClipboardActions.js";
import { createEffect } from "solid-js";
import type { BooleanStyleKey } from "@/ui/toolbarStyleState.js";
import { getDocumentParagraphs, type EditorState } from "@/core/model.js";
import type { EditorLogger } from "@/utils/logger.js";
import type { OasisEditorClientController } from "@/app/client/OasisEditorClient.js";
import type { TranslateFn } from "@/i18n/index.js";
import { createAppCommandsController } from "./createAppCommandsController.js";
import { createNewDocumentAction } from "./newDocumentAction.js";
import { createEditorKeyboardBinding } from "./createEditorKeyboardBinding.js";
import { connectEditorClientHost } from "./connectEditorClientHost.js";
import { useEditorRuntimeBootstrap } from "./useEditorRuntimeBootstrap.js";
import { createRepeatTracking } from "./createRepeatTracking.js";
import type { Editor } from "@/core/Editor.js";
import type { createEditorDocumentRuntime } from "./createEditorDocumentRuntime.js";
import type { createEditorInteractionRuntime } from "./createEditorInteractionRuntime.js";
import type { EditorCommentComposer } from "./createEditorCommentComposer.js";
import type {
  OasisEditorAppDocumentProps,
  OasisEditorAppRuntimeProps,
} from "../OasisEditorAppProps.js";
import type { DocumentPersistence } from "@/app/controllers/useEditorPersistence.js";
import type { EditorProofingReview } from "@/app/controllers/useEditorProofingReview.js";
import type { OasisEditorUiState } from "@/app/client/OasisEditorClient.js";
import type { TablePropertiesDialogInitialValues } from "@/ui/components/Dialogs/TablePropertiesDialog.js";
import { readTableProperties } from "@/app/services/tablePropertiesService.js";
import { collectAllRevisionIds } from "@/core/commands/history.js";

type DocumentRuntime = ReturnType<typeof createEditorDocumentRuntime>;
type InteractionRuntime = ReturnType<typeof createEditorInteractionRuntime>;

interface LinkDialogSetter {
  (state: { isOpen: boolean; initialHref: string }): void;
}

export interface EditorCommandRuntimeDeps {
  clipboardActions?: EditorClipboardActions;
  document: DocumentRuntime;
  interaction: InteractionRuntime;
  commentComposer: EditorCommentComposer;
  state: EditorState;
  logger: EditorLogger;
  isReadOnly: () => boolean;
  focusInput: () => void;
  applyState: (next: EditorState) => void;
  getStateSnapshot: () => EditorState;
  cloneState: (state: EditorState) => EditorState;
  setFocused: (focused: boolean) => void;
  setInitialLoading: (loading: boolean) => void;
  getForcePlainTextPaste: () => boolean;
  setForcePlainTextPaste: (value: boolean) => void;
  locale: () => string;
  translator: TranslateFn;
  runtimeClient: OasisEditorClientController;
  runtimeOptions: () => OasisEditorAppRuntimeProps;
  documentOptions: () => OasisEditorAppDocumentProps;
  importInputRef: () => HTMLInputElement | undefined;
  imageInputRef: () => HTMLInputElement | undefined;
  setLinkDialog: LinkDialogSetter;
  setImageAltDialog: (state: { isOpen: boolean; initialAlt: string }) => void;
  setImageCaptionDialog: (state: {
    isOpen: boolean;
    initialCaption: string;
  }) => void;
  setNewDocumentDialog: (state: { isOpen: boolean }) => void;
  setSymbolDialog: (state: { isOpen: boolean }) => void;
  setTablePropertiesDialog: (state: {
    isOpen: boolean;
    initial: TablePropertiesDialogInitialValues;
  }) => void;
  setEquationDialog: (state: {
    isOpen: boolean;
    initial?: import("@/core/model.js").EditorMathExpression;
    targetRunId?: string;
  }) => void;
  openNativeChartData: () => void;
  setFontDialog: (state: {
    isOpen: boolean;
    initial: import("@/ui/components/Dialogs/FontDialog.js").FontDialogInitialValues;
  }) => void;
  setParagraphDialog: (state: {
    isOpen: boolean;
    initial: import("@/ui/components/Dialogs/ParagraphDialog.js").ParagraphDialogInitialValues;
  }) => void;
  setRevisionBulkDialog: (state: {
    isOpen: boolean;
    action: "accept" | "reject";
    count: number;
  }) => void;
  toggleOutline: () => void;
  isOutlineVisible: () => boolean;
  toggleRevisionsPanel: () => void;
  revisionsPanelVisible: () => boolean;
  proofingReview: EditorProofingReview;
  commandSearch: {
    isOpen: () => boolean;
    setIsOpen: (open: boolean) => void;
  };
  setCommandSearchOpen: (open: boolean) => void;
  /** Extra tap invoked after every command bus execution (QAT refresh). */
  onExecutedTap?: () => void;
  getUiState: () => OasisEditorUiState;
  updateUiState: (patch: OasisEditorUiState) => OasisEditorUiState;
  zoom: {
    zoomPercent: () => number;
    setZoomPercent: (value: number) => void;
    adjustZoom: (delta: number) => void;
  };
}

/**
 * Phase C of the editor runtime: the command controller, the public runtime
 * bootstrap (plugins/toolbar/menu), the imperative client host wiring, the
 * runtime dispatch effect and the keyboard binding. Runs synchronously after
 * the document and interaction runtimes, preserving creation order. Reads the
 * earlier phases through their returned bags. Extracted from `OasisEditorApp`
 * (S1).
 */
export function createEditorCommandRuntime(
  deps: EditorCommandRuntimeDeps,
): ReturnType<typeof createEditorCommandRuntimeImpl> {
  return createEditorCommandRuntimeImpl(deps);
}

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
function createEditorCommandRuntimeImpl(deps: EditorCommandRuntimeDeps) {
  const { document: doc, interaction, runtimeClient } = deps;

  const { commandsController, keyboardCommandsController } =
    createAppCommandsController({
      state: deps.state,
      logger: deps.logger,
      applyState: deps.applyState,
      applyTransactionalState: doc.applyTransactionalState,
      clearPreferredColumn: doc.clearPreferredColumn,
      resetTransactionGrouping: doc.resetTransactionGrouping,
      focusInput: deps.focusInput,
      selectedImageRun: interaction.selectedImageRun,
      tableOps: interaction.tableOps,
      toolbarStyleState: interaction.styleController.toolbarStyleState,
      applyBooleanStyleCommand: (style: BooleanStyleKey): void =>
        interaction.styleController.applyToolbarBooleanStyleCommand(style),
      locale: deps.locale,
      setLinkDialog: deps.setLinkDialog,
      setImageAltDialog: deps.setImageAltDialog,
      setImageCaptionDialog: deps.setImageCaptionDialog,
      setFontDialog: deps.setFontDialog,
      setParagraphDialog: deps.setParagraphDialog,
    });

  // Repeat-last-action tracking is created before plugin initialization so the
  // essentials capability can register the command; the executor binds to the
  // runtime editor once it exists (repeats only happen on user action).
  let runtimeEditorFn: (() => Editor) | undefined;
  const repeatTracking = createRepeatTracking(
    (command, payload): unknown => {
      if (!runtimeEditorFn) {
        throw new Error("repeat tracking used before ready");
      }
      return runtimeEditorFn().commands.execute(command, payload);
    },
    (command, payload): boolean => {
      if (!runtimeEditorFn) return false;
      return runtimeEditorFn().commands.canExecute(command, payload);
    },
  );
  const repeatLastAction = (): void => {
    repeatTracking.execute();
  };
  const canRepeatLastAction = (): boolean => repeatTracking.canExecute();

  const {
    runtimeReady,
    runtimeEditor,
    commandStateOf,
    toolbarHost,
    toolbarRegistry,
    menuRegistry,
  } = useEditorRuntimeBootstrap({
    essentials: {
      clipboardActions: deps.clipboardActions,
      state: (): EditorState => deps.state,
      isReadOnly: deps.isReadOnly,
      forcePlainTextPaste: {
        get: deps.getForcePlainTextPaste,
        set: deps.setForcePlainTextPaste,
      },
      undoStack: doc.undoStack,
      redoStack: doc.redoStack,
      commandsController,
      keyboardCommandsController,
      historyActions: doc.historyActions,
      styleController: interaction.styleController,
      formatPainter: interaction.formatPainter,
      commentComposer: deps.commentComposer,
      tableOps: interaction.tableOps,
      docIO: doc.docIO,
      importInputRef: deps.importInputRef,
      imageInputRef: deps.imageInputRef,
      selectedImageRun: interaction.selectedImageRun,
      imageCropMode: {
        isActive: interaction.imageOps.cropMode,
        toggle: interaction.imageOps.toggleCropMode,
      },
      selectionBoxes: doc.selectionBoxes,
      focusInput: deps.focusInput,
      clearPreferredColumn: doc.clearPreferredColumn,
      resetTransactionGrouping: doc.resetTransactionGrouping,
      applyState: deps.applyState,
      applyTransactionalState: doc.applyTransactionalState,
      findReplace: {
        setIsOpen: interaction.fr.setIsOpen,
      },
      newDocument: createNewDocumentAction({
        isDirty: (): boolean => runtimeClient.isDirty(),
        resetDocument: (): void => runtimeClient.resetDocument(),
        requestConfirmation: (): void =>
          deps.setNewDocumentDialog({ isOpen: true }),
      }),
      saveDocument: (): void => {
        void runtimeClient
          .save()
          .catch((error: unknown): void =>
            deps.logger.error("document:save failed", error),
          );
      },
      openSymbolDialog: (): void => deps.setSymbolDialog({ isOpen: true }),
      openCommandSearch: (): void => deps.setCommandSearchOpen(true),
      repeatLastAction,
      canRepeatLastAction,
      openTablePropertiesDialog: (activeTab?: "table" | "cell"): void => {
        const initial = readTableProperties(deps.state, activeTab ?? "table");
        if (!initial) return;
        deps.setTablePropertiesDialog({ isOpen: true, initial });
      },
      openEquationDialog: (): void => {
        const focus = deps.state.selection.focus;
        const paragraph = getDocumentParagraphs(deps.state.document).find(
          (block) => block.id === focus.paragraphId,
        );
        if (paragraph?.type === "paragraph") {
          let offset = 0;
          for (const run of paragraph.runs) {
            if (
              run.kind === "math" &&
              focus.offset >= offset &&
              focus.offset <= offset + run.text.length
            ) {
              deps.setEquationDialog({
                isOpen: true,
                initial: run.math,
                targetRunId: run.id,
              });
              return;
            }
            offset += run.text.length;
          }
        }
        deps.setEquationDialog({ isOpen: true });
      },
      openNativeChartData: deps.openNativeChartData,
      openFontDialog: commandsController.openFontDialog,
      openParagraphDialog: commandsController.openParagraphDialog,
      requestAcceptAllRevisions: (): void => {
        deps.setRevisionBulkDialog({
          isOpen: true,
          action: "accept",
          count: collectAllRevisionIds(deps.state).size,
        });
      },
      requestRejectAllRevisions: (): void => {
        deps.setRevisionBulkDialog({
          isOpen: true,
          action: "reject",
          count: collectAllRevisionIds(deps.state).size,
        });
      },
      toggleOutlinePanel: deps.toggleOutline,
      isOutlineVisible: deps.isOutlineVisible,
      toggleRevisionsPanel: deps.toggleRevisionsPanel,
      revisionsPanelVisible: deps.revisionsPanelVisible,
      proofingReview: deps.proofingReview,
    },
    externalPlugins: deps.runtimeOptions().plugins,
    t: deps.translator,
    customizeToolbar: deps.runtimeOptions().customizeToolbar,
    customizeMenubar: deps.runtimeOptions().customizeMenubar,
    initialDocument: deps.getStateSnapshot().document,
    focusEditor: deps.focusInput,
    logger: deps.logger,
    onExecuted: (command: string, payload?: unknown): void => {
      repeatTracking.record(command, payload);
      deps.onExecutedTap?.();
    },
    onReady: (editor): void => {
      runtimeEditorFn = (): Editor => editor;
      runtimeClient.resolveReady(editor);
      deps.runtimeOptions().onReady?.(runtimeClient);
    },
    onSettled: (): void => {
      deps.setInitialLoading(false);
    },
    onError: (error): void => runtimeClient.rejectReady(error),
  });

  connectEditorClientHost(runtimeClient, {
    runtimeReady,
    runtimeEditor,
    getStateSnapshot: deps.getStateSnapshot,
    cloneState: deps.cloneState,
    applyState: deps.applyState,
    applyTransactionalState: doc.applyTransactionalState,
    resetEditorChromeState: doc.resetEditorChromeState,
    focusInput: deps.focusInput,
    setFocused: deps.setFocused,
    clearHistory: doc.clearHistory,
    getPersistence: (): DocumentPersistence =>
      deps.documentOptions().persistence ?? doc.fallbackPersistence,
    docIO: doc.docIO,
    getUiState: deps.getUiState,
    updateUiState: deps.updateUiState,
    getZoom: deps.zoom.zoomPercent,
    setZoom: deps.zoom.setZoomPercent,
    adjustZoom: deps.zoom.adjustZoom,
    toolbarRegistry,
    menuRegistry,
  });

  createEffect((): void => {
    if (!runtimeReady()) return;
    deps.state.document;
    deps.state.selection;
    deps.state.activeSectionIndex;
    deps.state.activeZone;
    const snapshot = deps.cloneState(deps.getStateSnapshot());
    runtimeEditor().dispatch((): EditorState => snapshot);
  });

  const { handleKeyDown } = createEditorKeyboardBinding({
    state: (): EditorState => deps.state,
    isReadOnly: deps.isReadOnly,
    logger: deps.logger,
    focusInput: deps.focusInput,
    clearPreferredColumn: doc.clearPreferredColumn,
    resetTransactionGrouping: doc.resetTransactionGrouping,
    applyState: deps.applyState,
    applyTransactionalState: doc.applyTransactionalState,
    setForcePlainTextPaste: deps.setForcePlainTextPaste,
    selectedImageRun: interaction.selectedImageRun,
    commandsController: keyboardCommandsController,
    tableOps: interaction.tableOps,
    navigation: interaction.navigation,
    historyActions: doc.historyActions,
    styleController: interaction.styleController,
    findReplace: interaction.fr,
    commandSearch: deps.commandSearch,
    runtimeEditor,
  });

  return {
    commandsController,
    runtimeReady,
    runtimeEditor,
    commandStateOf,
    toolbarHost,
    toolbarRegistry,
    menuRegistry,
    handleKeyDown,
  };
}
