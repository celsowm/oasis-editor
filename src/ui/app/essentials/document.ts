import { getSelectedImportedSmartArtTextNodes } from "@/core/commands/nativeSmartArtSourceText.js";
import {
  canConvertSelectedImportedSmartArt,
  convertSelectedImportedSmartArt,
} from "@/core/commands/nativeSmartArtConversion.js";
import { getFocusParagraph } from "@/core/selection/rangeEditing.js";
import { paragraphOffsetToPosition } from "@/core/model.js";
import { insertShapeAtSelection } from "@/core/commands/shape.js";
import { insertNativeChartAtSelection } from "@/core/commands/nativeChart.js";
import {
  getResizableNativeChart,
  resizeSelectedNativeChartTo,
} from "@/core/commands/nativeChartResize.js";
import {
  canEditSelectedNativeChartData,
  getSelectedNativeChartData,
  updateSelectedNativeChartData,
  updateSelectedNativeChartProperties,
  applySelectedNativeChartPreset,
} from "@/core/commands/nativeChartData.js";
import type {
  NativeChartDataDraft,
  NativeChartModel,
  UpdateNativeChartPropertiesOptions,
} from "@/core/commands/nativeChartData.js";
import type { SmartArtModel } from "@/ooxml/word/smartArtModel.js";
import {
  addNativeSmartArtShape,
  demoteNativeSmartArtNode,
  moveNativeSmartArtNode,
  insertNativeSmartArtAtSelection,
  promoteNativeSmartArtNode,
  removeNativeSmartArtNode,
  resizeSelectedNativeSmartArtTo,
  resetNativeSmartArtFormatting,
  setNativeSmartArtLayout,
  setNativeSmartArtPalette,
  setNativeSmartArtNodeText,
} from "@/core/commands/nativeSmartArt.js";
import {
  getSelectedAuthoredSmartArt,
  getSelectedSmartArtNodeId,
  selectSmartArtNode,
} from "@/core/commands/nativeSmartArtSelection.js";
import type {
  AddSmartArtShapeOptions,
  MoveSmartArtNodeOptions,
  SetSmartArtLayoutOptions,
  SetSmartArtPaletteOptions,
  SetSmartArtNodeTextOptions,
} from "@/core/commands/nativeSmartArt.js";
import { getRunNativeSmartArt } from "@/core/model/runKind.js";
import {
  alignSelectedFloatingObject,
  nudgeSelectedFloatingObject,
  setSelectedFloatingFixedPosition,
  setSelectedFloatingPositionPreset,
  setSelectedFloatingRotation,
  setSelectedFloatingWrapPreset,
  setSelectedFloatingWrapText,
} from "@/core/commands/floatingAlignCommands.js";
import { reorderSelectedFloatingObject } from "@/core/commands/floatingReorderCommands.js";
import {
  setSelectedShapeFill,
  setSelectedShapeOutline,
  setSelectedShapeOutlineWidth,
  setSelectedShapePreset,
} from "@/core/commands/shapeFillCommands.js";
import {
  getSelectedTextBoxSizeCm,
  rotateSelectedTextBoxByStep,
  setSelectedTextBoxAlt,
  getSelectedTextBoxDecorative,
  setSelectedTextBoxDecorative,
  setSelectedTextBoxHeightCm,
  setSelectedTextBoxTextDirection,
  setSelectedTextBoxVerticalAlign,
  setSelectedTextBoxWidthCm,
} from "@/core/commands/textBoxBodyCommands.js";
import {
  breakSelectedTextBoxLink,
  getTextBoxLinkOptions,
  linkSelectedTextBox,
  type TextBoxLinkOptions,
} from "@/core/commands/textBoxLinks.js";
import { getSelectedTextBoxRun } from "@/core/commands/textBox.js";
import { insertHtmlAtSelection } from "@/core/commands/html.js";
import { MERGE_KEYS } from "@/core/transactionMergeKeys.js";
import { hasActiveTable } from "@/app/services/tablePropertiesService.js";
import {
  getDocumentParagraphs,
  resolveNamedTextStyle,
  type EditorState,
} from "@/core/model.js";
import { resolveNamedTableStyle } from "@/core/tableStyleResolver.js";
import type {
  EssentialsDocumentCapability,
  EssentialsDocumentStyleDescriptor,
} from "@/plugins/internal/essentialsCapabilities.js";
import type { CreateEditorEssentialsPluginOptions } from "./types.js";
import { builtinStyleLabel } from "./builtinStyleLabel.js";

export function buildEssentialsDocument(
  options: CreateEditorEssentialsPluginOptions,
): EssentialsDocumentCapability {
  return {
    documentStyles: (): EssentialsDocumentStyleDescriptor[] => {
      const document = options.state().document;
      const styles = document?.styles ?? {};
      const usedStyleIds = new Set<string>();
      for (const paragraph of getDocumentParagraphs(document)) {
        if (paragraph.style?.styleId) usedStyleIds.add(paragraph.style.styleId);
        for (const run of paragraph.runs) {
          if (run.styles?.styleId) usedStyleIds.add(run.styles.styleId);
        }
      }
      return Object.values(styles).map((style) => {
        const preview = resolveNamedTextStyle(style.id, styles);
        const tableStyle =
          style.type === "table"
            ? resolveNamedTableStyle(style.id, styles).tableStyle
            : undefined;
        const whole = tableStyle?.conditionalFormats?.wholeTable;
        const header = tableStyle?.conditionalFormats?.firstRow;
        const band = tableStyle?.conditionalFormats?.band1Horz;
        const border =
          whole?.borders?.borderBottom ?? tableStyle?.borders?.borderBottom;
        return {
          id: style.id,
          name: style.name,
          labelKey: builtinStyleLabel(style, !document.sourcePackage),
          type: style.type,
          qFormat: style.qFormat,
          uiPriority: style.uiPriority,
          semiHidden: style.semiHidden,
          unhideWhenUsed: style.unhideWhenUsed,
          isUsed: usedStyleIds.has(style.id),
          fontFamily: preview.fontFamily?.trim() || undefined,
          fontSize:
            typeof preview.fontSize === "number" ? preview.fontSize : undefined,
          color: preview.color ?? undefined,
          bold: preview.bold ?? undefined,
          italic: preview.italic ?? undefined,
          tablePreview: tableStyle
            ? {
                wholeFill: whole?.shading,
                headerFill: header?.shading,
                bandFill: band?.shading,
                borderColor: border?.color,
                headerColor: header?.textStyle?.color ?? undefined,
              }
            : undefined,
        };
      });
    },
    newDocument: (): void => options.newDocument(),
    saveDocument: (): void => options.saveDocument(),
    openSymbolDialog: (): void => options.openSymbolDialog(),
    openCommandSearch: (): void => options.openCommandSearch(),
    repeatLastAction: (): void => options.repeatLastAction(),
    openEquationDialog: (): void => options.openEquationDialog(),
    canEditNativeChartData: (): boolean =>
      canEditSelectedNativeChartData(options.state()),
    getSelectedNativeChartModel: (): NativeChartModel | null => {
      const selected = getSelectedNativeChartData(options.state());
      return selected ? selected.model : null;
    },
    openNativeChartData: (): void => options.openNativeChartData(),
    updateNativeChartData: (draft: NativeChartDataDraft): void =>
      options.applyTransactionalState((current): EditorState =>
        updateSelectedNativeChartData(current, draft),
      ),
    updateNativeChartProperties: (
      props: UpdateNativeChartPropertiesOptions,
    ): void =>
      options.applyTransactionalState((current): EditorState =>
        updateSelectedNativeChartProperties(current, props),
      ),
    applyNativeChartPreset: (ref): void =>
      options.applyTransactionalState((current): EditorState =>
        applySelectedNativeChartPreset(current, ref),
      ),
    canResizeNativeChart: (): boolean =>
      getResizableNativeChart(options.state()) !== null,
    resizeNativeChart: (size): void =>
      options.applyTransactionalState((current): EditorState =>
        resizeSelectedNativeChartTo(current, size),
      ),
    hasActiveTable: (): boolean => hasActiveTable(options.state()),
    openTableProperties: (activeTab?: "table" | "cell"): void =>
      options.openTablePropertiesDialog(activeTab ?? "table"),
    exportDocx: (): undefined => void options.docIO.handleExportDocx(),
    exportPdf: (): undefined => void options.docIO.handleExportPdf(),
    printDocument: (): undefined => void options.docIO.handlePrint(),
    importDocument: (): void | undefined => options.importInputRef()?.click(),
    insertImage: (): void | undefined => options.imageInputRef()?.click(),
    insertHtml: (html: string): void =>
      options.applyTransactionalState((current): EditorState =>
        insertHtmlAtSelection(current, html),
      ),
    insertShape: (preset: string): void =>
      options.applyTransactionalState((current): EditorState =>
        insertShapeAtSelection(current, preset),
      ),
    insertNativeChart: (kind: string): void =>
      options.applyTransactionalState((current): EditorState =>
        insertNativeChartAtSelection(current, { kind }),
      ),
    insertNativeSmartArt: (layout: string): void =>
      options.applyTransactionalState((current): EditorState => {
        const next = insertNativeSmartArtAtSelection(current, { layout });
        if (next === current) return current;
        const { paragraph, offset } = getFocusParagraph(next);
        return {
          ...next,
          selection: {
            anchor: paragraphOffsetToPosition(paragraph, offset - 1),
            focus: paragraphOffsetToPosition(paragraph, offset),
          },
        };
      }),
    getSelectedNativeSmartArtModel: (): SmartArtModel | null => {
      const selected = getSelectedAuthoredSmartArt(options.state());
      if (!selected) return null;
      const data = getRunNativeSmartArt(selected.run);
      return data ? data.model : null;
    },
    getSelectedImportedSmartArtTextNodes: () =>
      getSelectedImportedSmartArtTextNodes(options.state()),
    getSelectedSmartArtNodeId: (): string | undefined =>
      getSelectedSmartArtNodeId(options.state()),
    selectSmartArtNode: (id): void =>
      options.applyState(selectSmartArtNode(options.state(), id)),
    canEditNativeSmartArt: (): boolean =>
      getSelectedAuthoredSmartArt(options.state()) !== null,
    getSelectedSmartArtSize: (): { width: number; height: number } | null => {
      const selected = getSelectedAuthoredSmartArt(options.state());
      const data = selected && getRunNativeSmartArt(selected.run);
      return data ? { width: data.width, height: data.height } : null;
    },
    resizeNativeSmartArt: (size): void =>
      options.applyTransactionalState((current): EditorState =>
        resizeSelectedNativeSmartArtTo(current, size),
      ),
    canConvertImportedSmartArt: (): boolean =>
      canConvertSelectedImportedSmartArt(options.state()),
    convertImportedSmartArt: (): void =>
      options.applyTransactionalState(convertSelectedImportedSmartArt),
    addNativeSmartArtShape: (shapeOptions: AddSmartArtShapeOptions): void =>
      options.applyTransactionalState((current): EditorState =>
        addNativeSmartArtShape(current, shapeOptions),
      ),
    setNativeSmartArtNodeText: (
      textOptions: SetSmartArtNodeTextOptions,
    ): void =>
      options.applyTransactionalState((current): EditorState =>
        setNativeSmartArtNodeText(current, textOptions),
      ),
    promoteNativeSmartArtNode: (nodeId: string): void =>
      options.applyTransactionalState((current): EditorState =>
        promoteNativeSmartArtNode(current, nodeId),
      ),
    demoteNativeSmartArtNode: (nodeId: string): void =>
      options.applyTransactionalState((current): EditorState =>
        demoteNativeSmartArtNode(current, nodeId),
      ),
    moveNativeSmartArtNode: (move: MoveSmartArtNodeOptions): void =>
      options.applyTransactionalState((current): EditorState =>
        moveNativeSmartArtNode(current, move),
      ),
    setNativeSmartArtLayout: (layoutOptions: SetSmartArtLayoutOptions): void =>
      options.applyTransactionalState((current): EditorState =>
        setNativeSmartArtLayout(current, layoutOptions),
      ),
    resetNativeSmartArtFormatting: (): void =>
      options.applyTransactionalState(resetNativeSmartArtFormatting),
    setNativeSmartArtPalette: (
      paletteOptions: SetSmartArtPaletteOptions,
    ): void =>
      options.applyTransactionalState((current): EditorState =>
        setNativeSmartArtPalette(current, paletteOptions),
      ),
    removeNativeSmartArtNode: (nodeId: string): void =>
      options.applyTransactionalState((current): EditorState =>
        removeNativeSmartArtNode(current, nodeId),
      ),
    setShapeFill: (fill: string | null): void =>
      options.applyTransactionalState(
        (current): EditorState => setSelectedShapeFill(current, fill),
        { mergeKey: MERGE_KEYS.shapeFill },
      ),
    setShapeOutline: (color: string | null): void =>
      options.applyTransactionalState(
        (current): EditorState => setSelectedShapeOutline(current, color),
        { mergeKey: MERGE_KEYS.shapeOutline },
      ),
    setShapeOutlineWidth: (widthPt: number): void =>
      options.applyTransactionalState(
        (current): EditorState =>
          setSelectedShapeOutlineWidth(current, widthPt),
        { mergeKey: MERGE_KEYS.shapeOutlineWidth },
      ),
    alignFloatingObject: (align: "left" | "center" | "right"): void =>
      options.applyTransactionalState(
        (current): EditorState => alignSelectedFloatingObject(current, align),
        { mergeKey: MERGE_KEYS.floatingAlign },
      ),
    reorderFloatingObject: (move: "front" | "back"): void =>
      options.applyTransactionalState(
        (current): EditorState => reorderSelectedFloatingObject(current, move),
        { mergeKey: MERGE_KEYS.floatingReorder },
      ),
    nudgeFloatingObject: (dx: number, dy: number): void =>
      options.applyTransactionalState(
        (current): EditorState => nudgeSelectedFloatingObject(current, dx, dy),
        { mergeKey: MERGE_KEYS.floatingNudge },
      ),
    setFloatingFixedPosition: (fixed: boolean): void =>
      options.applyTransactionalState(
        (current): EditorState =>
          setSelectedFloatingFixedPosition(current, fixed),
        { mergeKey: MERGE_KEYS.floatingFixedPosition },
      ),
    setFloatingRotation: (degrees: number): void =>
      options.applyTransactionalState(
        (current): EditorState => setSelectedFloatingRotation(current, degrees),
        { mergeKey: MERGE_KEYS.floatingRotation },
      ),
    setFloatingWrapPreset: (
      preset:
        | "inline"
        | "square"
        | "tight"
        | "through"
        | "topAndBottom"
        | "behind"
        | "front",
    ): void =>
      options.applyTransactionalState(
        (current): EditorState =>
          setSelectedFloatingWrapPreset(current, preset),
        { mergeKey: MERGE_KEYS.floatingWrap },
      ),
    setFloatingWrapText: (
      side: "bothSides" | "left" | "right" | "largest",
    ): void =>
      options.applyTransactionalState(
        (current): EditorState => setSelectedFloatingWrapText(current, side),
        { mergeKey: MERGE_KEYS.floatingWrapText },
      ),
    setFloatingPositionPreset: (
      preset:
        | "topLeft"
        | "topCenter"
        | "topRight"
        | "middleLeft"
        | "middleCenter"
        | "middleRight"
        | "bottomLeft"
        | "bottomCenter"
        | "bottomRight",
    ): void =>
      options.applyTransactionalState(
        (current): EditorState =>
          setSelectedFloatingPositionPreset(current, preset),
        { mergeKey: MERGE_KEYS.floatingPositionPreset },
      ),
    setShapePreset: (preset: string): void =>
      options.applyTransactionalState(
        (current): EditorState => setSelectedShapePreset(current, preset),
        { mergeKey: MERGE_KEYS.shapePreset },
      ),
    getTextBoxLinkOptions: (): TextBoxLinkOptions =>
      getTextBoxLinkOptions(options.state()),
    linkTextBox: (targetRunId: string): void =>
      options.applyTransactionalState((current): EditorState =>
        linkSelectedTextBox(current, targetRunId),
      ),
    breakTextBoxLink: (): void =>
      options.applyTransactionalState(breakSelectedTextBoxLink),
    setTextBoxTextDirection: (
      dir: "horz" | "vert" | "vert270" | "wordArtVert",
    ): void =>
      options.applyTransactionalState(
        (current): EditorState => setSelectedTextBoxTextDirection(current, dir),
        { mergeKey: MERGE_KEYS.textBoxTextDirection },
      ),
    setTextBoxVerticalAlign: (anchor: "t" | "ctr" | "b"): void =>
      options.applyTransactionalState(
        (current): EditorState =>
          setSelectedTextBoxVerticalAlign(current, anchor),
        { mergeKey: MERGE_KEYS.textBoxVerticalAlign },
      ),
    setTextBoxAlt: (alt: string | null): void =>
      options.applyTransactionalState(
        (current): EditorState => setSelectedTextBoxAlt(current, alt),
        { mergeKey: MERGE_KEYS.textBoxAlt },
      ),
    getTextBoxDecorative: (): boolean | null =>
      getSelectedTextBoxDecorative(options.state()),
    setTextBoxDecorative: (decorative: boolean): void =>
      options.applyTransactionalState(
        (current): EditorState =>
          setSelectedTextBoxDecorative(current, decorative),
        { mergeKey: MERGE_KEYS.textBoxDecorative },
      ),
    rotateTextBox: (direction: "left" | "right"): void =>
      options.applyTransactionalState(
        (current): EditorState =>
          rotateSelectedTextBoxByStep(current, direction),
        { mergeKey: MERGE_KEYS.textBoxRotate },
      ),
    getTextBoxSizeCm: (): { width: number; height: number } | null =>
      getSelectedTextBoxSizeCm(options.state()),
    isTextBoxSelected: (): boolean =>
      getSelectedTextBoxRun(options.state()) !== null,
    setTextBoxWidthCm: (cm: number): void =>
      options.applyTransactionalState(
        (current): EditorState => setSelectedTextBoxWidthCm(current, cm),
        { mergeKey: MERGE_KEYS.textBoxWidthCm },
      ),
    setTextBoxHeightCm: (cm: number): void =>
      options.applyTransactionalState(
        (current): EditorState => setSelectedTextBoxHeightCm(current, cm),
        { mergeKey: MERGE_KEYS.textBoxHeightCm },
      ),
  };
}
