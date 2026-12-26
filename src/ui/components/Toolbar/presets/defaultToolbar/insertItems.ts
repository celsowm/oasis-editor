import type { TranslateFn } from "@/i18n/index.js";
import type { ToolbarItem } from "@/ui/components/Toolbar/schema/items.js";
import { ShapeGallery } from "@/ui/components/Toolbar/ShapeGallery.js";
import { SmartArtGallery } from "@/ui/components/Toolbar/SmartArtGallery.js";
import { ChartGallery } from "@/ui/components/Toolbar/ChartGallery.js";
import { SymbolMenu } from "@/ui/components/Toolbar/SymbolMenu.js";
import { mod } from "./optionBuilders.js";

export function appendInsertItems(items: ToolbarItem[], t: TranslateFn): void {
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
}
