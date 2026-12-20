import type { EditorClipboardActions } from "../createEditorClipboardActions.js";
import type { MergeKey } from "@/core/transactionMergeKeys.js";
import type { EditorState } from "@/core/model.js";
import type { SelectedImageRun } from "@/core/commands/image.js";
import type { createEditorCommandsController } from "@/app/controllers/EditorCommandsController.js";
import type { createEditorHistoryActions } from "@/app/controllers/useEditorHistoryActions.js";
import type { createEditorStyleController } from "@/app/controllers/useEditorStyle.js";
import type { EditorFormatPainter } from "../createEditorFormatPainter.js";
import type { EditorCommentComposer } from "../createEditorCommentComposer.js";
import type { createEditorTableOperations } from "@/app/controllers/useEditorTableOperations.js";
import type { EssentialsDesignCapability } from "@/plugins/internal/essentialsCapabilities.js";
import type { EditorProofingReview } from "@/app/controllers/useEditorProofingReview.js";

export interface CreateEditorEssentialsPluginOptions {
  clipboardActions?: EditorClipboardActions;
  design?: EssentialsDesignCapability;
  state: () => EditorState;
  isReadOnly: () => boolean;
  forcePlainTextPaste: {
    get: () => boolean;
    set: (value: boolean) => void;
  };
  undoStack: () => EditorState[];
  redoStack: () => EditorState[];
  commandsController: ReturnType<typeof createEditorCommandsController>;
  keyboardCommandsController: ReturnType<
    typeof createEditorCommandsController
  > & {
    applyBooleanStyleCommand: ReturnType<
      typeof createEditorStyleController
    >["applyToolbarBooleanStyleCommand"];
  };
  historyActions: ReturnType<typeof createEditorHistoryActions>;
  styleController: ReturnType<typeof createEditorStyleController>;
  formatPainter: EditorFormatPainter;
  commentComposer: EditorCommentComposer;
  tableOps: ReturnType<typeof createEditorTableOperations>;
  docIO: {
    handleExportDocx: () => Promise<Blob>;
    handleExportPdf: () => Promise<Blob>;
    handlePrint: () => Promise<Blob>;
  };
  newDocument: () => void;
  saveDocument: () => void;
  openSymbolDialog: () => void;
  openEquationDialog: () => void;
  /** Opens the chart data editor for the selected authored chart. */
  openNativeChartData: () => void;
  openCommandSearch: () => void;
  repeatLastAction: () => void;
  canRepeatLastAction: () => boolean;
  /** Opens the Table Properties dialog for the active table/cell. */
  openTablePropertiesDialog: (activeTab?: "table" | "cell") => void;
  /** Opens the Font dialog. */
  openFontDialog: () => void;
  /** Opens the Paragraph dialog. */
  openParagraphDialog: (tabPosition?: number) => void;
  /** Opens the Accept All confirmation dialog. */
  requestAcceptAllRevisions: () => void;
  /** Opens the Reject All confirmation dialog. */
  requestRejectAllRevisions: () => void;
  /** Toggles the outline panel without touching document state. */
  toggleOutlinePanel: () => void;
  /** Reactive read of the outline panel's current visibility. */
  isOutlineVisible: () => boolean;
  /** Toggles the Reviewing Pane without touching document state. */
  toggleRevisionsPanel: () => void;
  /** Reactive read of the Reviewing Pane's current visibility. */
  revisionsPanelVisible: () => boolean;
  /** Shared PF-08 review/F7 session for this editor instance. */
  proofingReview: EditorProofingReview;
  importInputRef: () => HTMLInputElement | undefined;
  imageInputRef: () => HTMLInputElement | undefined;
  selectedImageRun: () => SelectedImageRun | null;
  /** Interactive image crop-mode signal (owned by the image operations). */
  imageCropMode: {
    isActive: () => boolean;
    toggle: () => void;
  };
  selectionBoxes: () => Array<unknown>;
  focusInput: () => void;
  clearPreferredColumn: () => void;
  resetTransactionGrouping: () => void;
  applyState: (nextState: EditorState) => void;
  applyTransactionalState: (
    producer: (current: EditorState) => EditorState,
    options?: { mergeKey?: MergeKey },
  ) => void;
  findReplace: {
    setIsOpen: (open: boolean) => void;
  };
}
