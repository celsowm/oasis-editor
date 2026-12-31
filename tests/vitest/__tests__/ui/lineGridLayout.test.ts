import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorTable,
  createEditorTableCell,
  createEditorTableRow,
} from "@/core/editorState.js";
import { projectDocumentLayout } from "@/layoutProjection/index.js";
import {
  getDocumentSections,
  type EditorParagraphStyle,
} from "@/core/model.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { projectParagraphLayout } from "@/layoutProjection/paragraphPagination.js";
import { resolveFragmentSlots } from "@/export/pdf/draw/fragmentGeometry.js";

function measure(text: string, style: EditorParagraphStyle, width = 200) {
  const paragraph = createEditorParagraphFromRuns(
    Array.from(text, (char) => ({
      text: char,
      styles: { fontSize: 16, fontFamily: "Courier New" },
    })),
  );
  paragraph.style = style;
  return projectParagraphLayout(
    paragraph,
    undefined,
    undefined,
    undefined,
    width,
  ).lines;
}

function layoutHeight(style: EditorParagraphStyle): number {
  const paragraph = createEditorParagraphFromRuns([{ text: "grid line" }]);
  paragraph.style = { spacingBefore: 0, spacingAfter: 0, ...style };
  const layout = projectDocumentLayout(createEditorDocument([paragraph]));
  const block = layout.pages[0]!.blocks[0]!;
  return block.layout!.lines.reduce((sum, line) => sum + line.height, 0);
}

describe("line grid layout", () => {
  it.each(["linesAndChars", "snapToChars"])(
    "snaps characters and adjusts the right margin for %s across a DOCX round trip",
    async (type) => {
      const paragraph = createEditorParagraphFromRuns([
        { text: "漢A", styles: { fontSize: 16 } },
      ]);
      paragraph.style = { autoSpaceDE: false };
      const document = createEditorDocument([paragraph]);
      const section = getDocumentSections(document)[0]!;
      document.sections = [
        { ...section, lineGrid: { type, pitch: 40, charSpace: 16384 } },
      ];
      const reopened = await importDocxToEditorDocument(
        await exportEditorDocumentToDocx(document),
      );
      expect(reopened.sections![0]!.lineGrid).toEqual(
        document.sections[0]!.lineGrid,
      );
      for (const current of [document, reopened]) {
        const line =
          projectDocumentLayout(current).pages[0]!.blocks[0]!.layout!.lines[0]!;
        const pitch = line.slots[1]!.left - line.slots[0]!.left;
        expect(pitch).toBeCloseTo(20);
        expect(line.availableWidth! / pitch).toBeCloseTo(
          Math.floor(624 / pitch),
        );
        const latinWidth = line.slots[2]!.left - line.slots[1]!.left;
        if (type === "snapToChars") expect(latinWidth).toBeCloseTo(pitch);
        else expect(latinWidth).toBeLessThan(pitch);
        expect(
          resolveFragmentSlots(line, line.fragments[0]!)[0]!.left,
        ).toBeCloseTo(line.slots[0]!.left + line.slots[0]!.glyphOffset!);
      }
    },
  );

  it("keeps the full width when the paragraph disables right-indent adjustment", () => {
    const grid = { lineGridType: "snapToChars" } as const;
    expect(measure("ABC", grid, 100)[0]!.availableWidth).toBeCloseTo(88);
    expect(
      measure("ABC", { ...grid, adjustRightInd: false }, 100)[0]!
        .availableWidth,
    ).toBe(100);
  });

  it("spaces Latin and digit boundaries independently across runs and omits gaps at wraps", () => {
    const text = "漢A漢1漢";
    const natural = measure(text, {
      autoSpaceDE: false,
      autoSpaceDN: false,
    })[0]!;
    const letters = measure(text, { autoSpaceDN: false })[0]!;
    const digits = measure(text, { autoSpaceDE: false })[0]!;
    expect(letters.slots[1]!.left - natural.slots[1]!.left).toBeCloseTo(4);
    expect(letters.slots[2]!.left - natural.slots[2]!.left).toBeCloseTo(8.8);
    expect(digits.slots[2]!.left).toBeCloseTo(natural.slots[2]!.left);
    expect(digits.slots[4]!.left - natural.slots[4]!.left).toBeCloseTo(8.8);
    const wrapped = measure("漢A", {}, natural.slots[1]!.left);
    expect(wrapped).toHaveLength(2);
    expect(wrapped[0]!.slots[1]!.left).toBeCloseTo(natural.slots[1]!.left);
  });

  it("keeps opening and closing punctuation with their text unless kinsoku is disabled", () => {
    for (const text of ["漢字、", "漢「字"]) {
      expect(measure(text, { overflowPunct: false }, 20)[0]!.endOffset).toBe(1);
      expect(
        measure(text, { kinsoku: false, overflowPunct: false }, 20)[0]!
          .endOffset,
      ).toBe(2);
    }
  });

  it("allows a Latin word to fill the current line when word wrapping is disabled", () => {
    expect(measure("A BC", {}, 30)[0]!.endOffset).toBe(2);
    expect(measure("A BC", { wordWrap: false }, 30)[0]!.endOffset).toBe(3);
  });

  it("distributes the last line and resolves start and end against paragraph direction", () => {
    const line = measure("ABC", { align: "distribute" })[0]!;
    expect(line.slots[1]!.left).toBeCloseTo((200 - 9.6) / 2);
    expect(line.slots[3]!.left).toBeCloseTo(200);
    expect(
      measure("ABC", { align: "start", bidi: true })[0]!.slots[3]!.left,
    ).toBeCloseTo(200);
    expect(
      measure("ABC", { align: "end", bidi: true })[0]!.slots[0]!.left,
    ).toBe(0);
  });

  it.each([true, false])(
    "applies the grid to new table paragraphs according to adjustLineHeightInTable=%s after reopening",
    async (enabled) => {
      const paragraph = createEditorParagraphFromRuns([{ text: "cell" }]);
      paragraph.style = { spacingBefore: 0, spacingAfter: 0 };
      const table = createEditorTable([
        createEditorTableRow([createEditorTableCell([paragraph])]),
      ]);
      const document = createEditorDocument([table]);
      const section = getDocumentSections(document)[0]!;
      document.sections = [
        { ...section, lineGrid: { pitch: 60, type: "lines" } },
      ];
      document.settings = {
        ...document.settings,
        adjustLineHeightInTable: enabled,
      };
      const reopened = await importDocxToEditorDocument(
        await exportEditorDocumentToDocx(document),
      );
      for (const current of [document, reopened]) {
        const row = projectDocumentLayout(current).pages[0]!.blocks[0]!;
        expect(row.estimatedHeight >= 60).toBe(enabled);
      }
    },
  );
  it("rounds an automatic line up to a multiple of the pitch", () => {
    const plain = layoutHeight({});
    const gridded = layoutHeight({ lineGridPitch: 40, lineGridType: "lines" });
    expect(gridded).toBe(Math.ceil(plain / 40) * 40);
    expect(gridded).toBeGreaterThan(plain);
  });

  it("leaves paragraphs that opt out with snapToGrid=false unchanged", () => {
    expect(
      layoutHeight({
        lineGridPitch: 40,
        lineGridType: "lines",
        snapToGrid: false,
      }),
    ).toBe(layoutHeight({}));
  });

  it("applies the section grid to a paragraph that has no pitch of its own", () => {
    const build = (grid: boolean) => {
      const paragraph = createEditorParagraphFromRuns([{ text: "pasted" }]);
      paragraph.style = { spacingBefore: 0, spacingAfter: 0 };
      const document = createEditorDocument([paragraph]);
      const [section] = getDocumentSections(document);
      document.sections = [
        {
          ...section!,
          ...(grid ? { lineGrid: { pitch: 40, type: "lines" } } : {}),
        },
      ];
      const block = projectDocumentLayout(document).pages[0]!.blocks[0]!;
      return block.layout!.lines.reduce((sum, line) => sum + line.height, 0);
    };
    expect(build(true) % 40).toBe(0);
    expect(build(true)).toBeGreaterThan(build(false));
  });
});
