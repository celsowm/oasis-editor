import type { ToolbarItem } from "@/ui/components/Toolbar/schema/items.js";

export function appendFileItems(items: ToolbarItem[]): void {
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
}
