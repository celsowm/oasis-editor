import type { TranslateFn } from "@/i18n/index.js";
import type { ToolbarItem } from "@/ui/components/Toolbar/schema/items.js";
import {
  DesignGallery,
  DesignPageBorderPanel,
} from "@/ui/components/Toolbar/DesignGallery.js";
import { DesignWatermarkPanel } from "@/ui/components/Toolbar/WatermarkGallery.js";

export function appendDesignItems(items: ToolbarItem[], t: TranslateFn): void {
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
}
