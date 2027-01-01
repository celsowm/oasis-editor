import type { NativeChartPresetRef } from "@/core/nativeChartPresets.js";
import type { CommandRef } from "./CommandRef.js";
import type { PhoneticGuidePayload } from "./phoneticGuide.js";
import type { EditorPageMargins, EditorPosition } from "@/core/model.js";
import type { SectionPageNumberFormat } from "./pageNumber.js";
import type { TextCaseMode } from "./text.js";
import type {
  QuickTableKind,
  TableAltTextPayload,
  TableStyleSpec,
  TableBorderPreset,
  TableCellAlignment,
  TableRowHeight,
} from "./table.js";
import type {
  EditorBlockNode,
  EditorMathExpression,
  EditorUnderlineStyle,
  EditorPageBorder,
  EditorSectionTextDirection,
  EditorTabStop,
  EditorWatermark,
} from "@/core/model.js";
import type { DesignThemeId } from "./design.js";
import type { ShowMarkupPayload } from "./reviewMarkup.js";
import type { RepeatingRowOperation } from "@/core/document/repeatingSectionRows.js";
import type { InsertContentControlOptions } from "./contentControlInsertion.js";
import type {
  NativeChartDataDraft,
  UpdateNativeChartPropertiesOptions,
} from "./nativeChartData.js";
import type { ChartDataLabelModel } from "@/ooxml/word/nativeChartModel.js";
import type { NativeChartResizePayload } from "./nativeChartResize.js";

/** Payload for the `replaceCommentBody` command (rich comment body story). */
export interface ReplaceCommentBodyPayload {
  commentId: string;
  blocks: readonly EditorBlockNode[];
}

/** Payload for the `insertTable` command. */
export interface InsertTablePayload {
  rows: number;
  columns: number;
}

/** Payload for the `setFontSize` command. */
export interface SetFontSizePayload {
  size: number | string | null;
}

/** Payload for the `setPageMargins` command. */
export interface SetPageMarginsPayload extends Partial<EditorPageMargins> {}

/** Payload for the `setSpecialIndent` command. */
export interface SetSpecialIndentPayload {
  kind: "none" | "firstLine" | "hanging";
  value?: number | null;
}

/** Payload for the `setParagraphTabStops` command (WordCraft para.tabs). */
export interface ParagraphTabStopsPayload {
  /** Replace the entire direct tab-stop list (`null` clears every direct stop). */
  tabs?: EditorTabStop[] | null;
  /** Add or update these tab stops. */
  set?: EditorTabStop[];
  /** Remove the direct stops at these positions (pt); records a `clear` stop over a style-declared one. */
  clear?: number[];
  /** Remove every direct stop (recording `clear` stops over style-declared ones). */
  clearAll?: boolean;
  /** Set the document default tab interval (pt); `null` restores it. */
  default?: number | null;
}

/** Payload for the `setNoteOptions` command (WordCraft references.noteOptions). */
export interface NoteOptionsPayload {
  kind: "footnote" | "endnote";
  numberFormat?: string | null;
  startAt?: number | null;
  restart?: string | null;
}

/** Payload for the `replaceAll` command (edit.replaceAll). */
export interface ReplaceAllPayload {
  search: string;
  replace: string;
  matchCase?: boolean;
  wholeWord?: boolean;
} /** Payload for inserting text with an optional character font override. */
export interface InsertTextPayload {
  text: string;
  fontFamily?: string | null;
}

/**
 * Maps every built-in command name to its expected payload type.
 * Commands with `undefined` payload accept no arguments.
 */
export interface OasisCommandPayloads {
  selectAll: undefined;
  selectWord: undefined;
  selectSentence: undefined;
  selectParagraph: undefined;
  selectCollapse: { end?: boolean } | undefined;
  selectText: { text: string; occurrence?: number } | undefined;
  selectRange: { anchor: EditorPosition; focus: EditorPosition } | undefined;
  insertFootnote: undefined;
  insertText: string | InsertTextPayload;
  insertEquation: EditorMathExpression;
  updateEquation: { runId: string; expression: EditorMathExpression };
  pastePlainText: undefined;
  paste: undefined;
  pasteAsPlainText: undefined;
  pasteMergeFormatting: undefined;
  formatPainter: undefined;
  formatPainterContinuous: undefined;
  cancelFormatPainter: undefined;
  bold: undefined;
  italic: undefined;
  underline: undefined;
  doubleUnderline: undefined;
  wordUnderline: undefined;
  strike: undefined;
  doubleStrike: undefined;
  smallCaps: undefined;
  allCaps: undefined;
  hidden: undefined;
  noProof: undefined;
  webHidden: undefined;
  specVanish: undefined;
  contextualAlternates: undefined;
  characterBorder: undefined;
  shadow: undefined;
  emboss: undefined;
  engrave: undefined;
  outline: undefined;
  superscript: undefined;
  subscript: undefined;
  link: string | undefined;
  unlink: undefined;
  alignLeft: undefined;
  alignCenter: undefined;
  alignRight: undefined;
  alignJustify: undefined;
  orderedList: undefined;
  bulletList: undefined;
  moveParagraphsUp: undefined;
  moveParagraphsDown: undefined;
  find: undefined;
  replace: undefined;
  replaceAll: ReplaceAllPayload;
  toggleTrackChanges: undefined;
  toggleRevisionMarkup: undefined;
  showMarkupOptions: undefined;
  applyShowMarkup: ShowMarkupPayload;
  toggleOutlinePanel: undefined;
  toggleRevisionsPanel: undefined;
  toggleProofingPanel: undefined;
  toggleSpellingMarks: undefined;
  toggleGrammarMarks: undefined;
  nextProofingIssue: undefined;
  previousProofingIssue: undefined;
  checkProofingAgain: undefined;
  openCommandSearch: undefined;
  repeatLastAction: undefined;
  acceptRevisions: undefined;
  rejectRevisions: undefined;
  setReviewDisplayMode: "all" | "final" | "original" | "simple";
  acceptAllRevisions: undefined;
  rejectAllRevisions: undefined;
  requestAcceptAllRevisions: undefined;
  requestRejectAllRevisions: undefined;
  nextRevision: undefined;
  previousRevision: undefined;
  nextComment: undefined;
  previousComment: undefined;
  newComment: undefined;
  replyComment: undefined;
  editComment: undefined;
  replaceCommentBody: ReplaceCommentBodyPayload;
  toggleCommentsPanel: undefined;
  resolveComment: undefined;
  reopenComment: undefined;
  deleteComment: undefined;
  toggleShowMargins: undefined;
  toggleShowParagraphMarks: undefined;
  togglePreciseFonts: undefined;
  undo: undefined;
  redo: undefined;
  pageBreak: undefined;
  lineBreak: undefined;
  columnBreak: undefined;
  splitBlock: undefined;
  insertNonBreakingSpace: undefined;
  insertNonBreakingHyphen: undefined;
  insertOptionalHyphen: undefined;
  insertEmDash: undefined;
  insertEllipsis: undefined;
  insertCopyright: undefined;
  insertRegistered: undefined;
  insertTrademark: undefined;
  setFontFamily: string | null;
  setProofingLanguage: string | null;
  setFontSize: SetFontSizePayload | number | string | null;
  setPhoneticGuide: PhoneticGuidePayload;
  increaseFontSize: undefined;
  decreaseFontSize: undefined;
  growFont1: undefined;
  shrinkFont1: undefined;
  changeTextCase: TextCaseMode;
  clearFormatting: undefined;
  setColor: string | null;
  setHighlight: string | null;
  setTextShading: string | null;
  setStyleId: string;
  setCharacterStyleId: string;
  setUnderlineStyle: string | null;
  applyUnderlineStyle: EditorUnderlineStyle | null;
  setUnderlineColor: string | null;
  setCharacterScale: number | null;
  setCharacterSpacing: number | null;
  setRunSnapToGrid: boolean | null;
  setFitText: number | null;
  setBaselineShift: number | null;
  setEmphasisMark: string | null;
  setTextEffect: string | null;
  setKerning: number | null;
  setLigatures: string | null;
  setNumberSpacing: string | null;
  setNumberForm: string | null;
  setStylisticSet: number | null;
  documentStyles: undefined;
  print: undefined;
  copy: undefined;
  cut: undefined;
  newDocument: undefined;
  saveDocument: undefined;
  exportDocx: undefined;
  exportPdf: undefined;
  importDocument: undefined;
  insertHtml: { html: string };
  insertImage: undefined;
  editImageAlt: undefined;
  editImageDecorative: boolean;
  insertImageCaption: undefined;
  imageContext: undefined;
  smartArtContext: undefined;
  imageWidthCm: number | string | null;
  imageHeightCm: number | string | null;
  imageCrop: undefined;
  imageCropAspect: string;
  imageCropShape: string;
  imageCropFill: undefined;
  imageCropFit: undefined;
  imageCropReset: undefined;
  imageFlip: "horizontal" | "vertical";
  imageRotate: "left" | "right";
  imageTransparency: number | null;
  resetImage: undefined;
  outdent: undefined;
  indent: undefined;
  togglePageBreakBefore: undefined;
  toggleKeepWithNext: undefined;
  toggleKeepLinesTogether: undefined;
  toggleWidowControl: undefined;
  toggleParagraphBidi: undefined;
  setParagraphBidi: boolean | null;
  setParagraphAlign: "left" | "center" | "right" | "justify" | null;
  sortParagraphs: { descending?: boolean } | boolean | undefined;
  promote: undefined;
  demote: undefined;
  resetParagraphFormatting: undefined;
  setParagraphTabStops: ParagraphTabStopsPayload | undefined;
  setOutlineLevel: number | null | undefined;
  setSpacingAfter: number | null;
  setSpacingBefore: number | null;
  setContextualSpacing: boolean | null;
  setMirrorIndents: boolean | null;
  setLineRule: "auto" | "exact" | "atLeast" | null;
  setTextDirection: string | null;
  setSuppressAutoHyphens: boolean | null;
  setSuppressLineNumbers: boolean | null;
  setKinsoku: boolean | null;
  setOverflowPunct: boolean | null;
  setWordWrap: boolean | null;
  setAutoSpaceDE: boolean | null;
  setAutoSpaceDN: boolean | null;
  setAdjustRightInd: boolean | null;
  setTopLinePunct: boolean | null;
  setPageBreakBefore: boolean | null;
  setKeepWithNext: boolean | null;
  setKeepLinesTogether: boolean | null;
  setWidowControl: boolean | null;
  setIndentLeft: number | null;
  setIndentRight: number | null;
  setIndentFirstLine: number | null;
  setIndentHanging: number | null;
  setSpecialIndent: SetSpecialIndentPayload;
  setParagraphShading: string | null;
  applyParagraphBorders: undefined;
  applyHorizontalLine: undefined;
  setDropCap: {
    text?: string;
    lines?: number;
    type?: "drop" | "margin" | "none";
    font?: string;
  } | null;
  setLineHeight: number | null;
  setListFormat: string;
  setListStartAt: number | null;
  restartList: number | undefined;
  continueList: undefined;
  setListLevel: number;
  toggleOrientation: undefined;
  setOrientation: "portrait" | "landscape";
  sectionBreakNextPage: undefined;
  sectionBreakContinuous: undefined;
  sectionBreakEvenPage: undefined;
  sectionBreakOddPage: undefined;
  sectionBreakNextColumn: undefined;
  setPageMargins: SetPageMarginsPayload;
  setMarginsPreset: string;
  setSectionPageNumbering: {
    start?: number;
    format?: SectionPageNumberFormat;
  };
  setPaperSize: { widthPt: number; heightPt: number };
  setPaperSizePreset: string;
  setColumns: {
    count: number;
    space?: number;
    separator?: boolean;
  };
  setColumnsPreset: string;
  setSectionVerticalAlign: "top" | "center" | "both" | "bottom" | null;
  setSectionLineNumbering:
    "none" | "continuous" | "restartPage" | "restartSection";
  setSectionStart:
    "nextPage" | "continuous" | "evenPage" | "oddPage" | "nextColumn" | null;
  setSectionTextDirection: EditorSectionTextDirection | null;
  setSectionBidi: boolean | null;
  setHyphenation: {
    value?: boolean;
    zone?: number;
    caps?: boolean;
    limit?: number;
  } | null;
  editHeader: undefined;
  editFooter: undefined;
  editFirstPageHeader: undefined;
  editEvenPageHeader: undefined;
  editFirstPageFooter: undefined;
  editEvenPageFooter: undefined;
  insertPageNumber: undefined;
  insertPageNumberXOfY: undefined;
  placePageNumberTop: undefined;
  placePageNumberBottom: undefined;
  insertBookmark: string | undefined;
  removeBookmark: string;
  insertDateField: undefined;
  updateBodyFields: undefined;
  updateSelectedFields: undefined;
  insertFieldCode: string;
  editFieldCode: { instructionRunId: string; code: string };
  editFieldCodeAtSelection: string;
  toggleFieldLock: string;
  toggleFieldCodes: boolean | undefined;
  nextField: undefined;
  previousField: undefined;
  markAuthorityEntry: import("./tableOfAuthorities.js").MarkAuthorityEntryOptions;
  insertTableOfAuthorities: import("./tableOfAuthorities.js").InsertTableOfAuthoritiesOptions;
  updateTableOfAuthorities: { locale?: string } | undefined;
  insertTableOfFigures: import("./tableOfFigures.js").InsertTableOfFiguresOptions;
  updateTableOfFigures: undefined;
  previewMergeRecord: {
    records: readonly Readonly<Record<string, string>>[];
    index: number;
  };
  mergeToNewDocuments: { records: readonly Readonly<Record<string, string>>[] };
  updateVariableFields: undefined;
  setFormFieldValue: { name: string; value: string };
  /** Set a checkbox or list control using its wrapper group identity and stored value. */
  setContentControlValue: { groupId: string; value: string };
  setContentControlPicture: import("@/core/document/pictureContentControl.js").ReplacePictureControlInput;
  buildingBlocks: undefined;
  insertBuildingBlock: string;
  saveBuildingBlock: import("./buildingBlocks.js").SaveBuildingBlockOptions;
  deleteBuildingBlock: string;
  insertContentControl: InsertContentControlOptions | undefined;
  mutateRepeatingSectionRow: {
    sectionId: string;
    itemId: string;
    operation: RepeatingRowOperation;
  };
  toggleFormCheckbox: string;
  insertDateTime: { dateFormat?: string } | undefined;
  markIndexEntry: import("./indexEntries.js").MarkIndexEntryOptions;
  insertIndex: import("./indexEntries.js").InsertIndexOptions;
  updateIndex: { locale?: string } | undefined;
  insertCrossReference: {
    type?: "REF" | "PAGEREF";
    bookmark: string;
  };
  setNoteOptions: NoteOptionsPayload;
  setDifferentFirstPage: boolean | null;
  setDifferentOddEven: boolean | null;
  exitHeaderFooter: undefined;
  applyDocumentTheme: DesignThemeId;
  setDocumentColorScheme: string;
  setDocumentFontScheme: string;
  setDocumentParagraphSpacing: "compact" | "tight" | "open" | "relaxed";
  setDocumentEffects: string;
  setDocumentPageColor: string | null;
  setDocumentWatermark: EditorWatermark | null;
  setDocumentPageBorder: EditorPageBorder | null;
  setDocumentDesignDefault: undefined;
  tableContext: undefined;
  tableMerge: undefined;
  tableSplit: undefined;
  tableInsertColumnBefore: undefined;
  tableInsertColumnAfter: undefined;
  tableDeleteColumn: undefined;
  tableDeleteCells: undefined;
  tableInsertRowBefore: undefined;
  tableInsertRowAfter: undefined;
  tableDeleteRow: undefined;
  tableCellShading: string | null;
  tableCellBorders: undefined;
  tableCellNoBorders: undefined;
  tableApplyBorderPreset: TableBorderPreset;
  toggleTableDrawBorders: undefined;
  toggleTableGridlines: undefined;
  tableWidth100: undefined;
  tableAlignLeft: undefined;
  tableAlignCenter: undefined;
  tableAlignRight: undefined;
  tableSetCellAlignment: TableCellAlignment;
  tableSetCellVerticalAlign: "top" | "middle" | "bottom";
  tableSetCellTextDirection: "lrTb" | "tbRl" | "btLr" | "lrTbV" | "tbRlV";
  tableToText: undefined;
  textToTable: undefined;
  tableSplitAtRow: undefined;
  tableSortAscending: undefined;
  tableSortDescending: undefined;
  tableDelete: undefined;
  tableRepeatHeaderRows: undefined;
  tableToggleRtl: undefined;
  tableEraser: undefined;
  tableSetCellMargins: undefined;
  tableSetCellSpacing: number | null;
  tableSetAltText: TableAltTextPayload;
  tableNewStyle: TableStyleSpec & { name: string };
  insertQuickTable: { kind: QuickTableKind };
  tableModifyStyle: TableStyleSpec & { style?: string };
  tableDeleteStyle: { style?: string } | undefined;
  tableSetTableIndent: number | null;
  tableSetAlignment: "left" | "center" | "right" | null;
  tableFormula: undefined;
  tableSelectCell: undefined;
  tableSelectRow: undefined;
  tableSelectColumn: undefined;
  tableSelectTable: undefined;
  tableAutoFit: "contents" | "window" | "fixed";
  tableSetRowHeight: TableRowHeight;
  tableSetBreakAcrossPages: boolean | null;
  tableSetHeaderRow: boolean | null;
  tableSetColumnWidth: number | string | null;
  tableSetTableWidth: number | string | null;
  tableSetCellWidth: string | number;
  tableSetCellNoWrap: boolean | null;
  tableSetCellFitText: boolean | null;
  tableToggleHeaderRow: undefined;
  tableToggleTotalRow: undefined;
  tableToggleBandedRows: undefined;
  tableToggleFirstColumn: undefined;
  tableToggleLastColumn: undefined;
  tableToggleBandedColumns: undefined;
  setTableStyle: string;
  tableToggleAutoFit: undefined;
  tableDistributeColumns: undefined;
  tableDistributeRows: undefined;
  insertTable: InsertTablePayload;
  insertShape: string;
  insertNativeChart: string;
  insertNativeSmartArt: string;
  setShapeFill: string | null;
  setShapeOutline: string | null;
  setShapeOutlineWidth: number;
  alignFloatingObject: "left" | "center" | "right";
  reorderFloatingObject: "front" | "back";
  nudgeFloatingObject: { dx: number; dy: number };
  setFloatingFixedPosition: boolean;
  setFloatingRotation: number;
  setFloatingWrapPreset:
    | "inline"
    | "square"
    | "tight"
    | "through"
    | "topAndBottom"
    | "behind"
    | "front";
  setFloatingWrapText: "bothSides" | "left" | "right" | "largest";
  setFloatingPositionPreset:
    | "topLeft"
    | "topCenter"
    | "topRight"
    | "middleLeft"
    | "middleCenter"
    | "middleRight"
    | "bottomLeft"
    | "bottomCenter"
    | "bottomRight";
  setShapePreset: string;
  linkTextBox: string;
  breakTextBoxLink: void;
  setTextBoxTextDirection: "horz" | "vert" | "vert270" | "wordArtVert";
  setTextBoxVerticalAlign: "t" | "ctr" | "b";
  editTextBoxAlt: string | null;
  editTextBoxDecorative: boolean;
  rotateTextBox: "left" | "right";
  textBoxWidthCm: number | string | null;
  textBoxHeightCm: number | string | null;
  openSymbolDialog: undefined;
  openEquationDialog: undefined;
  openNativeChartData: undefined;
  updateNativeChartData: NativeChartDataDraft;
  resizeNativeChart: NativeChartResizePayload;
  updateNativeChartProperties: UpdateNativeChartPropertiesOptions;
  applyNativeChartPreset: NativeChartPresetRef;
  chartType: string;
  toggleChartTitle: undefined;
  setNativeChartTitle: string;
  toggleChartLegend: undefined;
  setNativeChartLegendPosition: string;
  toggleChartCategoryAxis: undefined;
  setNativeChartDataLabels: ChartDataLabelModel;
  toggleChartValueAxis: undefined;
  toggleChartDataLabels: undefined;
  tableProperties: { activeTab?: "table" | "cell" };
  addSmartArtShape: {
    id: string;
    text?: string;
    parentId?: string;
    insertAt?: number;
  };
  setSmartArtNodeText: { nodeId: string; text: string | undefined };
  promoteSmartArtNode: string;
  demoteSmartArtNode: string;
  moveSmartArtNode: import("@/core/commands/nativeSmartArt.js").MoveSmartArtNodeOptions;
  setSmartArtLayout: { layout: string };
  setSmartArtPalette: import("@/core/commands/nativeSmartArt.js").SetSmartArtPaletteOptions;
  resetSmartArtFormatting: undefined;
  removeSmartArtNode: string;
  convertImportedSmartArt: undefined;
  resizeNativeSmartArt: { width: number; height: number };
  selectSmartArtNode: string | undefined;
}

/** Maps commands to their typed return values. Commands not listed return `unknown`. */
export interface OasisCommandResults {
  markIndexEntry: boolean;
  insertIndex: boolean;
  updateIndex: boolean;
  insertFieldCode: boolean;
  replaceCommentBody: boolean;
  editFieldCode: boolean;
  toggleFieldLock: boolean;
  markAuthorityEntry: boolean;
  insertTableOfAuthorities: boolean;
  updateTableOfAuthorities: boolean;
  insertTableOfFigures: boolean;
  updateTableOfFigures: boolean;
  setFormFieldValue: boolean;
  setContentControlValue: boolean;
  setContentControlPicture: boolean;
  buildingBlocks: unknown;
  insertBuildingBlock: boolean;
  saveBuildingBlock: boolean;
  deleteBuildingBlock: boolean;
  insertContentControl: boolean;
  mutateRepeatingSectionRow: boolean;
  toggleFormCheckbox: boolean;
  documentStyles: unknown;
  [command: string]: unknown;
}

/** A valid built-in command name. */
export type OasisCommandName = keyof OasisCommandPayloads & string;

/**
 * Infers the argument tuple for a typed command based on its payload type.
 * @typeParam TCommand - The command name.
 */
export type CommandPayloadArgs<TCommand extends OasisCommandName> =
  OasisCommandPayloads[TCommand] extends undefined
    ? [payload?: undefined]
    : [payload: OasisCommandPayloads[TCommand]];

/**
 * Typed command bus that provides type-safe execute/canExecute/state methods
 * for built-in commands, while also accepting runtime {@link CommandRef} overloads.
 * @typeParam TState - The command state type.
 */
export interface TypedCommandBus<TState> {
  /**
   * Type-safe execute for known commands.
   * @param command - The command name.
   * @param args - The command payload.
   * @returns The command result.
   */
  execute<TCommand extends OasisCommandName>(
    command: TCommand,
    ...args: CommandPayloadArgs<TCommand>
  ): TCommand extends keyof OasisCommandResults
    ? OasisCommandResults[TCommand]
    : unknown;
  /**
   * Runtime execute via CommandRef.
   * @param command - The command reference.
   * @param payloadOverride - Optional payload override.
   * @returns The command result.
   */
  execute(command: CommandRef, payloadOverride?: unknown): unknown;
  /**
   * Type-safe canExecute for known commands.
   * @param command - The command name.
   * @param args - The command payload.
   * @returns Whether the command can execute.
   */
  canExecute<TCommand extends OasisCommandName>(
    command: TCommand,
    ...args: CommandPayloadArgs<TCommand>
  ): boolean;
  /**
   * Runtime canExecute via CommandRef.
   * @param command - The command reference.
   * @param payloadOverride - Optional payload override.
   * @returns Whether the command can execute.
   */
  canExecute(command: CommandRef, payloadOverride?: unknown): boolean;
  /**
   * Type-safe state for known commands.
   * @param command - The command name.
   * @returns The command state.
   */
  state<TCommand extends OasisCommandName>(command: TCommand): TState;
  /**
   * Runtime state via CommandRef.
   * @param command - The command reference.
   * @returns The command state.
   */
  state(command: CommandRef): TState;
}
