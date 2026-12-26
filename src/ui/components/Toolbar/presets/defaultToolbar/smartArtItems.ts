import type { ToolbarItem } from "@/ui/components/Toolbar/schema/items.js";
import { SmartArtGallery } from "@/ui/components/Toolbar/SmartArtGallery.js";

export function appendSmartArtItems(items: ToolbarItem[]): void {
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
}
