import type { TranslateFn } from "@/i18n/index.js";
import type { ToolbarItem } from "@/ui/components/Toolbar/schema/items.js";
import { UnderlineControl } from "@/ui/components/Toolbar/controls/UnderlineControl.js";
import { PhoneticGuidePanel } from "@/ui/components/Toolbar/PhoneticGuidePanel.js";
import {
  documentStyles,
  fontFamilyOptions,
  fontSizeOptions,
  mod,
} from "./optionBuilders.js";

export function appendHomeItems(items: ToolbarItem[], t: TranslateFn): void {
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
    id: "editor-toolbar-phonetic-guide",
    testId: "editor-toolbar-phonetic-guide",
    iconName: "languages",
    tooltipKey: "ruby.title",
    content: { kind: "custom", render: (api) => PhoneticGuidePanel({ api }) },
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
}
