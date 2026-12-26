import type { ToolbarItem } from "@/ui/components/Toolbar/schema/items.js";

export function appendViewItems(items: ToolbarItem[]): void {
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
}
