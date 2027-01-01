import type { OasisPlugin } from "@/core/plugin.js";
import type { SmartArtModel } from "@/ooxml/word/smartArtModel.js";
import type { EditorImageBorder } from "@/core/model.js";
import type { ImageBorderPatch } from "@/core/commands/image.js";
import type { ActionCommandBuilder } from "../essentialsCommandBuilders.js";
import type {
  EssentialsBrowserCapability,
  EssentialsDocumentCapability,
  EssentialsFeatureGate,
  EssentialsImageCapability,
  EssentialsLinkCapability,
  EssentialsStyleCapability,
} from "../essentialsCapabilities.js";
import type { EssentialsDocumentStyleDescriptor } from "@/plugins/internal/essentialsCapabilities.js";

interface DocumentAndBrowserGroupDeps {
  gate: EssentialsFeatureGate;
  style: EssentialsStyleCapability;
  document: EssentialsDocumentCapability;
  link: EssentialsLinkCapability;
  image: EssentialsImageCapability;
  browser: EssentialsBrowserCapability;
  actionCommand: ActionCommandBuilder;
}

export function buildDocumentAndBrowserCommands({
  gate,
  style,
  document,
  link,
  image,
  browser,
  actionCommand,
}: DocumentAndBrowserGroupDeps): NonNullable<OasisPlugin["commands"]> {
  const s = style.state;
  return {
    documentStyles: actionCommand(
      "documentStyles",
      (): void => {},
      (): { isEnabled: true; value: EssentialsDocumentStyleDescriptor[] } => ({
        isEnabled: true,
        value: document.documentStyles(),
      }),
    ),
    print: actionCommand(
      "print",
      (): void => document.printDocument(),
      (): { isEnabled: true } => ({ isEnabled: true }),
    ),
    paste: actionCommand(
      "paste",
      (): void => browser.paste(),
      (): { isEnabled: boolean } => ({
        isEnabled: gate.isCommandEnabled("paste") && browser.canPaste(),
      }),
    ),
    pasteAsPlainText: actionCommand(
      "pasteAsPlainText",
      (): void => browser.pasteAsPlainText(),
      (): { isEnabled: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("pasteAsPlainText") && browser.canPaste(),
      }),
    ),
    cut: actionCommand(
      "cut",
      (): void => browser.cut(),
      (): { isEnabled: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("cut") &&
          browser.hasSelection() &&
          browser.canCut(),
      }),
    ),
    pasteMergeFormatting: actionCommand(
      "pasteMergeFormatting",
      (): void => browser.pasteMergeFormatting(),
      (): { isEnabled: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("pasteMergeFormatting") && browser.canPaste(),
      }),
    ),
    copy: actionCommand(
      "copy",
      (): void => browser.copy(),
      (): { isEnabled: boolean } => ({
        isEnabled: gate.isCommandEnabled("copy") && browser.hasSelection(),
      }),
    ),
    newDocument: actionCommand("newDocument", (): void =>
      document.newDocument(),
    ),
    saveDocument: actionCommand("saveDocument", (): void =>
      document.saveDocument(),
    ),
    exportDocx: actionCommand("exportDocx", (): void => document.exportDocx()),
    exportPdf: actionCommand("exportPdf", (): void => document.exportPdf()),
    importDocument: actionCommand("importDocument", (): void =>
      document.importDocument(),
    ),
    insertHtml: actionCommand("insertHtml", (payload): void => {
      if (
        !payload ||
        typeof payload !== "object" ||
        typeof (payload as { html?: unknown }).html !== "string"
      ) {
        throw new TypeError(
          "insertHtml requires a payload with a string html property.",
        );
      }
      document.insertHtml((payload as { html: string }).html);
    }),
    insertImage: actionCommand("insertImage", (): void =>
      document.insertImage(),
    ),
    insertShape: actionCommand("insertShape", (p): void =>
      document.insertShape(String(p)),
    ),
    insertNativeChart: actionCommand("insertNativeChart", (p): void =>
      document.insertNativeChart(String(p)),
    ),
    insertNativeSmartArt: actionCommand("insertNativeSmartArt", (p): void =>
      document.insertNativeSmartArt(String(p)),
    ),
    setShapeFill: actionCommand("setShapeFill", (p): void =>
      document.setShapeFill(p == null ? null : String(p)),
    ),
    setShapeOutline: actionCommand("setShapeOutline", (p): void =>
      document.setShapeOutline(p == null ? null : String(p)),
    ),
    setShapeOutlineWidth: actionCommand("setShapeOutlineWidth", (p): void =>
      document.setShapeOutlineWidth(Number(p)),
    ),
    alignFloatingObject: actionCommand("alignFloatingObject", (p): void =>
      document.alignFloatingObject(
        (p as "left" | "center" | "right") ?? "center",
      ),
    ),
    reorderFloatingObject: actionCommand("reorderFloatingObject", (p): void =>
      document.reorderFloatingObject((p as "front" | "back") ?? "front"),
    ),
    nudgeFloatingObject: actionCommand("nudgeFloatingObject", (p): void => {
      const px = (p ?? {}) as { dx?: number; dy?: number };
      document.nudgeFloatingObject(Number(px.dx) || 0, Number(px.dy) || 0);
    }),
    setFloatingFixedPosition: actionCommand(
      "setFloatingFixedPosition",
      (p): void => document.setFloatingFixedPosition(Boolean(p)),
    ),
    setFloatingRotation: actionCommand("setFloatingRotation", (p): void =>
      document.setFloatingRotation(Number(p)),
    ),
    setFloatingWrapPreset: actionCommand("setFloatingWrapPreset", (p): void =>
      document.setFloatingWrapPreset(
        (p as
          | "inline"
          | "square"
          | "tight"
          | "through"
          | "topAndBottom"
          | "behind"
          | "front") ?? "square",
      ),
    ),
    setFloatingWrapText: actionCommand("setFloatingWrapText", (p): void =>
      document.setFloatingWrapText(
        (p as "bothSides" | "left" | "right" | "largest") ?? "bothSides",
      ),
    ),
    setFloatingPositionPreset: actionCommand(
      "setFloatingPositionPreset",
      (p): void =>
        document.setFloatingPositionPreset(
          (p as
            | "topLeft"
            | "topCenter"
            | "topRight"
            | "middleLeft"
            | "middleCenter"
            | "middleRight"
            | "bottomLeft"
            | "bottomCenter"
            | "bottomRight") ?? "middleCenter",
        ),
    ),
    setShapePreset: actionCommand("setShapePreset", (p): void =>
      document.setShapePreset(p == null ? "rect" : String(p)),
    ),
    linkTextBox: actionCommand(
      "linkTextBox",
      (p): void => {
        if (typeof p === "string") document.linkTextBox(p);
      },
      (): { isEnabled: boolean } => ({
        isEnabled: document.getTextBoxLinkOptions().targets.length > 0,
      }),
    ),
    breakTextBoxLink: actionCommand(
      "breakTextBoxLink",
      (): void => document.breakTextBoxLink(),
      (): { isEnabled: boolean } => ({
        isEnabled: document.getTextBoxLinkOptions().canBreak,
      }),
    ),
    setTextBoxTextDirection: actionCommand(
      "setTextBoxTextDirection",
      (p): void =>
        document.setTextBoxTextDirection(
          (p as "horz" | "vert" | "vert270" | "wordArtVert") ?? "horz",
        ),
    ),
    setTextBoxVerticalAlign: actionCommand(
      "setTextBoxVerticalAlign",
      (p): void =>
        document.setTextBoxVerticalAlign((p as "t" | "ctr" | "b") ?? "t"),
    ),
    editTextBoxAlt: actionCommand("editTextBoxAlt", (p): void =>
      document.setTextBoxAlt(p == null ? null : String(p)),
    ),
    editTextBoxDecorative: actionCommand(
      "editTextBoxDecorative",
      (p): void => document.setTextBoxDecorative(Boolean(p)),
      (): { isEnabled: boolean; isActive: boolean } => ({
        isEnabled: document.getTextBoxDecorative() !== null,
        isActive: document.getTextBoxDecorative() === true,
      }),
    ),
    rotateTextBox: actionCommand("rotateTextBox", (p): void =>
      document.rotateTextBox((p as "left" | "right") ?? "left"),
    ),
    textBoxWidthCm: actionCommand(
      "textBoxWidthCm",
      (p): void => document.setTextBoxWidthCm(Number(p)),
      (): { isEnabled: boolean; value: number | null } => ({
        isEnabled: document.isTextBoxSelected(),
        value: document.getTextBoxSizeCm()?.width ?? null,
      }),
    ),
    textBoxHeightCm: actionCommand(
      "textBoxHeightCm",
      (p): void => document.setTextBoxHeightCm(Number(p)),
      (): { isEnabled: boolean; value: number | null } => ({
        isEnabled: document.isTextBoxSelected(),
        value: document.getTextBoxSizeCm()?.height ?? null,
      }),
    ),
    openSymbolDialog: actionCommand("openSymbolDialog", (): void =>
      document.openSymbolDialog(),
    ),
    openCommandSearch: actionCommand("openCommandSearch", (): void =>
      document.openCommandSearch(),
    ),
    repeatLastAction: actionCommand("repeatLastAction", (): void =>
      document.repeatLastAction(),
    ),
    openEquationDialog: actionCommand("openEquationDialog", (): void =>
      document.openEquationDialog(),
    ),
    openNativeChartData: actionCommand(
      "openNativeChartData",
      (): void => document.openNativeChartData(),
      (): { isEnabled: boolean } => ({
        isEnabled: document.canEditNativeChartData(),
      }),
    ),
    updateNativeChartData: actionCommand(
      "updateNativeChartData",
      (p): void => {
        if (!p || typeof p !== "object") return;
        document.updateNativeChartData(
          p as import("@/core/commands/nativeChartData.js").NativeChartDataDraft,
        );
      },
      (): { isEnabled: boolean } => ({
        isEnabled: document.canEditNativeChartData(),
      }),
    ),
    updateNativeChartProperties: actionCommand(
      "updateNativeChartProperties",
      (p): void => {
        if (!p || typeof p !== "object") return;
        document.updateNativeChartProperties(
          p as import("@/core/commands/nativeChartData.js").UpdateNativeChartPropertiesOptions,
        );
      },
      (): { isEnabled: boolean } => ({
        isEnabled: document.canEditNativeChartData(),
      }),
    ),
    applyNativeChartPreset: actionCommand(
      "applyNativeChartPreset",
      (p): void => {
        if (!p || typeof p !== "object") return;
        document.applyNativeChartPreset(
          p as import("@/core/nativeChartPresets.js").NativeChartPresetRef,
        );
      },
      (): { isEnabled: boolean } => ({
        isEnabled: document.canEditNativeChartData(),
      }),
    ),
    resizeNativeChart: actionCommand(
      "resizeNativeChart",
      (p): void => {
        if (!p || typeof p !== "object") return;
        document.resizeNativeChart(
          p as import("@/core/commands/nativeChartResize.js").NativeChartResizePayload,
        );
      },
      (): { isEnabled: boolean } => ({
        isEnabled: document.canResizeNativeChart(),
      }),
    ),
    chartType: actionCommand(
      "chartType",
      (p): void => {
        if (typeof p !== "string") return;
        document.updateNativeChartProperties({
          kind: p as import("@/ooxml/word/nativeChartModel.js").ChartKind,
        });
      },
      (): { isEnabled: boolean } => ({
        isEnabled: document.canEditNativeChartData(),
      }),
    ),
    toggleChartTitle: actionCommand(
      "toggleChartTitle",
      (): void => {
        const model = document.getSelectedNativeChartModel();
        if (!model) return;
        document.updateNativeChartProperties({
          title: model.title ? null : "Chart Title",
        });
      },
      (): { isEnabled: boolean; isActive: boolean } => {
        const model = document.getSelectedNativeChartModel();
        return {
          isEnabled: model !== null,
          isActive: Boolean(model?.title),
        };
      },
    ),
    setNativeChartTitle: actionCommand(
      "setNativeChartTitle",
      (p): void => {
        if (typeof p !== "string") return;
        document.updateNativeChartProperties({ title: p || null });
      },
      (): { isEnabled: boolean; isActive: boolean } => {
        const model = document.getSelectedNativeChartModel();
        return {
          isEnabled: model !== null,
          isActive: Boolean(model?.title),
        };
      },
    ),
    toggleChartLegend: actionCommand(
      "toggleChartLegend",
      (): void => {
        const model = document.getSelectedNativeChartModel();
        if (!model) return;
        document.updateNativeChartProperties({
          legendPosition:
            model.legendPosition || model.style?.legend?.visible === false
              ? null
              : "r",
          style: model.style
            ? {
                ...model.style,
                legend: {
                  ...model.style.legend,
                  visible: !(model.style.legend?.visible ?? true),
                },
              }
            : undefined,
        });
      },
      (): { isEnabled: boolean; isActive: boolean } => {
        const model = document.getSelectedNativeChartModel();
        const visible = model
          ? (model.style?.legend?.visible ?? model.legendPosition !== undefined)
          : false;
        return {
          isEnabled: model !== null,
          isActive: visible,
        };
      },
    ),
    setNativeChartLegendPosition: actionCommand(
      "setNativeChartLegendPosition",
      (p): void => {
        if (typeof p !== "string") return;
        const model = document.getSelectedNativeChartModel();
        if (!model) return;
        document.updateNativeChartProperties({
          legendPosition: p || null,
          style: model.style
            ? {
                ...model.style,
                legend: {
                  ...model.style.legend,
                  visible: p ? true : (model.style.legend?.visible ?? true),
                },
              }
            : undefined,
        });
      },
      (): { isEnabled: boolean; isActive: boolean } => {
        const model = document.getSelectedNativeChartModel();
        const active = model
          ? model.legendPosition !== undefined ||
            model.style?.legend?.position !== undefined
          : false;
        return {
          isEnabled: model !== null,
          isActive: active,
        };
      },
    ),
    toggleChartCategoryAxis: actionCommand(
      "toggleChartCategoryAxis",
      (): void => {
        const model = document.getSelectedNativeChartModel();
        if (!model) return;
        document.updateNativeChartProperties({
          style: {
            ...(model.style ?? {}),
            axes: {
              ...(model.style?.axes ?? {}),
              category: {
                ...(model.style?.axes?.category ?? {}),
                visible: !(model.style?.axes?.category?.visible ?? true),
              },
            },
          },
        });
      },
      (): { isEnabled: boolean; isActive: boolean } => {
        const model = document.getSelectedNativeChartModel();
        const visible = model?.style?.axes?.category?.visible ?? true;
        return {
          isEnabled: model !== null,
          isActive: visible,
        };
      },
    ),
    setNativeChartDataLabels: actionCommand(
      "setNativeChartDataLabels",
      (p): void => {
        if (!p || typeof p !== "object") return;
        document.updateNativeChartProperties({
          dataLabels:
            p as import("@/ooxml/word/nativeChartModel.js").ChartDataLabelModel,
        });
      },
      (): { isEnabled: boolean; isActive: boolean } => {
        const model = document.getSelectedNativeChartModel();
        const active = model ? Boolean(model.dataLabels?.showValue) : false;
        return {
          isEnabled: model !== null,
          isActive: active,
        };
      },
    ),
    toggleChartValueAxis: actionCommand(
      "toggleChartValueAxis",
      (): void => {
        const model = document.getSelectedNativeChartModel();
        if (!model) return;
        document.updateNativeChartProperties({
          style: {
            ...(model.style ?? {}),
            axes: {
              ...(model.style?.axes ?? {}),
              value: {
                ...(model.style?.axes?.value ?? {}),
                visible: !(model.style?.axes?.value?.visible ?? true),
              },
            },
          },
        });
      },
      (): { isEnabled: boolean; isActive: boolean } => {
        const model = document.getSelectedNativeChartModel();
        const visible = model?.style?.axes?.value?.visible ?? true;
        return {
          isEnabled: model !== null,
          isActive: visible,
        };
      },
    ),
    toggleChartDataLabels: actionCommand(
      "toggleChartDataLabels",
      (): void => {
        const model = document.getSelectedNativeChartModel();
        if (!model) return;
        document.updateNativeChartProperties({
          dataLabels: model.dataLabels?.showValue
            ? { ...model.dataLabels, showValue: false }
            : { showValue: true, position: "ctr" },
        });
      },
      (): { isEnabled: boolean; isActive: boolean } => {
        const model = document.getSelectedNativeChartModel();
        const visible = model?.dataLabels?.showValue ?? false;
        return {
          isEnabled: model !== null,
          isActive: visible,
        };
      },
    ),
    resizeNativeSmartArt: actionCommand(
      "resizeNativeSmartArt",
      (p): void => {
        if (!p || typeof p !== "object") return;
        const size = p as { width: number; height: number };
        document.resizeNativeSmartArt(size);
      },
      (): {
        isEnabled: boolean;
        value: { width: number; height: number } | null;
      } => ({
        isEnabled: document.getSelectedSmartArtSize() !== null,
        value: document.getSelectedSmartArtSize(),
      }),
    ),
    convertImportedSmartArt: actionCommand(
      "convertImportedSmartArt",
      (): void => document.convertImportedSmartArt(),
      (): { isEnabled: boolean } => ({
        isEnabled: document.canConvertImportedSmartArt(),
      }),
    ),
    addSmartArtShape: actionCommand(
      "addSmartArtShape",
      (p): void => {
        if (!p || typeof p !== "object") return;
        document.addNativeSmartArtShape(
          p as import("@/core/commands/nativeSmartArt.js").AddSmartArtShapeOptions,
        );
      },
      (): { isEnabled: boolean } => ({
        isEnabled: document.getSelectedNativeSmartArtModel() !== null,
      }),
    ),
    selectSmartArtNode: actionCommand(
      "selectSmartArtNode",
      (p): void => {
        if (p === undefined || typeof p === "string")
          document.selectSmartArtNode(p);
      },
      (): { isEnabled: boolean; value: string | undefined } => ({
        isEnabled:
          document.getSelectedNativeSmartArtModel() !== null ||
          document.getSelectedImportedSmartArtTextNodes().length > 0,
        value: document.getSelectedSmartArtNodeId(),
      }),
    ),
    setSmartArtNodeText: actionCommand(
      "setSmartArtNodeText",
      (p): void => {
        if (!p || typeof p !== "object") return;
        document.setNativeSmartArtNodeText(
          p as import("@/core/commands/nativeSmartArt.js").SetSmartArtNodeTextOptions,
        );
      },
      () => {
        const authored = document.getSelectedNativeSmartArtModel();
        const value = authored
          ? []
          : document.getSelectedImportedSmartArtTextNodes();
        return { isEnabled: authored !== null || value.length > 0, value };
      },
    ),
    promoteSmartArtNode: actionCommand(
      "promoteSmartArtNode",
      (p): void => {
        if (typeof p !== "string") return;
        document.promoteNativeSmartArtNode(p);
      },
      (): { isEnabled: boolean } => ({
        isEnabled: document.getSelectedNativeSmartArtModel() !== null,
      }),
    ),
    demoteSmartArtNode: actionCommand(
      "demoteSmartArtNode",
      (p): void => {
        if (typeof p !== "string") return;
        document.demoteNativeSmartArtNode(p);
      },
      (): { isEnabled: boolean } => ({
        isEnabled: document.getSelectedNativeSmartArtModel() !== null,
      }),
    ),
    moveSmartArtNode: actionCommand(
      "moveSmartArtNode",
      (p): void => {
        if (!p || typeof p !== "object") return;
        document.moveNativeSmartArtNode(
          p as import("@/core/commands/nativeSmartArt.js").MoveSmartArtNodeOptions,
        );
      },
      (): { isEnabled: boolean } => ({
        isEnabled: document.getSelectedNativeSmartArtModel() !== null,
      }),
    ),
    setSmartArtLayout: actionCommand(
      "setSmartArtLayout",
      (p): void => {
        if (!p || typeof p !== "object") return;
        document.setNativeSmartArtLayout(
          p as import("@/core/commands/nativeSmartArt.js").SetSmartArtLayoutOptions,
        );
      },
      (): { isEnabled: boolean; value: SmartArtModel | null } => ({
        isEnabled: document.getSelectedNativeSmartArtModel() !== null,
        value: document.getSelectedNativeSmartArtModel(),
      }),
    ),
    setSmartArtPalette: actionCommand(
      "setSmartArtPalette",
      (p): void => {
        if (!p || typeof p !== "object") return;
        document.setNativeSmartArtPalette(
          p as import("@/core/commands/nativeSmartArt.js").SetSmartArtPaletteOptions,
        );
      },
      () => {
        const model = document.getSelectedNativeSmartArtModel();
        return {
          isEnabled: model !== null,
          value: model ? (model.palette ?? "blue") : null,
        };
      },
    ),
    resetSmartArtFormatting: actionCommand(
      "resetSmartArtFormatting",
      () => document.resetNativeSmartArtFormatting(),
      () => ({
        isEnabled:
          (document.getSelectedNativeSmartArtModel()?.palette ?? "blue") !==
          "blue",
      }),
    ),
    removeSmartArtNode: actionCommand(
      "removeSmartArtNode",
      (p): void => {
        if (typeof p !== "string") return;
        document.removeNativeSmartArtNode(p);
      },
      (): { isEnabled: boolean } => ({
        isEnabled: document.getSelectedNativeSmartArtModel() !== null,
      }),
    ),
    tableProperties: actionCommand(
      "tableProperties",
      (p): void =>
        document.openTableProperties(
          (p as { activeTab?: "table" | "cell" } | undefined)?.activeTab ??
            "table",
        ),
      (): { isEnabled: boolean } => ({ isEnabled: document.hasActiveTable() }),
    ),
    unlink: actionCommand(
      "unlink",
      (): void => link.remove(),
      (): { isEnabled: boolean; isActive: boolean } => ({
        isEnabled: gate.isCommandEnabled("unlink") && Boolean(s().link),
        isActive: Boolean(s().link),
      }),
    ),
    editImageAlt: actionCommand(
      "editImageAlt",
      (): void => image.promptAlt(),
      (): { isEnabled: boolean; isActive: boolean } => ({
        isEnabled: image.isSelected(),
        isActive: image.isSelected(),
      }),
    ),
    editImageDecorative: actionCommand(
      "editImageDecorative",
      (p): void => image.setDecorative(Boolean(p)),
      (): { isEnabled: boolean; isActive: boolean } => ({
        isEnabled: image.isSelected(),
        isActive: image.getDecorative() === true,
      }),
    ),
    insertImageCaption: actionCommand(
      "insertImageCaption",
      (): void => image.promptCaption(),
      (): { isEnabled: boolean; isActive: boolean } => ({
        isEnabled: image.isSelected(),
        isActive: image.isSelected(),
      }),
    ),
    imageContext: actionCommand(
      "imageContext",
      (): void => {},
      (): { isEnabled: boolean; isActive: boolean; value: null } => ({
        isEnabled: image.isSelected(),
        isActive: image.isSelected(),
        value: null,
      }),
    ),
    chartContext: actionCommand(
      "chartContext",
      (): void => {},
      (): { isEnabled: boolean; isActive: boolean; value: null } => ({
        isEnabled: document.canEditNativeChartData(),
        isActive: document.canEditNativeChartData(),
        value: null,
      }),
    ),
    smartArtContext: actionCommand(
      "smartArtContext",
      (): void => {},
      () => {
        const active =
          (gate.isCommandEnabled("setSmartArtLayout") &&
            document.getSelectedNativeSmartArtModel() !== null) ||
          (gate.isCommandEnabled("setSmartArtNodeText") &&
            document.getSelectedImportedSmartArtTextNodes().length > 0) ||
          (gate.isCommandEnabled("convertImportedSmartArt") &&
            document.canConvertImportedSmartArt());
        return { isEnabled: active, isActive: active, value: null };
      },
    ),
    imageWidthCm: actionCommand(
      "imageWidthCm",
      (p): void => image.setWidthCm(Number(p)),
      (): { isEnabled: boolean; value: number | null } => ({
        isEnabled: image.isSelected(),
        value: image.getSizeCm()?.width ?? null,
      }),
    ),
    imageHeightCm: actionCommand(
      "imageHeightCm",
      (p): void => image.setHeightCm(Number(p)),
      (): { isEnabled: boolean; value: number | null } => ({
        isEnabled: image.isSelected(),
        value: image.getSizeCm()?.height ?? null,
      }),
    ),
    imageCrop: actionCommand(
      "imageCrop",
      (): void => image.toggleCrop(),
      (): { isEnabled: boolean; isActive: boolean } => ({
        isEnabled: image.isSelected(),
        isActive: image.isCropActive(),
      }),
    ),
    imageCropAspect: actionCommand(
      "imageCropAspect",
      (p): void => image.applyCropAspect(String(p)),
      (): { isEnabled: boolean } => ({
        isEnabled: image.isSelected(),
      }),
    ),
    imageCropShape: actionCommand(
      "imageCropShape",
      (p): void => image.applyCropShape(String(p)),
      (): { isEnabled: boolean; value: string | null } => ({
        isEnabled: image.isSelected(),
        value: image.getCropShape(),
      }),
    ),
    imageCropFill: actionCommand(
      "imageCropFill",
      (): void => image.applyCropFill(),
      (): { isEnabled: boolean } => ({
        isEnabled: image.isSelected(),
      }),
    ),
    imageCropFit: actionCommand(
      "imageCropFit",
      (): void => image.applyCropFit(),
      (): { isEnabled: boolean } => ({
        isEnabled: image.isSelected(),
      }),
    ),
    imageCropReset: actionCommand(
      "imageCropReset",
      (): void => image.resetCrop(),
      (): { isEnabled: boolean } => ({
        isEnabled: image.isSelected(),
      }),
    ),
    imageFlip: actionCommand(
      "imageFlip",
      (p): void => image.flip((p as "horizontal" | "vertical") ?? "horizontal"),
      (): { isEnabled: boolean } => ({
        isEnabled: image.isSelected(),
      }),
    ),
    imageRotate: actionCommand(
      "imageRotate",
      (p): void => image.rotate((p as "left" | "right") ?? "left"),
      (): { isEnabled: boolean } => ({
        isEnabled: image.isSelected(),
      }),
    ),
    imageBorder: actionCommand(
      "imageBorder",
      (p): void => image.setBorder(p as ImageBorderPatch),
      (): { isEnabled: boolean; value: EditorImageBorder | null } => ({
        isEnabled: image.isSelected(),
        value: image.getBorder(),
      }),
    ),
    imageTransparency: actionCommand(
      "imageTransparency",
      (p): void =>
        image.setTransparency(
          typeof p === "number" ? p : p == null ? 0 : Number(p),
        ),
      (): { isEnabled: boolean; value: number | null } => ({
        isEnabled: image.isSelected(),
        value: image.getTransparency(),
      }),
    ),
    resetImage: actionCommand(
      "resetImage",
      (): void => image.reset(),
      (): { isEnabled: boolean } => ({ isEnabled: image.canReset() }),
    ),
  };
}
