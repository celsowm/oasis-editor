import { createEditorClipboardActions } from "./app/createEditorClipboardActions.js";
import { ClipboardFeedback } from "./components/ClipboardFeedback.js";
import { createEffect, createSignal, onCleanup, onMount, Show } from "solid-js";
import { type EditorState, EditorSelection } from "@/core/model.js";
import {
  setDocumentZoomFitMode,
  setDocumentZoomPercent,
} from "@/core/commands/documentZoom.js";
import { MERGE_KEYS } from "@/core/transactionMergeKeys.js";
import { resolveDocumentZoomPercent } from "@/core/zoom.js";
import {
  canEditSelectedNativeChartData,
  createNativeChartDataDraft,
  getSelectedNativeChartData,
} from "@/core/commands/nativeChartData.js";

import { createEditorLogger } from "@/utils/logger.js";
import {
  startLongTaskObserver,
  installGlobalReport,
  registerDomStatsSurface,
} from "@/utils/performanceMetrics.js";
import { cloneEditorState } from "@/core/cloneState.js";
import { Toolbar } from "./components/Toolbar/Toolbar.js";
import "./components/FindReplace/findReplace.css";
import "./components/CommandSearch/commandSearch.css";
import { CommandSearchDialog } from "./components/CommandSearch/CommandSearchDialog.js";
import { buildCommandSearchEntries } from "./app/commandSearchEntries.js";
import type { CommandSearchEntry } from "@/core/commands/commandSearch.js";
import { createTranslator, type Locale } from "@/i18n/index.js";
import { I18nProvider } from "@/i18n/I18nContext.js";
import { startIconObserver, stopIconObserver } from "./utils/IconManager.js";
import {
  registerCanvasDebugInteractionProvider,
  syncCanvasDebugApiVisibility,
} from "./canvas/CanvasDebug.js";
import { activeInteractionCursor } from "@/app/controllers/interactionCursor.js";
import { createDragPreviewStore } from "./canvas/dragPreview.js";
import { createInteractionCoordinator } from "@/app/controllers/interactionCoordinator.js";
import {
  applyStoredPreciseFontPreference,
  isLocalFontAccessSupported,
} from "./app/localFontAccess.js";
import { getWelcomeSeen } from "@/app/services/userPreferences.js";
import { createEditorFocusController } from "./app/useEditorFocus.js";
import { createEditorDialogs } from "./app/useEditorDialogs.js";
import { createEditorAppState } from "./app/useEditorAppState.js";
import { clampZoom, createEditorZoom } from "./app/editorZoom.js";
import { createEditorChrome } from "./app/createEditorChrome.js";
import { createEditorUiOptions } from "./app/useEditorUiOptions.js";
import { computeShouldShowCaret } from "./app/shouldShowCaret.js";
import { EditorDragLayers } from "./app/EditorDragLayers.js";
import { EditorDialogsLayer } from "./app/EditorDialogsLayer.js";
import { buildEditorViewProps } from "./app/buildEditorViewProps.js";
import { EditorWorkspace } from "./app/EditorWorkspace.js";
import { resolvePageGutter } from "./editorLayoutConstants.js";
import { OasisEditorLoading } from "./OasisEditorLoading.js";
import { WelcomeOverlay } from "./components/WelcomeOverlay.js";
import { createOasisEditorClient } from "@/app/client/OasisEditorClient.js";
import { createEditorDocumentRuntime } from "./app/createEditorDocumentRuntime.js";
import { createEditorInteractionRuntime } from "./app/createEditorInteractionRuntime.js";
import { createEditorCommandRuntime } from "./app/createEditorCommandRuntime.js";
import { createEditorCommentComposer } from "./app/createEditorCommentComposer.js";
import { ReviewCommentsPanel } from "./components/ReviewCommentsPanel.js";
import { focusReviewCommentById } from "@/core/commands/reviewNavigation.js";
import { createRevisionsPanel } from "./app/createRevisionsPanel.js";
import { ReviewingPane } from "./components/ReviewingPane.js";
import { focusRevisionById } from "@/core/commands/reviewNavigation.js";
import { createEditorProofingReview } from "@/app/controllers/useEditorProofingReview.js";
import { ProofingPane } from "./components/ProofingPane.js";
import { createOutlineNavigator } from "./shells/outlineNavigator.js";

import type { OasisEditorAppProps } from "./OasisEditorAppProps.js";
import type { OasisEditorUiState } from "@/app/client/OasisEditorClient.js";
import type {
  OasisEditorAppUiProps,
  OasisEditorAppDocumentProps,
  OasisEditorAppRuntimeProps,
} from "@/ui/OasisEditorAppProps.js";
import { JSX } from "solid-js";

export type {
  OasisEditorLoadingOptions,
  OasisEditorAppUiProps,
  OasisEditorAppDocumentProps,
  OasisEditorAppRuntimeProps,
  OasisEditorAppProps,
  OasisReviewAccess,
  ToolbarLayoutMode,
  ToolbarViewMode,
} from "./OasisEditorAppProps.js";

export function OasisEditorApp(props: OasisEditorAppProps = {}): JSX.Element {
  const runtimeClient = props.runtime?.client ?? createOasisEditorClient();
  const [uiOverrides, setUiOverrides] = createSignal<OasisEditorUiState>({});
  const ui = (): OasisEditorAppUiProps => ({
    ...(props.ui ?? {}),
    ...uiOverrides(),
    toolbar: { ...(props.ui?.toolbar ?? {}), ...(uiOverrides().toolbar ?? {}) },
  });
  const documentOptions = (): OasisEditorAppDocumentProps => ({
    ...(props.document ?? {}),
    ...(uiOverrides().readOnly === undefined
      ? {}
      : { readOnly: uiOverrides().readOnly }),
  });
  const getUiState = (): OasisEditorUiState => ({
    ...ui(),
    readOnly: documentOptions().readOnly,
  });
  const updateUiState = (patch: OasisEditorUiState): OasisEditorUiState => {
    setUiOverrides((current) => ({
      ...current,
      ...patch,
      toolbar: { ...(current.toolbar ?? {}), ...(patch.toolbar ?? {}) },
    }));
    return { ...getUiState(), ...patch };
  };
  const runtimeOptions = (): OasisEditorAppRuntimeProps => props.runtime ?? {};
  syncCanvasDebugApiVisibility();
  // Per-instance translator: reads this editor's locale signal, so two editors
  // on the same page translate independently. Provided via I18nProvider below.
  const translator = createTranslator(
    (): Locale => (ui().locale ?? "pt-BR") as Locale,
  );
  const logger = createEditorLogger("app");
  const { state, commitState, getStateSnapshot } = createEditorAppState({
    initialDocument: documentOptions().initialDocument,
    initialState: documentOptions().initialState,
  });
  const applyState = (nextState: EditorState): void => {
    commitState(nextState);
  };
  const cloneState = cloneEditorState;
  let forcePlainTextPaste = false;

  const {
    showChrome,
    showTitleBar,
    showMenubar,
    showToolbar,
    showOutline,
    showRuler,
    toggleOutline,
    toolbarView,
    toolbarLayout,
    isReadOnly,
    useComposedShell,
    loadingOptions,
    loadingLabel,
    shellComponent,
  } = createEditorUiOptions({
    ui,
    documentOptions,
    updateUiState,
    state: (): EditorState => state as EditorState,
  });

  const focusController = createEditorFocusController();
  const focused = focusController.focused;
  const setFocused = focusController.setFocused;
  const focusInput = focusController.focusInput;
  const focusInputAfterPointerSelection =
    focusController.focusInputAfterPointerSelection;
  const focusInputSync = focusController.focusInputSync;
  const [initialLoading, setInitialLoading] = createSignal(
    ui().loading !== false,
  );

  // Single source of truth for document zoom. The factor scales the shared
  // document layer (canvas + overlays) via CSS transform and feeds the geometry
  // controllers so hit-testing/navigation stay correct off 100%. The saved
  // DOCX zoom preference seeds the initial value when it is compatible.
  const zoom = createEditorZoom(
    resolveDocumentZoomPercent(
      getStateSnapshot().document.settings?.zoomPercent,
    ),
  );

  // Engine 3.0: one transient-preview store per editor instance, shared by
  // this editor's layout sync, object sessions and canvas painters so
  // multiple editors on one page never preview into each other.
  const dragPreviewStore = createDragPreviewStore();

  // Engine 3.1: one interaction coordinator per editor instance. Every
  // gesture controller of this editor acquires the single slot, so
  // incompatible operations (resize vs. anchor drag vs. table resize, a
  // second touch) cannot run simultaneously or corrupt each other's
  // preview/capture/cursor/history. Other editors get their own.
  const interactionCoordinator = createInteractionCoordinator();

  // Engine 3.1 (§23): opt-in interaction diagnostics for the canvas debug
  // API (exists only in VITE_OASIS_CANVAS_DEBUG builds; no document data).
  registerCanvasDebugInteractionProvider(
    (): {
      activeMode: string | null;
      hasPreview: boolean;
      cursor: string | null;
    } => ({
      activeMode: interactionCoordinator.activeMode(),
      hasPreview: dragPreviewStore.get() !== null,
      cursor: activeInteractionCursor(),
    }),
  );
  onCleanup((): void => {
    registerCanvasDebugInteractionProvider(null);
  });

  const {
    linkDialog,
    setLinkDialog,
    imageAltDialog,
    setImageAltDialog,
    imageCaptionDialog,
    setImageCaptionDialog,
    contextMenu,
    setContextMenu,
    fontDialog,
    setFontDialog,
    paragraphDialog,
    setParagraphDialog,
    tablePropertiesDialog,
    setTablePropertiesDialog,
    revisionBulkDialog,
    setRevisionBulkDialog,
    newDocumentDialog,
    setNewDocumentDialog,
    symbolDialog,
    setSymbolDialog,
    equationDialog,
    setEquationDialog,
    nativeChartDataDialog,
    setNativeChartDataDialog,
    passwordDialog,
    setPasswordDialog,
  } = createEditorDialogs();

  const openNativeChartData = (): void => {
    if (isReadOnly()) return;
    const current = getStateSnapshot();
    if (!canEditSelectedNativeChartData(current)) return;
    const selected = getSelectedNativeChartData(current);
    if (!selected) return;
    setNativeChartDataDialog({
      isOpen: true,
      model: selected.model,
      initialDraft:
        current.document.nativeChartDataIntent?.draft ??
        createNativeChartDataDraft(selected.model),
      sourceBacked: selected.sourceBacked,
    });
  };

  let passwordResolver: ((password: string | null) => void) | null = null;

  const requestPassword = (
    purpose: "import" | "export",
  ): Promise<string | null> =>
    new Promise((resolve): void => {
      passwordResolver = resolve;
      setPasswordDialog({ isOpen: true, purpose, error: undefined });
    });

  const confirmPassword = (password: string): void => {
    const resolve = passwordResolver;
    passwordResolver = null;
    setPasswordDialog({ isOpen: false, purpose: "import", error: undefined });
    resolve?.(password);
  };

  const cancelPassword = (): void => {
    const resolve = passwordResolver;
    passwordResolver = null;
    setPasswordDialog({ isOpen: false, purpose: "import", error: undefined });
    resolve?.(null);
  };

  // First-use precise-fonts welcome overlay (rendered inside the editor shell).
  const [welcomeOpen, setWelcomeOpen] = createSignal(false);

  const viewportRef = (): HTMLDivElement | undefined =>
    focusController.viewportRef;
  const surfaceRef = (): HTMLDivElement | undefined =>
    focusController.surfaceRef;
  const importInputRef = (): HTMLInputElement | undefined =>
    focusController.importInputRef;
  const imageInputRef = (): HTMLInputElement | undefined =>
    focusController.imageInputRef;
  const documentRuntime = createEditorDocumentRuntime({
    documentOptions,
    logger,
    runtimeClient,
    state,
    commitState,
    getStateSnapshot,
    applyState,
    cloneState,
    isReadOnly,
    focusInput,
    surfaceRef,
    viewportRef,
    zoomFactor: zoom.zoomFactor,
    caretPreferences: () => ui().caret,
    getImageOps: () => interaction.imageOps,
    dragPreviewStore,
    interactionCoordinator,
    requestPassword,
  });
  const {
    docIO,
    measuredBlockHeights,
    measuredParagraphLayouts,
    documentLayout,
    canvasSnapshotProvider,
    inputBox,
    selectionBoxes,
    proofingAnnotations,
    commentHighlights,
    revisionMarkupBoxes,
    changeBarBoxes,
    selectedImageBox,
    selectedFloatingAnchor,
    selectedTextBoxBox,
    selectedTableBox,
    caretBox,
    caretOpacity,
    paintedCaretBox,
    caretHint,
    reportCaretCause,
    reportCaretVisualHint,
    preferredColumnX,
    setPreferredColumnX,
    clearPreferredColumn,
    onCleanupHook,
    persistenceStatus,
    applyTransactionalState,
    resetTransactionGrouping,
    updateHistoryState,
  } = documentRuntime;

  // Restore the saved zoom preference whenever another document opens (import,
  // load, reset or persistence restore). User-driven zoom changes write the
  // compatible percentage back into document settings for DOCX export.
  createEffect((): void => {
    const next = resolveDocumentZoomPercent(
      state.document.settings?.zoomPercent,
    );
    if (zoom.zoomPercent() !== next) zoom.setZoomPercent(next);
  });
  const setZoomPercent = (
    value: number,
    options: { preserveFitMode?: boolean } = {},
  ): void => {
    const next = clampZoom(value);
    zoom.setZoomPercent(next);
    const snapshot = getStateSnapshot();
    const samePercent = snapshot.document.settings?.zoomPercent === next;
    const sameFit =
      options.preserveFitMode || !snapshot.document.settings?.zoomFitMode;
    if (samePercent && sameFit) return;
    applyTransactionalState(
      (current): EditorState => {
        let updated = setDocumentZoomPercent(current, next);
        if (!options.preserveFitMode) {
          updated = setDocumentZoomFitMode(updated, null);
        }
        return updated;
      },
      { mergeKey: MERGE_KEYS.zoom },
    );
  };
  const adjustZoom = (delta: number): void => {
    setZoomPercent(zoom.zoomPercent() + delta);
  };
  const documentZoom = {
    zoomPercent: zoom.zoomPercent,
    zoomFactor: zoom.zoomFactor,
    setZoomPercent,
    adjustZoom,
  };

  const clipboardActions = createEditorClipboardActions({
    state: (): EditorState => state,
    stateSnapshot: getStateSnapshot,
    isReadOnly,
    applyTransactionalState,
    applyTableAwareParagraphEdit: (current, edit): EditorState =>
      interaction.tableOps.applyTableAwareParagraphEdit(current, edit),
    clearPreferredColumn,
    resetTransactionGrouping,
    focusInput,
  });

  let openContextMenuAtPoint: (clientX: number, clientY: number) => void = () =>
    undefined;

  const interaction = createEditorInteractionRuntime({
    onEditorContextMenuAtPoint: (clientX, clientY): void =>
      openContextMenuAtPoint(clientX, clientY),
    proofing: documentRuntime.proofing,
    clipboardActions,
    state: state as EditorState,
    getStateSnapshot,
    logger,
    isReadOnly,
    applyState,
    cloneState,
    focusInput,
    focusInputAfterPointerSelection,
    focusInputSync,
    surfaceRef,
    viewportRef,
    zoomFactor: zoom.zoomFactor,
    insertImageFromFile: docIO.insertImageFromFile,
    getForcePlainTextPaste: (): boolean => forcePlainTextPaste,
    setForcePlainTextPaste: (value): void => {
      forcePlainTextPaste = value;
    },
    getCommandsController: () => commandRuntime.commandsController,
    applyTransactionalState,
    clearPreferredColumn,
    resetTransactionGrouping,
    updateHistoryState,
    caretBox,
    caretHint,
    reportCaretCause,
    reportCaretVisualHint,
    preferredColumnX,
    setPreferredColumnX,
    measuredBlockHeights,
    measuredParagraphLayouts,
    documentLayout,
    canvasSnapshotProvider,
    openEquationDialog: (initial, targetRunId): void => {
      setEquationDialog({ isOpen: true, initial, targetRunId });
    },
    openNativeChartData,
    openHyperlink: runtimeOptions().openHyperlink,
    dragPreviewStore,
    interactionCoordinator,
  });
  const {
    anchorMarkerDrag,
    anchorDragTarget,
    anchorDragActive,
    layoutOptionsOverlay,
    fr,
    tableOps,
    imageOps,
    textBoxOps,
    styleController,
    onEditorPointerDown,
    tableResize,
    tableCornerResize,
    tableDrag,
    revisionController,
    textDrag,
    surfaceEventsWithTextDrag,
    textInput,
    handleCopy,
    handleCut,
    handlePaste,
    handleDrop,
  } = interaction;

  const [commandSearchOpen, setCommandSearchOpen] = createSignal(false);
  const revisionsPanel = createRevisionsPanel();
  const proofingReview = createEditorProofingReview({
    state: (): EditorState => state,
    proofing: documentRuntime.proofing,
    isReadOnly,
    logger,
    applyState,
    applyTransactionalState,
    focusInput,
    scrollToParagraph: createOutlineNavigator({
      state: (): EditorState => state,
      documentLayout,
      surfaceRef,
      viewportRef,
      zoomFactor: zoom.zoomFactor,
      snapshotProvider: canvasSnapshotProvider,
    }),
  });
  const commentComposer = createEditorCommentComposer({
    state: (): EditorState => state,
    isReadOnly,
    applyTransactionalState,
    focusInput,
    access: () => runtimeOptions().review,
  });

  const commandRuntime = createEditorCommandRuntime({
    commandSearch: {
      isOpen: commandSearchOpen,
      setIsOpen: (open: boolean): void => {
        setCommandSearchOpen(open);
      },
    },
    setCommandSearchOpen,
    clipboardActions,
    document: documentRuntime,
    interaction,
    commentComposer,
    state: state as EditorState,
    logger,
    isReadOnly,
    focusInput,
    applyState,
    getStateSnapshot,
    cloneState,
    setFocused,
    setInitialLoading,
    getForcePlainTextPaste: (): boolean => forcePlainTextPaste,
    setForcePlainTextPaste: (value): void => {
      forcePlainTextPaste = value;
    },
    locale: (): Locale => (ui().locale ?? "pt-BR") as Locale,
    translator,
    runtimeClient,
    runtimeOptions,
    documentOptions,
    getUiState,
    updateUiState,
    zoom: documentZoom,
    importInputRef,
    imageInputRef,
    setLinkDialog,
    setImageAltDialog,
    setImageCaptionDialog,
    setNewDocumentDialog,
    setSymbolDialog,
    setEquationDialog,
    openNativeChartData,
    setTablePropertiesDialog,
    setFontDialog,
    setParagraphDialog,
    setRevisionBulkDialog,
    toggleOutline,
    isOutlineVisible: showOutline,
    toggleRevisionsPanel: () => {
      revisionsPanel.toggle();
    },
    revisionsPanelVisible: revisionsPanel.open,
    proofingReview,
  });
  const {
    commandsController,
    runtimeReady,
    runtimeEditor,
    toolbarHost,
    toolbarRegistry,
    menuRegistry,
    handleKeyDown,
  } = commandRuntime;

  const commandSearchEntries = (): CommandSearchEntry[] =>
    buildCommandSearchEntries(
      toolbarRegistry.getOrdered(),
      menuRegistry.getItems(),
      translator,
    );
  const commandSearchEnabled = (command: string): boolean => {
    try {
      return runtimeEditor().commands.canExecute(command) !== false;
    } catch {
      return false;
    }
  };

  const shouldShowCaret = (): boolean =>
    computeShouldShowCaret(state as EditorState, caretBox());

  const {
    computeFontFamilyOptions,
    computeFontSizeOptions,
    applyFontDialogValues,
    applyParagraphDialogValues,
    setParagraphDialogDefault,
    applyTablePropertiesDialogValues,
    buildContextMenuItems,
    openEditorContextMenuAtPoint,
    handleEditorContextMenu,
    handleEditorContextMenuKeyboard,
    closeContextMenu,
  } = createEditorChrome({
    clipboardActions,
    state: (): EditorState => state,
    selection: (): EditorSelection => state.selection,
    toolbarStyleState: styleController.toolbarStyleState,
    isReadOnly,
    t: translator,
    logger,
    setFontDialog,
    setParagraphDialog,
    setTablePropertiesDialog,
    setContextMenu,
    clearPreferredColumn,
    resetTransactionGrouping,
    applyTransactionalState,
    applyTableAwareParagraphEdit: tableOps.applyTableAwareParagraphEdit,
    focusInput,
    promptForLink: commandsController.promptForLink,
    tableOps,
    proofing: documentRuntime.proofing,
    resolveSurfaceHitAtPoint: interaction.resolveSurfaceHitAtPoint,
  });
  openContextMenuAtPoint = (clientX, clientY): void => {
    openEditorContextMenuAtPoint(clientX, clientY, { requireProofing: true });
  };

  const {
    layout: editorLayoutProps,
    overlays: editorOverlayProps,
    refs: editorRefs,
    surfaceHandlers: editorSurfaceHandlers,
    inputHandlers: editorInputHandlers,
    fileHandlers: editorFileHandlers,
  } = buildEditorViewProps({
    layout: {
      documentLayout,
      remoteWebFonts: documentOptions().remoteWebFonts,
      get pageGutter() {
        return ui().pageGutter;
      },
      get initialZoomMode() {
        return ui().zoom?.initialMode;
      },
      zoomFitMode: () => state.document.settings?.zoomFitMode,
      viewportHeight: ui().viewportHeight,
      className: ui().class,
      style: ui().style,
      zoomPercent: documentZoom.zoomPercent,
      setZoomPercent: documentZoom.setZoomPercent,
      zoomFactor: documentZoom.zoomFactor,
    },
    overlays: {
      selectionBoxes,
      proofingAnnotations,
      commentHighlights,
      revisionMarkupBoxes,
      changeBarBoxes,
      onReplyToComment: (id): void => {
        commentComposer.openReplyToId(id);
      },
      onEditComment: (id): void => {
        commentComposer.openEditToId(id);
      },
      canEditComment: commentComposer.canEditId,
      canReplyComment: commentComposer.canReplyId,
      selectedImageBox,
      selectedChartBox: interaction.selectedChartBox,
      selectedFloatingChartBox: interaction.selectedFloatingChartBox,
      selectedAuthoredChartBox: interaction.selectedAuthoredChartBox,
      selectedChartElementBox: interaction.selectedChartElementBox,
      chartInspector: interaction.chartInspector,
      onChartPropertiesChange: interaction.updateChartProperties,
      onChartResizeStart: interaction.startChartResize,
      selectedSmartArtBox: interaction.selectedSmartArtBox,
      onSmartArtResizeStart: interaction.startSmartArtResize,
      onSmartArtNodePointerDown: interaction.selectSmartArtNodeAtOverlay,
      selectedFloatingAnchor,
      selectedTextBoxBox,
      selectedTableBox,
      layoutOptions: layoutOptionsOverlay,
      caretBox,
      caretOpacity,
      paintedCaretBox,
      inputBox,
      hoveredRevision: revisionController.hoveredRevision,
      focused,
      showCaret: shouldShowCaret,
      importProgress: docIO.importProgress,
      imageCropMode: imageOps.cropMode,
      dragPreviewStore,
      anchorDragTarget,
      anchorDragActive,
    },
    refs: { focusController },
    files: {
      handleImportFile: docIO.handleImportFile,
      handleInsertImage: docIO.handleInsertImage,
    },
    surface: {
      surfaceEvents: surfaceEventsWithTextDrag,
      tableResize,
      tableCornerResize,
      tableDrag,
      revisionController,
      handleDrop,
      onEditorPointerDown,
      handleImagePointerDown: imageOps.handleImagePointerDown,
      handleImageResizeHandlePointerDown:
        imageOps.handleImageResizeHandlePointerDown,
      handleTextBoxResizeHandlePointerDown:
        textBoxOps.handleTextBoxResizeHandlePointerDown,
      handleImageRotateHandlePointerDown:
        imageOps.handleImageRotateHandlePointerDown,
      handleAnchorMarkerPointerDown: anchorMarkerDrag.startAnchorMarkerDrag,
      handleAnchorMarkerPointerMove:
        anchorMarkerDrag.handleAnchorMarkerPointerMove,
      handleAnchorMarkerPointerUp: anchorMarkerDrag.handleAnchorMarkerPointerUp,
      handleImageCropHandlePointerDown:
        imageOps.handleImageCropHandlePointerDown,
      handleImageCropBodyPointerDown: imageOps.handleImageCropBodyPointerDown,
      handleTextBoxRotateHandlePointerDown:
        textBoxOps.handleTextBoxRotateHandlePointerDown,
      handleEditorContextMenu,
      handleEditorContextMenuKeyboard,
    },
    input: {
      textInput,
      setFocused,
      handleCopy,
      handleCut,
      handlePaste,
      handleKeyDown: (event): void => {
        if (event.key === "Escape" && interaction.formatPainter.mode()) {
          interaction.formatPainter.cancel();
          event.preventDefault();
          return;
        }
        if (event.key === "Escape" && tableOps.eraserActive()) {
          tableOps.setEraserActive(false);
          event.preventDefault();
          return;
        }
        handleKeyDown(event);
      },
      handleKeyUp: (event): void => {
        if (!interaction.formatPainter.mode()) return;
        const selectionKeys = [
          "ArrowLeft",
          "ArrowRight",
          "ArrowUp",
          "ArrowDown",
          "Home",
          "End",
          "PageUp",
          "PageDown",
          "Shift",
        ];
        if (
          selectionKeys.includes(event.key) ||
          ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a")
        ) {
          interaction.formatPainter.applyToSelection("keyboard");
        }
      },
    },
  });

  onMount((): void => {
    startIconObserver();
    startLongTaskObserver();
    installGlobalReport();
    registerDomStatsSurface((): HTMLDivElement | null => surfaceRef() ?? null);

    // Re-apply a previously granted precise-font preference silently (no prompt),
    // otherwise offer it once via the welcome dialog when the browser supports
    // the Local Font Access API.
    void applyStoredPreciseFontPreference();
    if (
      (ui().showWelcome ?? true) &&
      !getWelcomeSeen() &&
      isLocalFontAccessSupported()
    ) {
      setWelcomeOpen(true);
    }
  });

  onCleanup((): void => {
    onCleanupHook();
    surfaceEventsWithTextDrag.stopDragging();
    textDrag.stopDrag();
    tableResize.stop();
    tableCornerResize.stop();
    tableDrag.stop();
    imageOps.stopImageDrag();
    imageOps.stopImageResize();
    imageOps.stopImageCrop();
    textBoxOps.stopTextBoxResize();
    textBoxOps.stopTextBoxBodyDrag();
    stopIconObserver();
  });

  return (
    <I18nProvider translator={translator}>
      <div
        data-theme={ui().theme ?? "light"}
        classList={{
          "oasis-editor-shell": true,
          "oasis-editor-app": true,
          "oasis-editor-docs": useComposedShell(),
          "oasis-editor-read-only": isReadOnly(),
          "oasis-editor-ribbon-two-line":
            ui().toolbar?.ribbonStyle === "two-line",
          "oasis-editor-ribbon-simplified":
            ui().toolbar?.ribbonStyle === "simplified",
          "oasis-editor-format-painter-active":
            interaction.formatPainter.mode() !== null,
        }}
        style={{
          // Keep CSS padding and the scroll-content width in sync, including
          // when the host configures a smaller page gutter.
          "--oasis-editor-gutter-x": `${resolvePageGutter(ui().pageGutter)}px`,
          ...(ui().pageGutter !== undefined
            ? {
                "--oasis-editor-gutter-top": `${resolvePageGutter(ui().pageGutter)}px`,
                "--oasis-editor-gutter-bottom": `${resolvePageGutter(ui().pageGutter)}px`,
              }
            : {}),
        }}
      >
        <Show when={!useComposedShell() && showChrome() && showToolbar()}>
          <Toolbar
            host={toolbarHost}
            registry={toolbarRegistry}
            showFileGroup={toolbarView() === "ribbon" ? true : !showMenubar()}
            view={toolbarView()}
            layout={toolbarLayout()}
          />
        </Show>

        <ClipboardFeedback
          notice={clipboardActions.notice}
          onDismiss={(): void => {
            clipboardActions.dismiss();
            focusInput();
          }}
        />
        <Show when={commentComposer.panelOpen()}>
          <ReviewCommentsPanel
            state={(): EditorState => state}
            composer={commentComposer}
            locale={(): Locale => ui().locale ?? "pt-BR"}
            onClose={commentComposer.closePanel}
            onNavigate={(id): void => {
              const next = focusReviewCommentById(state, id);
              if (next === state) return;
              applyState(next);
              focusInput();
            }}
          />
        </Show>
        <Show when={revisionsPanel.open()}>
          <ReviewingPane
            state={(): EditorState => state}
            onClose={revisionsPanel.close}
            scrollTop={revisionsPanel.scrollTop()}
            onScroll={revisionsPanel.setScrollTop}
            onNavigate={(id): void => {
              const next = focusRevisionById(state, id);
              if (next === state) return;
              applyState(next);
              focusInput();
            }}
            onAccept={(id): void => {
              const next = focusRevisionById(state, id);
              if (next === state) return;
              applyState(next);
              commandsController.applyAcceptRevisionsCommand();
              focusInput();
            }}
            onReject={(id): void => {
              const next = focusRevisionById(state, id);
              if (next === state) return;
              applyState(next);
              commandsController.applyRejectRevisionsCommand();
              focusInput();
            }}
            onAcceptAll={(): void =>
              runtimeEditor().commands.execute("requestAcceptAllRevisions")
            }
            onRejectAll={(): void =>
              runtimeEditor().commands.execute("requestRejectAllRevisions")
            }
          />
        </Show>
        <Show when={proofingReview.panelOpen()}>
          <ProofingPane
            review={proofingReview}
            isReadOnly={isReadOnly}
            onClose={(): void => {
              proofingReview.close();
              focusInput();
            }}
          />
        </Show>
        <CommandSearchDialog
          isOpen={commandSearchOpen()}
          entries={commandSearchEntries()}
          isEnabled={commandSearchEnabled}
          onExecute={(entry): void => {
            runtimeEditor().commands.execute(entry.command, entry.payload);
            setCommandSearchOpen(false);
            focusInput();
          }}
          onClose={(): void => {
            setCommandSearchOpen(false);
            focusInput();
          }}
        />
        <EditorDialogsLayer
          commentComposer={commentComposer}
          dialogs={{
            linkDialog,
            setLinkDialog,
            imageAltDialog,
            setImageAltDialog,
            imageCaptionDialog,
            setImageCaptionDialog,
            contextMenu,
            setContextMenu,
            fontDialog,
            setFontDialog,
            paragraphDialog,
            setParagraphDialog,
            tablePropertiesDialog,
            setTablePropertiesDialog,
            revisionBulkDialog,
            setRevisionBulkDialog,
            newDocumentDialog,
            setNewDocumentDialog,
            symbolDialog,
            setSymbolDialog,
            equationDialog,
            setEquationDialog,
            nativeChartDataDialog,
            setNativeChartDataDialog,
            passwordDialog,
            setPasswordDialog,
          }}
          findReplace={fr}
          fontFamilyOptions={computeFontFamilyOptions}
          fontSizeOptions={computeFontSizeOptions}
          contextMenuItems={buildContextMenuItems}
          focusInput={focusInput}
          applyLinkCommand={commandsController.applyLinkCommand}
          applyImageAltCommand={commandsController.applyImageAltCommand}
          applyImageCaptionCommand={commandsController.applyImageCaptionCommand}
          applyFontDialogValues={applyFontDialogValues}
          applyParagraphDialogValues={applyParagraphDialogValues}
          setParagraphDialogDefault={setParagraphDialogDefault}
          applyTablePropertiesDialogValues={applyTablePropertiesDialogValues}
          confirmPassword={confirmPassword}
          cancelPassword={cancelPassword}
          confirmNewDocument={(): void => runtimeClient.resetDocument()}
          applyBulkRevisions={(action): void => {
            runtimeEditor().commands.execute(
              action === "accept" ? "acceptAllRevisions" : "rejectAllRevisions",
            );
            focusInput();
          }}
          insertSymbol={(symbol, fontFamily): void => {
            runtimeEditor().commands.execute("insertText", {
              text: symbol,
              fontFamily,
            });
            focusInput();
          }}
          applyEquation={(expression, targetRunId): void => {
            if (targetRunId) {
              runtimeEditor().commands.execute("updateEquation", {
                runId: targetRunId,
                expression,
              });
            } else {
              runtimeEditor().commands.execute("insertEquation", expression);
            }
            focusInput();
          }}
          applyNativeChartData={(draft): void => {
            const editor = runtimeEditor();
            if (editor.commands.canExecute("updateNativeChartData", draft)) {
              editor.commands.execute("updateNativeChartData", draft);
            }
            focusInput();
          }}
          closeContextMenu={closeContextMenu}
        />

        <EditorWorkspace
          useComposedShell={useComposedShell}
          shellComponent={shellComponent}
          runtime={{
            state: (): EditorState => state,
            toolbarHost,
            runtimeEditor,
            persistenceStatus,
            toolbarRegistry,
            menuRegistry,
          }}
          chrome={{
            showChrome,
            showTitleBar,
            showMenubar,
            showToolbar,
            showOutline,
            showRuler,
            toolbarView,
            toolbarLayout,
          }}
          view={{
            isReadOnly,
            viewportHeight: (): number | string | undefined =>
              ui().viewportHeight,
            measuredBlockHeights,
            measuredParagraphLayouts,
            documentLayout,
            layout: editorLayoutProps,
            overlays: editorOverlayProps,
            refs: editorRefs,
            surfaceHandlers: editorSurfaceHandlers,
            inputHandlers: editorInputHandlers,
            fileHandlers: editorFileHandlers,
          }}
        />

        <EditorDragLayers
          state={state as EditorState}
          surfaceRef={surfaceRef()}
          documentLayout={documentLayout}
          snapshotProvider={canvasSnapshotProvider}
          zoomFactor={zoom.zoomFactor}
          tableResize={tableResize}
          tableCornerResize={tableCornerResize}
          imageOps={imageOps}
          tableDrag={tableDrag}
          textDrag={textDrag}
        />

        <Show when={initialLoading() || !runtimeReady()}>
          <OasisEditorLoading
            label={loadingLabel()}
            class={loadingOptions()?.class}
            style={loadingOptions()?.style}
          />
        </Show>

        <WelcomeOverlay
          isOpen={welcomeOpen() && !initialLoading() && runtimeReady()}
          onClose={(): false => setWelcomeOpen(false)}
        />
      </div>
    </I18nProvider>
  );
}
