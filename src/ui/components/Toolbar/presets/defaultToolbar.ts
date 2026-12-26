import { IndexEntryPanel } from "@/ui/components/Toolbar/controls/IndexEntryPanel.js";
import { FieldFamilyPanel } from "@/ui/components/Toolbar/controls/FieldFamilyPanel.js";
import { ContentControlPanel } from "@/ui/components/Toolbar/controls/ContentControlPanel.js";
import type { FieldFamilyMode } from "@/ui/components/Toolbar/controls/FieldFamilyPanel.js";
import type { TranslationKey } from "@/i18n/index.js";
import type { TranslateFn } from "@/i18n/index.js";
import type { ToolbarItem } from "@/ui/components/Toolbar/schema/items.js";
import { UnderlineControl } from "@/ui/components/Toolbar/controls/UnderlineControl.js";
import { ListOptionsControl } from "@/ui/components/Toolbar/controls/ListOptionsControl.js";
import { LineSpacingButton } from "@/ui/components/Toolbar/LineSpacingButton.js";
import { ReviewDisplayModeButton } from "@/ui/components/Toolbar/ReviewDisplayModeButton.js";
import { ShowMarkupButton } from "@/ui/components/Toolbar/ShowMarkupButton.js";
import { MetricGroup } from "@/ui/components/Toolbar/groups/MetricGroup.js";
import { SectionGroup } from "@/ui/components/Toolbar/groups/SectionGroup.js";
import { MarginsGroup } from "@/ui/components/Toolbar/groups/MarginsGroup.js";
import { ShapeGallery } from "@/ui/components/Toolbar/ShapeGallery.js";
import { SmartArtGallery } from "@/ui/components/Toolbar/SmartArtGallery.js";
import { ChartGallery } from "@/ui/components/Toolbar/ChartGallery.js";
import { ChartTypeGallery } from "@/ui/components/Toolbar/ChartTypeGallery.js";
import { ChartPresetGallery } from "@/ui/components/Toolbar/ChartPresetGallery.js";
import { SymbolMenu } from "@/ui/components/Toolbar/SymbolMenu.js";
import { QuickTablesGallery } from "@/ui/components/Toolbar/QuickTablesGallery.js";
import { TableStyleGallery } from "@/ui/components/Toolbar/TableStyleGallery.js";
import { TableStyleOptions } from "@/ui/components/Toolbar/TableStyleOptions.js";
import { TableBordersMenu } from "@/ui/components/Toolbar/TableBordersMenu.js";
import { TableCellAlignmentMatrix } from "@/ui/components/Toolbar/controls/TableCellAlignmentMatrix.js";
import {
  DesignGallery,
  DesignPageBorderPanel,
} from "@/ui/components/Toolbar/DesignGallery.js";
import { DesignWatermarkPanel } from "@/ui/components/Toolbar/WatermarkGallery.js";
import {
  ImageSizeField,
  ImageCropMenu,
} from "@/ui/components/Toolbar/controls/ImageSizeControls.js";
import { withDefaultRibbonPlacement } from "./defaultToolbar/ribbonPlacements.js";
import {
  ALIGN_BUTTONS,
  LIST_BUTTONS,
  TABLE_LAYOUT_BUTTONS,
  TABLE_VERTICAL_ALIGN_BUTTONS,
} from "./defaultToolbar/buttonSpecs.js";
import {
  documentStyles,
  fontFamilyOptions,
  fontSizeOptions,
  mod,
} from "./defaultToolbar/optionBuilders.js";

/**
 * The built-in toolbar, expressed as data. Every item dispatches through the
 * command registry (the single source of truth) — the editor uses the same
 * public contribution API clients use. Load each item into a registry via
 * `registry.register` (see Toolbar bootstrap).
 */
export function createDefaultToolbarPreset(t: TranslateFn): ToolbarItem[] {
  const items: ToolbarItem[] = [];

  // --- Design ---
  items.push({
    type: "menu",
    id: "editor-toolbar-design-themes",
    testId: "editor-toolbar-design-themes",
    tab: "design",
    group: "documentFormatting",
    row: 1,
    ribbonSize: "large",
    iconName: "themes",
    label: t("design.themes"),
    tooltip: t("design.themes"),
    panelClass: "oasis-editor-design-gallery-panel",
    content: { kind: "custom", render: (api) => DesignGallery({ api }) },
  });
  items.push({
    type: "button",
    id: "editor-toolbar-design-default",
    testId: "editor-toolbar-design-default",
    tab: "design",
    group: "documentFormatting",
    row: 1,
    ribbonSize: "large",
    iconName: "designDefault",
    label: t("design.setDefault"),
    tooltip: t("design.setDefault"),
    command: "setDocumentDesignDefault",
  });
  items.push({
    type: "menu",
    id: "editor-toolbar-design-watermark",
    testId: "editor-toolbar-design-watermark",
    tab: "design",
    group: "pageBackground",
    row: 1,
    ribbonSize: "large",
    iconName: "watermark",
    label: t("design.watermark"),
    tooltip: t("design.watermark"),
    panelClass: "oasis-editor-watermark-panel oasis-editor-command-menu",
    isDisabled: (api) => !api.commands.state("setDocumentWatermark").isEnabled,
    content: { kind: "custom", render: (api) => DesignWatermarkPanel({ api }) },
  });
  items.push({
    type: "colorPicker",
    id: "editor-toolbar-design-page-color",
    testId: "editor-toolbar-design-page-color",
    tab: "design",
    group: "pageBackground",
    row: 1,
    kind: "shading",
    iconName: "pageColor",
    command: "setDocumentPageColor",
    defaultValue: "#ffffff",
    label: t("design.pageColor"),
    tooltip: t("design.pageColor"),
    ribbonSize: "large",
  });
  items.push({
    type: "menu",
    id: "editor-toolbar-design-page-borders",
    testId: "editor-toolbar-design-page-borders",
    tab: "design",
    group: "pageBackground",
    row: 1,
    ribbonSize: "large",
    iconName: "pageBorders",
    label: t("design.pageBorders"),
    tooltip: t("design.pageBorders"),
    panelClass: "oasis-editor-design-background-panel-wrap",
    content: {
      kind: "custom",
      render: (api) => DesignPageBorderPanel({ api }),
    },
  });

  // --- File ---
  items.push({
    type: "button",
    id: "editor-toolbar-save-document",
    testId: "editor-toolbar-save-document",
    iconName: "save",
    labelKey: "generic.save",
    tooltipKey: "generic.save",
    command: "saveDocument",
    ribbonSize: "large",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-new-document",
    testId: "editor-toolbar-new-document",
    iconName: "file-plus",
    labelKey: "toolbar.newDocument",
    tooltipKey: "toolbar.newDocument",
    command: "newDocument",
    ribbonSize: "large",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-import-document",
    testId: "editor-toolbar-import-document",
    iconName: "fileImportDocx",
    labelKey: "toolbar.importDocx",
    tooltipKey: "toolbar.importDocx",
    command: "importDocument",
    ribbonSize: "large",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-export-docx",
    testId: "editor-toolbar-export-docx",
    iconName: "fileExportDocx",
    labelKey: "toolbar.exportDocx",
    tooltipKey: "toolbar.exportDocx",
    command: "exportDocx",
    ribbonSize: "large",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-export-pdf",
    testId: "editor-toolbar-export-pdf",
    iconName: "fileExportPdf",
    labelKey: "toolbar.exportPdf",
    tooltipKey: "toolbar.exportPdf",
    command: "exportPdf",
    ribbonSize: "large",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-print",
    testId: "editor-toolbar-print",
    iconName: "printer",
    labelKey: "toolbar.print",
    tooltipKey: "toolbar.print",
    command: "print",
    ribbonSize: "large",
  });

  // --- History ---
  items.push({
    type: "button",
    id: "editor-toolbar-undo",
    testId: "editor-toolbar-undo",
    iconName: "undo",
    command: "undo",
    tooltip: `${t("toolbar.undo")} (${mod}+Z)`,
  });
  items.push({
    type: "button",
    id: "editor-toolbar-redo",
    testId: "editor-toolbar-redo",
    iconName: "redo",
    command: "redo",
    tooltip: `${t("toolbar.redo")} (${mod}+Shift+Z)`,
  });
  items.push({ type: "separator", id: "sep-history" });

  // --- Home: format-aware paste actions through the shared clipboard service ---
  items.push({
    type: "split",
    id: "editor-toolbar-paste",
    testId: "editor-toolbar-paste",
    iconName: "clipboardPaste",
    tooltipKey: "menu.edit.paste",
    labelKey: "menu.edit.paste",
    ribbonGroupLayout: "compact",
    command: "paste",
    ribbonSize: "large",
    menu: {
      kind: "items",
      items: [
        {
          type: "button",
          id: "editor-toolbar-paste-rich",
          testId: "editor-toolbar-paste-rich",
          iconName: "clipboardPaste",
          labelKey: "toolbar.pasteKeepFormatting",
          command: "paste",
        },
        {
          type: "button",
          id: "editor-toolbar-paste-merge",
          testId: "editor-toolbar-paste-merge",
          iconName: "formatPainter",
          labelKey: "toolbar.pasteMergeFormatting",
          command: "pasteMergeFormatting",
        },
        {
          type: "button",
          id: "editor-toolbar-paste-plain",
          testId: "editor-toolbar-paste-plain",
          iconName: "clipboard",
          labelKey: "toolbar.pastePlainText",
          command: "pasteAsPlainText",
        },
      ],
    },
  });
  items.push({
    type: "split",
    id: "editor-toolbar-format-painter",
    testId: "editor-toolbar-format-painter",
    iconName: "formatPainter",
    tooltipKey: "toolbar.formatPainter",
    labelKey: "toolbar.formatPainter",
    command: "formatPainter",
    menu: {
      kind: "items",
      items: [
        {
          type: "button",
          id: "editor-toolbar-format-painter-once",
          testId: "editor-toolbar-format-painter-once",
          iconName: "formatPainter",
          labelKey: "toolbar.formatPainterOnce",
          command: "formatPainter",
        },
        {
          type: "button",
          id: "editor-toolbar-format-painter-continuous",
          testId: "editor-toolbar-format-painter-continuous",
          iconName: "formatPainterContinuous",
          labelKey: "toolbar.formatPainterContinuous",
          command: "formatPainterContinuous",
        },
        {
          type: "button",
          id: "editor-toolbar-format-painter-cancel",
          testId: "editor-toolbar-format-painter-cancel",
          iconName: "formatPainterCancel",
          labelKey: "toolbar.formatPainterCancel",
          command: "cancelFormatPainter",
        },
      ],
    },
  });
  items.push({
    type: "button",
    id: "editor-toolbar-cut",
    testId: "editor-toolbar-cut",
    iconName: "clipboardCut",
    labelKey: "menu.edit.cut",
    tooltipKey: "menu.edit.cut",
    command: "cut",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-copy",
    testId: "editor-toolbar-copy",
    iconName: "copy",
    labelKey: "menu.edit.copy",
    tooltipKey: "menu.edit.copy",
    command: "copy",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-find",
    testId: "editor-toolbar-find",
    iconName: "search",
    labelKey: "find.title",
    tooltipKey: "find.title",
    command: "find",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-select-all",
    testId: "editor-toolbar-select-all",
    iconName: "text-select",
    labelKey: "menu.edit.selectAll",
    tooltipKey: "menu.edit.selectAll",
    command: "selectAll",
  });

  // --- Style ---
  items.push({
    type: "styleGallery",
    id: "editor-toolbar-style",
    testId: "editor-toolbar-style",
    tooltipKey: "toolbar.style",
    ribbonSize: "large",
    styles: documentStyles,
    paragraphCommand: "setStyleId",
    characterCommand: "setCharacterStyleId",
  });
  items.push({
    type: "select",
    id: "editor-toolbar-font-family",
    testId: "editor-toolbar-font-family",
    tooltipKey: "toolbar.fontFamily",
    placeholder: t("toolbar.font"),
    command: "setFontFamily",
    options: fontFamilyOptions,
  });
  items.push({
    type: "select",
    id: "editor-toolbar-font-size",
    testId: "editor-toolbar-font-size",
    width: "small",
    tooltipKey: "toolbar.fontSize",
    command: "setFontSize",
    options: fontSizeOptions,
  });
  items.push({
    type: "button",
    id: "editor-toolbar-font-increase",
    testId: "editor-toolbar-font-increase",
    iconName: "a-arrow-up",
    command: "increaseFontSize",
    tooltipKey: "toolbar.increaseFontSize",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-font-decrease",
    testId: "editor-toolbar-font-decrease",
    iconName: "a-arrow-down",
    command: "decreaseFontSize",
    tooltipKey: "toolbar.decreaseFontSize",
  });
  items.push({
    type: "menu",
    id: "editor-toolbar-change-case",
    testId: "editor-toolbar-change-case",
    iconName: "case-sensitive",
    tooltipKey: "toolbar.changeCase",
    isDisabled: (api) =>
      !api.commands.state({ name: "changeTextCase" }).isEnabled,
    content: {
      kind: "items",
      items: [
        {
          type: "button",
          id: "editor-toolbar-case-sentence",
          testId: "editor-toolbar-case-sentence",
          labelKey: "toolbar.caseSentence",
          wide: true,
          tooltipKey: "toolbar.caseSentence",
          command: { name: "changeTextCase", payload: "sentence" },
        },
        {
          type: "button",
          id: "editor-toolbar-case-lower",
          testId: "editor-toolbar-case-lower",
          labelKey: "toolbar.caseLower",
          wide: true,
          tooltipKey: "toolbar.caseLower",
          command: { name: "changeTextCase", payload: "lower" },
        },
        {
          type: "button",
          id: "editor-toolbar-case-upper",
          testId: "editor-toolbar-case-upper",
          labelKey: "toolbar.caseUpper",
          wide: true,
          tooltipKey: "toolbar.caseUpper",
          command: { name: "changeTextCase", payload: "upper" },
        },
        {
          type: "button",
          id: "editor-toolbar-case-capitalize",
          testId: "editor-toolbar-case-capitalize",
          labelKey: "toolbar.caseCapitalize",
          wide: true,
          tooltipKey: "toolbar.caseCapitalize",
          command: { name: "changeTextCase", payload: "capitalize" },
        },
        {
          type: "button",
          id: "editor-toolbar-case-toggle",
          testId: "editor-toolbar-case-toggle",
          labelKey: "toolbar.caseToggle",
          wide: true,
          tooltipKey: "toolbar.caseToggle",
          command: { name: "changeTextCase", payload: "toggle" },
        },
      ],
    },
  });
  items.push({
    type: "button",
    id: "editor-toolbar-clear-formatting",
    testId: "editor-toolbar-clear-formatting",
    iconName: "remove-formatting",
    command: "clearFormatting",
    tooltipKey: "toolbar.clearFormatting",
  });

  // --- Font formatting ---
  items.push({
    type: "toggle",
    id: "editor-toolbar-bold",
    testId: "editor-toolbar-bold",
    iconName: "bold",
    command: "bold",
    tooltipKey: "toolbar.bold",
  });
  items.push({
    type: "toggle",
    id: "editor-toolbar-italic",
    testId: "editor-toolbar-italic",
    iconName: "italic",
    command: "italic",
    tooltipKey: "toolbar.italic",
  });
  items.push({
    type: "custom",
    id: "editor-toolbar-underline-control",
    render: (api) => UnderlineControl({ api }),
  });
  items.push({
    type: "toggle",
    id: "editor-toolbar-strike",
    testId: "editor-toolbar-strike",
    iconName: "strikethrough",
    command: "strike",
    tooltipKey: "toolbar.strike",
  });
  items.push({
    type: "toggle",
    id: "editor-toolbar-subscript",
    testId: "editor-toolbar-subscript",
    iconName: "subscript",
    command: "subscript",
    tooltipKey: "toolbar.subscript",
  });
  items.push({
    type: "toggle",
    id: "editor-toolbar-superscript",
    testId: "editor-toolbar-superscript",
    iconName: "superscript",
    command: "superscript",
    tooltipKey: "toolbar.superscript",
  });
  items.push({ type: "separator", id: "sep-format" });
  items.push({
    type: "colorPicker",
    id: "editor-toolbar-color",
    testId: "editor-toolbar-color",
    kind: "color",
    iconName: "fontColor",
    defaultValue: "#111827",
    tooltipKey: "toolbar.color",
    command: "setColor",
  });
  items.push({
    type: "colorPicker",
    id: "editor-toolbar-highlight",
    testId: "editor-toolbar-highlight",
    kind: "highlight",
    iconName: "highlight",
    defaultValue: "#fef08a",
    tooltipKey: "toolbar.highlight",
    command: "setHighlight",
  });
  items.push({
    type: "colorPicker",
    id: "editor-toolbar-text-shading",
    testId: "editor-toolbar-text-shading",
    kind: "shading",
    iconName: "shading",
    defaultValue: "#fef3c7",
    tooltipKey: "toolbar.textShading",
    command: "setTextShading",
  });
  items.push({ type: "separator", id: "sep-style" });

  // --- Insert ---
  // --- Pages ---
  items.push({
    type: "button",
    id: "editor-toolbar-page-break",
    testId: "editor-toolbar-page-break",
    iconName: "pageBreak",
    labelKey: "metric.pageBreak",
    tooltipKey: "metric.pageBreak",
    command: "pageBreak",
    ribbonSize: "large",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-insert-image",
    testId: "editor-toolbar-insert-image",
    iconName: "image",
    tooltipKey: "toolbar.image",
    labelKey: "toolbar.image",
    ribbonSize: "large",
    command: "insertImage",
  });
  items.push({
    type: "menu",
    id: "editor-toolbar-insert-shape",
    testId: "editor-toolbar-insert-shape",
    iconName: "shapes",
    tooltipKey: "toolbar.shapes",
    labelKey: "toolbar.shapes",
    ribbonSize: "large",
    panelClass: "oasis-editor-shape-gallery-panel",
    content: {
      kind: "custom",
      render: (api) => ShapeGallery({ api }),
    },
  });
  items.push({
    type: "menu",
    id: "editor-toolbar-insert-chart",
    testId: "editor-toolbar-insert-chart",
    iconName: "chart-column",
    tooltipKey: "toolbar.charts",
    labelKey: "toolbar.charts",
    ribbonSize: "large",
    panelClass: "oasis-editor-chart-gallery-panel",
    content: {
      kind: "custom",
      render: (api) => ChartGallery({ api }),
    },
  });
  items.push({
    type: "menu",
    id: "editor-toolbar-insert-smartart",
    testId: "editor-toolbar-insert-smartart",
    iconName: "shapes",
    tooltipKey: "toolbar.smartArt",
    labelKey: "toolbar.smartArt",
    ribbonSize: "large",
    panelClass: "oasis-editor-chart-gallery-panel",
    content: { kind: "custom", render: (api) => SmartArtGallery({ api }) },
  });
  items.push({
    type: "custom",
    id: "editor-toolbar-symbols",
    testId: "editor-toolbar-symbols",
    ribbonSize: "large",
    render: (api) => SymbolMenu({ api }),
  });
  items.push({
    type: "gridPicker",
    id: "editor-toolbar-insert-table",
    testId: "editor-toolbar-insert-table",
    tooltipKey: "toolbar.table",
    labelKey: "toolbar.table",
    ribbonSize: "large",
    command: "insertTable",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-link",
    testId: "editor-toolbar-link",
    iconName: "link",
    command: "link",
    tooltip: `${t("toolbar.link")} (${mod}+K)`,
    labelKey: "toolbar.link",
    ribbonSize: "normal",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-unlink",
    testId: "editor-toolbar-unlink",
    iconName: "unlink",
    command: "unlink",
    tooltipKey: "toolbar.unlink",
    labelKey: "toolbar.unlink",
    ribbonSize: "normal",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-insert-bookmark",
    testId: "editor-toolbar-insert-bookmark",
    iconName: "bookmark",
    tooltipKey: "toolbar.bookmark",
    labelKey: "toolbar.bookmark",
    command: "insertBookmark",
    ribbonSize: "normal",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-insert-date",
    testId: "editor-toolbar-insert-date",
    iconName: "calendar",
    tooltipKey: "toolbar.date",
    labelKey: "toolbar.date",
    command: "insertDateField",
    ribbonSize: "normal",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-footnote",
    testId: "editor-toolbar-footnote",
    iconName: "footnote",
    command: "insertFootnote",
    tooltip: `${t("toolbar.footnote")} (${mod}+Alt+F)`,
    labelKey: "toolbar.footnote",
    ribbonSize: "large",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-header-edit",
    testId: "editor-toolbar-header-edit",
    iconName: "pageHeader",
    labelKey: "headerFooter.header",
    tooltipKey: "headerFooter.header",
    command: "editHeader",
    ribbonSize: "large",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-footer-edit",
    testId: "editor-toolbar-footer-edit",
    iconName: "pageFooter",
    labelKey: "headerFooter.footer",
    tooltipKey: "headerFooter.footer",
    command: "editFooter",
    ribbonSize: "large",
  });
  items.push({
    type: "menu",
    id: "editor-toolbar-page-number-menu",
    testId: "editor-toolbar-page-number-menu",
    iconName: "pageNumber",
    tooltipKey: "headerFooter.pageNumber",
    labelKey: "headerFooter.pageNumber",
    ribbonSize: "large",
    isDisabled: (api) =>
      ![
        "insertPageNumber",
        "insertPageNumberXOfY",
        "placePageNumberTop",
        "placePageNumberBottom",
      ].some((command) => api.commands.state(command).isEnabled),
    content: {
      kind: "items",
      items: [
        {
          type: "button",
          id: "editor-toolbar-insert-page-number-top",
          testId: "editor-toolbar-insert-page-number-top",
          iconName: "pageNumberTop",
          labelKey: "headerFooter.pageNumberTop",
          tooltipKey: "headerFooter.pageNumberTop",
          command: "placePageNumberTop",
          wide: true,
        },
        {
          type: "button",
          id: "editor-toolbar-insert-page-number-bottom",
          testId: "editor-toolbar-insert-page-number-bottom",
          iconName: "pageNumberBottom",
          labelKey: "headerFooter.pageNumberBottom",
          tooltipKey: "headerFooter.pageNumberBottom",
          command: "placePageNumberBottom",
          wide: true,
        },
        {
          type: "button",
          id: "editor-toolbar-insert-page-number",
          testId: "editor-toolbar-insert-page-number",
          iconName: "pageNumber",
          labelKey: "headerFooter.pageNumberCurrent",
          tooltipKey: "headerFooter.pageNumber",
          command: "insertPageNumber",
          wide: true,
        },
        {
          type: "button",
          id: "editor-toolbar-insert-page-number-xofy",
          testId: "editor-toolbar-insert-page-number-xofy",
          iconName: "pageCount",
          labelKey: "headerFooter.pageNumberXOfY",
          tooltipKey: "headerFooter.pageNumberXOfY",
          command: "insertPageNumberXOfY",
          wide: true,
        },
      ],
    },
  });
  items.push({
    type: "button",
    id: "editor-toolbar-exit-header-footer",
    testId: "editor-toolbar-exit-header-footer",
    iconName: "x",
    labelKey: "headerFooter.exit",
    tooltipKey: "headerFooter.exit",
    command: "exitHeaderFooter",
    ribbonSize: "large",
    isVisible: (api) => api.commands.state("exitHeaderFooter").isEnabled,
  });
  items.push({
    type: "button",
    id: "editor-toolbar-image-alt",
    testId: "editor-toolbar-image-alt",
    iconName: "file-text",
    tooltipKey: "toolbar.alt",
    labelKey: "toolbar.alt",
    ribbonSize: "large",
    command: "editImageAlt",
    isVisible: (api) => api.commands.state("editImageAlt").isEnabled,
  });
  items.push({
    type: "button",
    id: "editor-toolbar-image-caption",
    testId: "editor-toolbar-image-caption",
    iconName: "subtitles",
    tooltipKey: "toolbar.imageCaption",
    labelKey: "toolbar.imageCaption",
    ribbonSize: "large",
    command: "insertImageCaption",
    isVisible: (api) => api.commands.state("insertImageCaption").isEnabled,
  });
  items.push({ type: "separator", id: "sep-insert" });

  // --- Image Format (contextual tab): Size group (crop + height/width) ---
  items.push({
    type: "menu",
    id: "editor-toolbar-image-crop",
    testId: "editor-toolbar-image-crop",
    iconName: "crop",
    tooltipKey: "image.crop",
    labelKey: "image.crop",
    ribbonSize: "large",
    isActive: (api) => api.commands.state("imageCrop").isActive,
    panelClass: "oasis-editor-image-crop-panel",
    content: { kind: "custom", render: (api) => ImageCropMenu({ api }) },
  });
  items.push({
    type: "custom",
    id: "editor-toolbar-image-height",
    testId: "editor-toolbar-image-height",
    render: (api) => ImageSizeField({ api, dimension: "height" }),
  });
  items.push({
    type: "custom",
    id: "editor-toolbar-image-width",
    testId: "editor-toolbar-image-width",
    render: (api) => ImageSizeField({ api, dimension: "width" }),
  });

  // --- Image Format (contextual tab): Picture Styles group ---
  items.push({
    type: "pictureBorder",
    id: "editor-toolbar-image-border",
    testId: "editor-toolbar-image-border",
    command: "imageBorder",
    labelKey: "image.border",
    tooltipKey: "image.border",
    ribbonSize: "large",
  });

  // --- SmartArt Design: expose existing native diagram commands in separate
  // contextual galleries. Source-only objects expose only their qualified node editor.
  items.push({
    type: "menu",
    id: "editor-toolbar-smartart-design-nodes",
    testId: "editor-toolbar-smartart-design-nodes",
    tab: "smartArtDesign",
    group: "smartArtGraphic",
    row: 1,
    ribbonSize: "large",
    iconName: "shapes",
    labelKey: "toolbar.smartArt.edit",
    tooltipKey: "toolbar.smartArt.edit",
    isVisible: (api) => api.commands.state("smartArtContext").isEnabled,
    panelClass: "oasis-editor-chart-gallery-panel",
    content: {
      kind: "custom",
      render: (api) => SmartArtGallery({ api, section: "nodes" }),
    },
  });
  items.push({
    type: "menu",
    id: "editor-toolbar-smartart-design-layout",
    testId: "editor-toolbar-smartart-design-layout",
    tab: "smartArtDesign",
    group: "smartArtLayouts",
    row: 1,
    ribbonSize: "large",
    iconName: "layout",
    labelKey: "toolbar.smartArt.layout",
    tooltipKey: "toolbar.smartArt.layout",
    isVisible: (api) =>
      api.commands.state("smartArtContext").isEnabled &&
      api.commands.state("setSmartArtLayout").isEnabled,
    panelClass: "oasis-editor-chart-gallery-panel",
    content: {
      kind: "custom",
      render: (api) => SmartArtGallery({ api, section: "layout" }),
    },
  });
  items.push({
    type: "menu",
    id: "editor-toolbar-smartart-design-colors",
    testId: "editor-toolbar-smartart-design-colors",
    tab: "smartArtDesign",
    group: "smartArtStyles",
    row: 1,
    ribbonSize: "large",
    iconName: "grid",
    labelKey: "toolbar.smartArt.changeColors",
    tooltipKey: "toolbar.smartArt.changeColors",
    isVisible: (api) =>
      api.commands.state("smartArtContext").isEnabled &&
      api.commands.state("setSmartArtPalette").isEnabled,
    panelClass: "oasis-editor-chart-gallery-panel",
    content: {
      kind: "custom",
      render: (api) => SmartArtGallery({ api, section: "colors" }),
    },
  });
  items.push({
    type: "menu",
    id: "editor-toolbar-smartart-design-size",
    testId: "editor-toolbar-smartart-design-size",
    tab: "smartArtDesign",
    group: "size",
    row: 1,
    ribbonSize: "large",
    iconName: "crop",
    labelKey: "toolbar.smartArt.resize",
    tooltipKey: "toolbar.smartArt.resize",
    isVisible: (api) =>
      api.commands.state("smartArtContext").isEnabled &&
      api.commands.state("resizeNativeSmartArt").isEnabled,
    panelClass: "oasis-editor-chart-gallery-panel",
    content: {
      kind: "custom",
      render: (api) => SmartArtGallery({ api, section: "size" }),
    },
  });

  // --- Chart Design (contextual tab): Type group ---
  items.push({
    type: "menu",
    id: "editor-toolbar-chart-type",
    testId: "editor-toolbar-chart-type",
    tab: "chartDesign",
    group: "chartType",
    row: 1,
    ribbonSize: "large",
    iconName: "chart-column",
    labelKey: "chart.type",
    tooltipKey: "chart.type",
    isVisible: (api) => api.commands.state("chartContext").isEnabled,
    panelClass: "oasis-editor-chart-type-panel",
    content: { kind: "custom", render: (api) => ChartTypeGallery({ api }) },
  });

  // --- Chart Design (contextual tab): Data group (OX-021 S) ---
  items.push({
    type: "button",
    id: "editor-toolbar-chart-edit-data",
    testId: "editor-toolbar-chart-edit-data",
    tab: "chartDesign",
    group: "chartData",
    row: 1,
    ribbonSize: "large",
    iconName: "table",
    labelKey: "chart.editData",
    tooltipKey: "chart.editData",
    isVisible: (api) => api.commands.state("chartContext").isEnabled,
    command: "openNativeChartData",
  });

  // --- Chart Design (contextual tab): Styles group (OX-021 R) ---
  for (const [id, kind, icon, key, row] of [
    [
      "editor-toolbar-chart-quick-layout",
      "layout",
      "layout",
      "chart.quickLayout",
      1,
    ],
    [
      "editor-toolbar-chart-colors",
      "palette",
      "chart-column",
      "chart.changeColors",
      1,
    ],
    ["editor-toolbar-chart-styles", "style", "grid", "chart.styles", 1],
  ] as const) {
    items.push({
      type: "menu",
      id,
      testId: id,
      tab: "chartDesign",
      group: "chartStyles",
      row,
      ribbonSize: "large",
      iconName: icon,
      labelKey: key,
      tooltipKey: key,
      isVisible: (api) => api.commands.state("chartContext").isEnabled,
      panelClass: "oasis-editor-chart-type-panel",
      content: {
        kind: "custom",
        render: (api) => ChartPresetGallery({ api, kind }),
      },
    });
  }

  // --- Chart Design (contextual tab): Title group ---
  items.push({
    type: "toggle",
    id: "editor-toolbar-chart-title",
    testId: "editor-toolbar-chart-title",
    tab: "chartDesign",
    group: "chartTitle",
    row: 1,
    iconName: "text",
    labelKey: "chart.title",
    tooltipKey: "chart.title",
    isVisible: (api) => api.commands.state("chartContext").isEnabled,
    isActive: (api) => api.commands.state("toggleChartTitle").isActive,
    command: "toggleChartTitle",
  });

  // --- Chart Design (contextual tab): Legend group ---
  items.push({
    type: "toggle",
    id: "editor-toolbar-chart-legend",
    testId: "editor-toolbar-chart-legend",
    tab: "chartDesign",
    group: "chartLegend",
    row: 1,
    iconName: "layout",
    labelKey: "chart.legend",
    tooltipKey: "chart.legend",
    isVisible: (api) => api.commands.state("chartContext").isEnabled,
    isActive: (api) => api.commands.state("toggleChartLegend").isActive,
    command: "toggleChartLegend",
  });

  // --- Chart Design (contextual tab): Axes group ---
  items.push({
    type: "toggle",
    id: "editor-toolbar-chart-axis-category",
    testId: "editor-toolbar-chart-axis-category",
    tab: "chartDesign",
    group: "chartAxes",
    row: 2,
    iconName: "grid",
    labelKey: "chart.axisCategory",
    tooltipKey: "chart.axisCategory",
    isVisible: (api) => api.commands.state("chartContext").isEnabled,
    isActive: (api) => api.commands.state("toggleChartCategoryAxis").isActive,
    command: "toggleChartCategoryAxis",
  });
  items.push({
    type: "toggle",
    id: "editor-toolbar-chart-axis-value",
    testId: "editor-toolbar-chart-axis-value",
    tab: "chartDesign",
    group: "chartAxes",
    row: 2,
    iconName: "type",
    labelKey: "chart.axisValue",
    tooltipKey: "chart.axisValue",
    isVisible: (api) => api.commands.state("chartContext").isEnabled,
    isActive: (api) => api.commands.state("toggleChartValueAxis").isActive,
    command: "toggleChartValueAxis",
  });

  // --- Chart Design (contextual tab): Data Labels group ---
  items.push({
    type: "toggle",
    id: "editor-toolbar-chart-data-labels",
    testId: "editor-toolbar-chart-data-labels",
    tab: "chartDesign",
    group: "chartDataLabels",
    row: 2,
    iconName: "list",
    labelKey: "chart.dataLabels",
    tooltipKey: "chart.dataLabels",
    isVisible: (api) => api.commands.state("chartContext").isEnabled,
    isActive: (api) => api.commands.state("toggleChartDataLabels").isActive,
    command: "toggleChartDataLabels",
  });

  // --- Paragraph ---
  for (const button of ALIGN_BUTTONS) {
    items.push({
      type: "toggle",
      id: button.testId,
      testId: button.testId,
      iconName: button.icon,
      command: button.command,
      tooltipKey: button.tooltipKey,
    });
  }
  for (const button of LIST_BUTTONS) {
    items.push({
      type: "toggle",
      id: button.testId,
      testId: button.testId,
      iconName: button.icon,
      command: button.command,
      tooltipKey: button.tooltipKey,
    });
  }
  items.push({
    type: "button",
    id: "editor-toolbar-list-restart",
    testId: "editor-toolbar-list-restart",
    iconName: "rotate-ccw",
    tooltipKey: "toolbar.restartNumbering",
    command: "restartList",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-list-continue",
    testId: "editor-toolbar-list-continue",
    iconName: "corner-down-right",
    tooltipKey: "toolbar.continueNumbering",
    command: "continueList",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-list-outdent",
    testId: "editor-toolbar-list-outdent",
    iconName: "indent-decrease",
    tooltipKey: "toolbar.decreaseIndent",
    command: "outdent",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-list-indent",
    testId: "editor-toolbar-list-indent",
    iconName: "indent-increase",
    tooltipKey: "toolbar.increaseIndent",
    command: "indent",
  });
  items.push({
    type: "custom",
    id: "editor-toolbar-list-options",
    render: (api) => ListOptionsControl({ api }),
  });
  items.push({
    type: "split",
    id: "editor-toolbar-special-indent",
    testId: "editor-toolbar-special-indent",
    iconName: "specialIndentFirstLine",
    tooltipKey: "toolbar.specialIndent",
    command: { name: "setSpecialIndent", payload: { kind: "firstLine" } },
    isActive: () => false,
    panelClass:
      "oasis-editor-toolbar-dropdown-menu oasis-editor-special-indent-menu",
    menu: {
      kind: "items",
      items: [
        {
          type: "button",
          id: "editor-toolbar-special-indent-none",
          testId: "editor-toolbar-special-indent-none",
          iconName: "minus",
          labelKey: "toolbar.specialIndentNone",
          tooltipKey: "toolbar.specialIndentNone",
          command: { name: "setSpecialIndent", payload: { kind: "none" } },
          wide: true,
        },
        {
          type: "button",
          id: "editor-toolbar-special-indent-first-line",
          testId: "editor-toolbar-special-indent-first-line",
          iconName: "list-collapse",
          labelKey: "toolbar.specialIndentFirstLine",
          tooltipKey: "toolbar.specialIndentFirstLine",
          command: {
            name: "setSpecialIndent",
            payload: { kind: "firstLine" },
          },
          wide: true,
        },
        {
          type: "button",
          id: "editor-toolbar-special-indent-hanging",
          testId: "editor-toolbar-special-indent-hanging",
          iconName: "list-indent-increase",
          labelKey: "toolbar.specialIndentHanging",
          tooltipKey: "toolbar.specialIndentHanging",
          command: { name: "setSpecialIndent", payload: { kind: "hanging" } },
          wide: true,
        },
      ],
    },
  });

  // --- Line spacing ---
  items.push({
    type: "custom",
    id: "editor-toolbar-line-spacing-control",
    render: (api) => LineSpacingButton({ api }),
  });
  items.push({ type: "separator", id: "sep-paragraph" });

  // --- Metrics ---
  items.push({
    type: "custom",
    id: "editor-toolbar-metrics",
    render: (api) => MetricGroup({ api }),
  });
  items.push({ type: "separator", id: "sep-metrics" });

  // --- References: index authoring ---
  items.push({
    type: "menu",
    id: "editor-toolbar-mark-index-entry",
    testId: "editor-toolbar-mark-index-entry",
    tab: "references",
    group: "index",
    row: 1,
    ribbonSize: "large",
    iconName: "markIndexEntryGlyph",
    labelKey: "ribbon.markIndexEntry",
    tooltipKey: "ribbon.markIndexEntry",
    isDisabled: (api) => !api.commands.state("markIndexEntry").isEnabled,
    content: {
      kind: "custom",
      render: (api) => IndexEntryPanel({ api, mode: "mark" }),
    },
  });
  items.push({
    type: "menu",
    id: "editor-toolbar-insert-index",
    testId: "editor-toolbar-insert-index",
    tab: "references",
    group: "index",
    row: 1,
    ribbonSize: "large",
    iconName: "insertIndexGlyph",
    labelKey: "ribbon.insertIndex",
    tooltipKey: "ribbon.insertIndex",
    isDisabled: (api) => !api.commands.state("insertIndex").isEnabled,
    content: {
      kind: "custom",
      render: (api) => IndexEntryPanel({ api, mode: "insert" }),
    },
  });
  items.push({
    type: "button",
    id: "editor-toolbar-update-index",
    testId: "editor-toolbar-update-index",
    tab: "references",
    group: "index",
    row: 1,
    ribbonSize: "large",
    iconName: "updateIndexGlyph",
    labelKey: "ribbon.updateIndex",
    tooltipKey: "ribbon.updateIndex",
    command: "updateIndex",
  });

  // --- References: commands previously available only in the menu ---
  items.push({
    type: "button",
    id: "editor-toolbar-insert-toc",
    testId: "editor-toolbar-insert-toc",
    iconName: "tableOfContents",
    labelKey: "menu.insert.toc",
    tooltipKey: "menu.insert.toc",
    command: "insertTableOfContents",
    ribbonSize: "large",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-update-toc",
    testId: "editor-toolbar-update-toc",
    iconName: "updateTableOfContents",
    labelKey: "ribbon.updateToc",
    tooltipKey: "menu.insert.updateToc",
    command: "updateTableOfContents",
    ribbonSize: "large",
  });

  items.push({
    type: "button",
    id: "editor-toolbar-update-body-fields",
    testId: "editor-toolbar-update-body-fields",
    iconName: "refresh-cw",
    labelKey: "ribbon.updateBodyFields",
    tooltipKey: "menu.tools.updateBodyFields",
    command: "updateBodyFields",
    ribbonSize: "large",
  });

  // --- Extended field families (transversal + TOA/TOF/merge/variables/forms) ---
  const fieldFamilyButtons = [
    {
      id: "show-field-codes",
      label: "ribbon.showFieldCodes",
      command: "toggleFieldCodes",
      icon: "tableOfContents",
    },
    {
      id: "next-field",
      label: "ribbon.nextField",
      command: "nextField",
      icon: "refresh-cw",
    },
    {
      id: "previous-field",
      label: "ribbon.previousField",
      command: "previousField",
      icon: "refresh-cw",
    },
    {
      id: "update-authorities",
      label: "ribbon.updateTableOfAuthorities",
      command: "updateTableOfAuthorities",
      icon: "updateIndexGlyph",
    },
    {
      id: "update-figures",
      label: "ribbon.updateTableOfFigures",
      command: "updateTableOfFigures",
      icon: "updateTableOfContents",
    },
    {
      id: "update-variables",
      label: "ribbon.updateVariableFields",
      command: "updateVariableFields",
      icon: "refresh-cw",
    },
  ] as const;
  for (const [index, button] of fieldFamilyButtons.entries()) {
    items.push({
      type: "button",
      id: `editor-toolbar-${button.id}`,
      testId: `editor-toolbar-${button.id}`,
      tab: "references",
      group: "fields",
      row: index < 3 ? 1 : 2,
      ribbonSize: "normal",
      iconName: button.icon,
      labelKey: button.label,
      tooltipKey: button.label,
      command: button.command,
    });
  }
  const fieldFamilyMenus: ReadonlyArray<{
    id: string;
    mode: FieldFamilyMode;
    label: TranslationKey;
    command: string;
    icon: string;
  }> = [
    {
      id: "insert-field-code",
      mode: "insert-code",
      label: "ribbon.insertFieldCode",
      command: "insertFieldCode",
      icon: "markIndexEntryGlyph",
    },
    {
      id: "edit-field-code",
      mode: "edit-code",
      label: "ribbon.editFieldCode",
      command: "editFieldCodeAtSelection",
      icon: "markIndexEntryGlyph",
    },
    {
      id: "mark-authority",
      mode: "authority",
      label: "ribbon.markAuthorityEntry",
      command: "markAuthorityEntry",
      icon: "markIndexEntryGlyph",
    },
    {
      id: "insert-toa",
      mode: "toa",
      label: "ribbon.insertTableOfAuthorities",
      command: "insertTableOfAuthorities",
      icon: "insertIndexGlyph",
    },
    {
      id: "insert-tof",
      mode: "tof",
      label: "ribbon.insertTableOfFigures",
      command: "insertTableOfFigures",
      icon: "tableOfContents",
    },
    {
      id: "merge-preview",
      mode: "merge-preview",
      label: "ribbon.previewMergeRecord",
      command: "previewMergeRecord",
      icon: "insertIndexGlyph",
    },
    {
      id: "merge-all",
      mode: "merge-all",
      label: "ribbon.mergeToNewDocuments",
      command: "mergeToNewDocuments",
      icon: "insertIndexGlyph",
    },
    {
      id: "form-value",
      mode: "form-value",
      label: "ribbon.setFormFieldValue",
      command: "setFormFieldValue",
      icon: "markIndexEntryGlyph",
    },
  ];
  for (const [index, menu] of fieldFamilyMenus.entries()) {
    items.push({
      type: "menu",
      id: `editor-toolbar-${menu.id}`,
      testId: `editor-toolbar-${menu.id}`,
      tab: "references",
      group: "fields",
      row: index < 2 ? 1 : index < 4 ? 2 : 3,
      ribbonSize: "normal",
      iconName: menu.icon,
      labelKey: menu.label,
      tooltipKey: menu.label,
      isDisabled: (api) => !api.commands.state(menu.command).isEnabled,
      content: {
        kind: "custom",
        render: (api) => FieldFamilyPanel({ api, mode: menu.mode }),
      },
    });
  }

  // OX-012 slice A: typed content-control authoring surface.
  items.push({
    type: "split",
    id: "editor-toolbar-insert-content-control",
    testId: "editor-toolbar-insert-content-control",
    tab: "insert",
    group: "controls",
    row: 2,
    ribbonSize: "normal",
    iconName: "markIndexEntryGlyph",
    labelKey: "ribbon.contentControl",
    tooltipKey: "ribbon.insertContentControl",
    command: "insertContentControl",
    isDisabled: (api) => !api.commands.state("insertContentControl").isEnabled,
    menu: {
      kind: "custom",
      render: (api) => ContentControlPanel({ api }),
    },
  });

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

  // --- View: state follows the editor, regardless of where it was toggled ---
  items.push({
    type: "toggle",
    id: "editor-toolbar-show-margins",
    testId: "editor-toolbar-show-margins",
    iconName: "pageMargins",
    labelKey: "menu.view.margins",
    tooltipKey: "menu.view.margins",
    command: "toggleShowMargins",
  });
  items.push({
    type: "toggle",
    id: "editor-toolbar-show-paragraph-marks",
    testId: "editor-toolbar-show-paragraph-marks",
    iconName: "pilcrow",
    labelKey: "menu.view.paragraphMarks",
    tooltipKey: "menu.view.paragraphMarks",
    command: "toggleShowParagraphMarks",
  });
  items.push({
    type: "toggle",
    id: "editor-toolbar-precise-fonts",
    testId: "editor-toolbar-precise-fonts",
    iconName: "type",
    labelKey: "menu.view.preciseFonts",
    tooltipKey: "menu.view.preciseFonts",
    command: "togglePreciseFonts",
  });
  items.push({
    type: "toggle",
    id: "editor-toolbar-outline-panel",
    testId: "editor-toolbar-outline-panel",
    iconName: "list",
    labelKey: "menu.view.outline",
    tooltipKey: "menu.view.outline",
    command: "toggleOutlinePanel",
  });

  // --- Table Layout (contextual tab) ---
  // First-class ribbon buttons for the existing no-arg table commands. The
  // whole tab is shown only inside a table (see CONTEXTUAL_TABS); each button
  // additionally derives its enabled state from its command.
  for (const spec of TABLE_LAYOUT_BUTTONS) {
    items.push({
      type: "button",
      id: spec.id,
      testId: spec.id,
      iconName: spec.icon,
      command: spec.command,
      tooltipKey: spec.tooltipKey,
      labelKey: spec.labelKey,
      ribbonSize: spec.ribbonSize,
    });
  }

  // --- Table Design (contextual tab) ---
  // Table Style Options mirrors Word's compact two-column checkbox group.
  items.push({
    type: "custom",
    id: "editor-toolbar-tbl-style-options",
    tab: "tableDesign",
    group: "tableStyleOptions",
    row: 1,
    ribbonSize: "large",
    render: (api) => TableStyleOptions({ api }),
  });
  // Borders: shading (a real color picker, not a prompt) + border presets.
  items.push({
    type: "colorPicker",
    id: "editor-toolbar-tbl-shading",
    testId: "editor-toolbar-tbl-shading",
    kind: "shading",
    iconName: "shading",
    command: "tableCellShading",
    defaultValue: "#f1f5f9",
    tooltipKey: "table.cellColor",
    labelKey: "table.cellColor",
    ribbonSize: "large",
  });
  items.push({
    type: "custom",
    id: "editor-toolbar-tbl-borders",
    testId: "editor-toolbar-tbl-borders",
    ribbonSize: "large",
    render: (api) => TableBordersMenu({ api }),
  });
  items.push({
    type: "toggle",
    id: "editor-toolbar-tbl-border-painter",
    testId: "editor-toolbar-tbl-border-painter",
    iconName: "formatPainter",
    command: "toggleTableDrawBorders",
    label: "Pincel de Borda",
    tooltip: "Pincel de Borda",
    ribbonSize: "large",
  });
  // Table Styles: real previews of the document's effective table styles.
  items.push({
    type: "custom",
    id: "editor-toolbar-tbl-style",
    testId: "editor-toolbar-tbl-style",
    tab: "tableDesign",
    group: "tableStyles",
    row: 1,
    ribbonSize: "large",
    render: (api) =>
      TableStyleGallery({
        api,
        styles: documentStyles(api),
        testId: "editor-toolbar-tbl-style",
      }),
  });
  // Cell Size group on the Layout tab: distribute + AutoFit.
  items.push({
    type: "button",
    id: "editor-toolbar-tbl-distribute-rows",
    testId: "editor-toolbar-tbl-distribute-rows",
    iconName: "tableDistributeRows",
    command: "tableDistributeRows",
    tooltipKey: "table.distributeRows",
    labelKey: "table.distributeRows",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-tbl-distribute-cols",
    testId: "editor-toolbar-tbl-distribute-cols",
    iconName: "tableDistributeColumns",
    command: "tableDistributeColumns",
    tooltipKey: "table.distributeColumns",
    labelKey: "table.distributeColumns",
  });
  items.push({
    type: "toggle",
    id: "editor-toolbar-tbl-autofit",
    testId: "editor-toolbar-tbl-autofit",
    iconName: "tableAutoFit",
    command: "tableToggleAutoFit",
    labelKey: "table.autoFit",
    tooltipKey: "table.autoFit",
  });

  // Convert the active table into a run of body paragraphs (Word's "Convert
  // Table to Text"). Placed next to Merge/Split in the Layout merge group.
  items.push({
    type: "button",
    id: "editor-toolbar-tbl-to-text",
    testId: "editor-toolbar-tbl-to-text",
    iconName: "tableToText",
    command: "tableToText",
    labelKey: "table.convertToText",
    tooltipKey: "table.convertToTextTooltip",
  });

  // Convert the selected tab-separated text into a table (Word's "Convert Text
  // to Table"). Placed beside Convert to Text in the Layout merge group.
  items.push({
    type: "button",
    id: "editor-toolbar-tbl-text-to-table",
    testId: "editor-toolbar-tbl-text-to-table",
    iconName: "textToTable",
    command: "textToTable",
    labelKey: "table.convertToTable",
    tooltipKey: "table.convertToTableTooltip",
  });

  // Split the active table into two tables at the caret row (Word's "Split
  // Table"). Placed in the Layout merge group next to Merge/Split.
  items.push({
    type: "button",
    id: "editor-toolbar-tbl-split-table",
    testId: "editor-toolbar-tbl-split-table",
    iconName: "splitTable",
    command: "tableSplitAtRow",
    labelKey: "table.splitTable",
    tooltipKey: "table.splitTableTooltip",
  });

  // Sort the active table's body rows by the caret column (Word's "Sort").
  // Ascending and descending variants sit side-by-side in the Layout sort group.
  items.push({
    type: "button",
    id: "editor-toolbar-tbl-sort-asc",
    testId: "editor-toolbar-tbl-sort-asc",
    iconName: "sortAscending",
    command: "tableSortAscending",
    labelKey: "table.sortAscending",
    tooltipKey: "table.sortAscendingTooltip",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-tbl-sort-desc",
    testId: "editor-toolbar-tbl-sort-desc",
    iconName: "sortDescending",
    command: "tableSortDescending",
    labelKey: "table.sortDescending",
    tooltipKey: "table.sortDescendingTooltip",
  });

  // Delete the active table (Word's "Delete Table"). Placed in the Layout
  // rows/columns group beneath the delete column/row buttons.
  items.push({
    type: "button",
    id: "editor-toolbar-tbl-delete-table",
    testId: "editor-toolbar-tbl-delete-table",
    iconName: "deleteTable",
    command: "tableDelete",
    labelKey: "table.deleteTable",
    tooltipKey: "table.deleteTableTooltip",
  });

  // Repeat the active table's first row as a header on each page (Word's
  // "Repeat Header Rows"). Placed in the Layout merge group.
  items.push({
    type: "toggle",
    id: "editor-toolbar-tbl-repeat-header",
    testId: "editor-toolbar-tbl-repeat-header",
    iconName: "repeatHeaderRow",
    command: "tableRepeatHeaderRows",
    labelKey: "table.repeatHeaderRows",
    tooltipKey: "table.repeatHeaderRowsTooltip",
  });

  // Table Direction (Word's right-to-left table): mirrors the column order.
  items.push({
    type: "toggle",
    id: "editor-toolbar-tbl-direction",
    testId: "editor-toolbar-tbl-direction",
    iconName: "tableDirection",
    command: "tableToggleRtl",
    labelKey: "table.direction",
    tooltipKey: "table.directionTooltip",
  });

  items.push({
    type: "button",
    id: "editor-toolbar-tbl-deleteCells",
    testId: "editor-toolbar-tbl-deleteCells",
    iconName: "table",
    command: "tableDeleteCells",
    labelKey: "table.deleteCells",
    tooltipKey: "table.deleteCellsTooltip",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-tbl-formula",
    testId: "editor-toolbar-tbl-formula",
    iconName: "table",
    command: "tableFormula",
    labelKey: "table.formula",
    tooltipKey: "table.formulaTooltip",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-tbl-selectCell",
    testId: "editor-toolbar-tbl-selectCell",
    iconName: "table",
    command: "tableSelectCell",
    labelKey: "table.selectCell",
    tooltipKey: "table.selectCellTooltip",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-tbl-selectRow",
    testId: "editor-toolbar-tbl-selectRow",
    iconName: "table",
    command: "tableSelectRow",
    labelKey: "table.selectRow",
    tooltipKey: "table.selectRowTooltip",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-tbl-selectColumn",
    testId: "editor-toolbar-tbl-selectColumn",
    iconName: "table",
    command: "tableSelectColumn",
    labelKey: "table.selectColumn",
    tooltipKey: "table.selectColumnTooltip",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-tbl-selectTable",
    testId: "editor-toolbar-tbl-selectTable",
    iconName: "table",
    command: "tableSelectTable",
    labelKey: "table.selectTable",
    tooltipKey: "table.selectTableTooltip",
  });

  // Inline Table Layout size/direction controls (the Table Properties dialog
  // stays available for arbitrary values).
  items.push({
    type: "select",
    id: "editor-toolbar-tbl-row-height",
    testId: "editor-toolbar-tbl-row-height",
    width: "small",
    tooltipKey: "table.rowHeightTooltip",
    placeholder: t("table.ribbonRowHeight"),
    command: "tableSetRowHeight",
    options: () =>
      [18, 24, 36, 48, 72, 108].map((pt) => ({
        value: String(pt),
        label: `${pt} pt`,
      })),
  });
  items.push({
    type: "select",
    id: "editor-toolbar-tbl-column-width",
    testId: "editor-toolbar-tbl-column-width",
    width: "small",
    tooltipKey: "table.columnWidthTooltip",
    placeholder: t("table.ribbonColumnWidth"),
    command: "tableSetColumnWidth",
    options: () =>
      [36, 54, 72, 108, 144, 216].map((pt) => ({
        value: `${pt}pt`,
        label: `${pt} pt`,
      })),
  });
  items.push({
    type: "select",
    id: "editor-toolbar-tbl-text-direction",
    testId: "editor-toolbar-tbl-text-direction",
    width: "small",
    tooltipKey: "table.textDirectionTooltip",
    placeholder: t("table.ribbonTextDirection"),
    command: "tableSetCellTextDirection",
    options: () => [
      { value: "lrTb", label: t("table.textDirection.horizontal") },
      { value: "tbRl", label: t("table.textDirection.rotateRight") },
      { value: "btLr", label: t("table.textDirection.rotateLeft") },
    ],
  });

  items.push({
    type: "select",
    id: "editor-toolbar-tbl-cell-margins",
    testId: "editor-toolbar-tbl-cell-margins",
    width: "small",
    tooltipKey: "table.cellMarginsTooltip",
    placeholder: t("table.ribbonCellMargins"),
    command: "tableSetCellMargins",
    options: () => [
      { value: "narrow", label: t("table.cellMargins.narrow") },
      { value: "normal", label: t("table.cellMargins.normal") },
      { value: "wide", label: t("table.cellMargins.wide") },
    ],
  });
  // Eraser: toggles a mode where a border click merges the neighbouring cells.
  items.push({
    type: "toggle",
    id: "editor-toolbar-tbl-eraser",
    testId: "editor-toolbar-tbl-eraser",
    iconName: "tableEraser",
    command: "tableEraser",
    labelKey: "table.eraser",
    tooltipKey: "table.eraserTooltip",
  });

  // Quick Tables: ready-made calendar / list / matrix tables (Insert tab).
  items.push({
    type: "split",
    command: { name: "insertQuickTable", payload: { kind: "matrix" } },
    id: "editor-toolbar-quick-tables",
    testId: "editor-toolbar-quick-tables",
    iconName: "table",
    labelKey: "table.quick",
    tooltipKey: "table.quickTooltip",
    ribbonSize: "large",
    panelClass: "oasis-editor-quick-tables-panel",
    menu: { kind: "custom", render: (api) => QuickTablesGallery({ api }) },
  });

  // Cell vertical alignment (Word's Align Top / Center / Bottom) on the
  // Layout tab's alignment group. These are payload commands so they are
  // surfaced explicitly rather than through TABLE_LAYOUT_BUTTONS.
  for (const spec of TABLE_VERTICAL_ALIGN_BUTTONS) {
    items.push({
      type: "button",
      id: spec.id,
      testId: spec.id,
      iconName: "tableVerticalAlign",
      command: { name: spec.command, payload: spec.value },
      labelKey: spec.labelKey,
      tooltipKey: spec.labelKey,
    });
  }
  items.push({
    type: "custom",
    id: "editor-toolbar-cell-alignment-matrix",
    testId: "editor-toolbar-cell-alignment-matrix",
    tab: "tableLayout",
    group: "alignment",
    row: 1,
    ribbonSize: "large",
    render: (api) =>
      TableCellAlignmentMatrix({
        api,
        testId: "editor-toolbar-cell-alignment-matrix",
      }),
  });

  // --- Section ---
  items.push({
    type: "custom",
    id: "editor-toolbar-margins",
    ribbonSize: "large",
    render: (api) => MarginsGroup({ api }),
  });
  items.push({
    type: "custom",
    id: "editor-toolbar-section",
    ribbonSize: "large",
    render: (api) => SectionGroup({ api }),
  });

  return withDefaultRibbonPlacement(items);
}
