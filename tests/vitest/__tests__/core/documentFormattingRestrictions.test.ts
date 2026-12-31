import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import { paragraphOffsetToPosition } from "@/core/model.js";
import { parseSettings } from "@/import/docx/settings.js";
import { setParagraphNamedStyle, setParagraphStyle } from "@/core/commands/block.js";
import {
  setTextStyleValue,
  toggleTextStyle,
} from "@/core/commands/textFormatting.js";

function restrictedState(formatting = true, enforcement = true) {
  const paragraph = createEditorParagraph("Restricted text");
  const document = createEditorDocument([paragraph]);
  document.styles = {
    Normal: {
      id: "Normal",
      name: "Normal",
      type: "paragraph",
      isDefault: true,
    },
    LockedPara: {
      id: "LockedPara",
      name: "Locked Para",
      type: "paragraph",
      locked: true,
      paragraphStyle: { align: "center" },
    },
    AllowedPara: {
      id: "AllowedPara",
      name: "Allowed Para",
      type: "paragraph",
      locked: false,
      paragraphStyle: { align: "right" },
    },
    LockedChar: {
      id: "LockedChar",
      name: "Locked Char",
      type: "character",
      locked: true,
      textStyle: { bold: true },
    },
    AllowedChar: {
      id: "AllowedChar",
      name: "Allowed Char",
      type: "character",
      locked: false,
      textStyle: { italic: true },
    },
  };
  document.settings = {
    documentProtection: {
      enforcement,
      ...(formatting ? { formatting: true } : {}),
      sourceXml: `<w:documentProtection w:formatting="${formatting ? "1" : "0"}" w:enforcement="${enforcement ? "1" : "0"}"/>`,
    },
  };
  const state = createEditorStateFromDocument(document);
  const target = document.sections![0]!.blocks[0] as ReturnType<
    typeof createEditorParagraph
  >;
  return {
    ...state,
    selection: {
      anchor: paragraphOffsetToPosition(target, 0),
      focus: paragraphOffsetToPosition(target, target.runs[0]!.text.length),
    },
  };
}

describe("formatting restrictions (w:locked and w:formatting)", () => {
  it("parses the documentProtection formatting flag", () => {
    const settings = parseSettings(
      `<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:documentProtection w:edit="readOnly" w:formatting="1" w:enforcement="1"/></w:settings>`,
    );
    expect(settings.documentProtection).toMatchObject({
      enforcement: true,
      formatting: true,
    });
    const off = parseSettings(
      `<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:documentProtection w:formatting="0" w:enforcement="1"/></w:settings>`,
    );
    expect(off.documentProtection?.formatting).toBe(false);
  });

  it("blocks direct formatting and locked paragraph/character styles", () => {
    const state = restrictedState();
    expect(setParagraphStyle(state, "align", "center")).toBe(state);
    expect(toggleTextStyle(state, "bold")).toBe(state);
    expect(setTextStyleValue(state, "color", "#FF0000")).toBe(state);
    expect(setParagraphNamedStyle(state, "LockedPara")).toBe(state);
    expect(setTextStyleValue(state, "styleId", "LockedChar")).toBe(state);

    expect(setParagraphNamedStyle(state, "AllowedPara")).not.toBe(state);
    expect(setTextStyleValue(state, "styleId", "AllowedChar")).not.toBe(state);
  });

  it("allows formatting when the restriction is not enforced or disabled", () => {
    const unenforced = restrictedState(true, false);
    expect(setParagraphStyle(unenforced, "align", "center")).not.toBe(
      unenforced,
    );
    expect(setParagraphNamedStyle(unenforced, "LockedPara")).not.toBe(
      unenforced,
    );
    const formattingOff = restrictedState(false, true);
    expect(setParagraphStyle(formattingOff, "align", "center")).not.toBe(
      formattingOff,
    );
  });
});
