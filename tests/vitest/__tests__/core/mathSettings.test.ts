import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import type { EditorMathExpression, EditorMathNode } from "@/core/model.js";
import { layoutMathExpression } from "@/core/math/mathLayout.js";
import { measureMathExpression } from "@/ui/math/mathPainter.js";
import { composeMeasuredParagraphLines } from "@/ui/textMeasurement/composer.js";
import { buildParagraphFragments } from "@/ui/textMeasurement/tokenizer.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const M = "http://schemas.openxmlformats.org/officeDocument/2006/math";

function text(value: string): EditorMathNode {
  return { kind: "text", value };
}

function displayExpression(nodes: EditorMathNode[]): EditorMathExpression {
  return { version: 1, children: nodes, display: true };
}

async function packageWithMathSettings(): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<w:document xmlns:w="${W}"><w:body><w:p><w:r><w:t>Body</w:t></w:r></w:p><w:sectPr/></w:body></w:document>`,
  );
  zip.file(
    "word/settings.xml",
    `<w:settings xmlns:w="${W}" xmlns:m="${M}"><m:mathPr><m:mathFont m:val="Cambria Math"/><m:brkBin m:val="after"/><m:brkBinSub m:val="-+"/><m:smallFrac m:val="1"/><m:dispDef m:val="1"/><m:lMargin m:val="100"/><m:rMargin m:val="200"/><m:defJc m:val="left"/><m:preSp m:val="40"/><m:postSp m:val="60"/><m:interSp m:val="80"/><m:intraSp m:val="100"/><m:wrapIndent m:val="720"/><m:intLim m:val="undOvr"/><m:naryLim m:val="subSup"/></m:mathPr></w:settings>`,
  );
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("document equation settings (m:mathPr)", () => {
  it("imports and exports document-level mathPr options", async () => {
    const document = await importDocxToEditorDocument(
      await packageWithMathSettings(),
    );
    expect(document.settings?.math).toEqual({
      mathFont: "Cambria Math",
      brkBin: "after",
      brkBinSub: "-+",
      smallFrac: true,
      dispDef: true,
      defJc: "left",
      lMargin: 5,
      rMargin: 10,
      preSp: 2,
      postSp: 3,
      interSp: 4,
      intraSp: 5,
      wrapIndent: 36,
      intLim: "undOvr",
      naryLim: "subSup",
    });
    const exported = await exportEditorDocumentToDocx(document);
    const zip = await JSZip.loadAsync(exported);
    const xml = (await zip.file("word/settings.xml")?.async("string")) ?? "";
    expect(xml).toContain('xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"');
    expect(xml).toContain("<m:mathPr>");
    expect(xml).toContain('<m:brkBin m:val="after"/>');
    expect(xml).toContain('<m:wrapIndent m:val="720"/>');
    const reopened = await importDocxToEditorDocument(exported);
    expect(reopened.settings?.math).toEqual(document.settings?.math);
  });

  it("wraps display equations at binary operators with brkBin, wrapIndent and wrapRight", () => {
    const expression = displayExpression([
      text("a"),
      text("+"),
      text("b"),
      text("+"),
      text("c"),
    ]);
    const single = layoutMathExpression(expression, { fontSize: 20 });
    expect(single.width).toBeGreaterThan(40);

    const before = layoutMathExpression(expression, {
      fontSize: 20,
      maxWidth: 40,
      mathSettings: { brkBin: "before", wrapIndent: 10 },
    });
    expect(before.height).toBeGreaterThan(single.height);
    expect(before.width).toBeLessThanOrEqual(40.01);
    const glyphs = before.ops.filter(
      (op): op is Extract<typeof op, { kind: "glyph" }> => op.kind === "glyph",
    );
    const secondLine = glyphs.filter((glyph) => glyph.baseline > 10);
    expect(secondLine.length).toBeGreaterThan(0);
    expect(Math.min(...secondLine.map((glyph) => glyph.x))).toBeCloseTo(
      (10 * 96) / 72,
      2,
    );

    const right = layoutMathExpression(expression, {
      fontSize: 20,
      maxWidth: 40,
      mathSettings: { brkBin: "before", wrapRight: true },
    });
    expect(right.width).toBeCloseTo(40, 2);
    const rightGlyphs = right.ops.filter(
      (op): op is Extract<typeof op, { kind: "glyph" }> => op.kind === "glyph",
    );
    const rightSecondLine = rightGlyphs.filter((glyph) => glyph.baseline > 10);
    expect(Math.max(...rightSecondLine.map((glyph) => glyph.x))).toBeGreaterThan(
      10,
    );

    const after = layoutMathExpression(expression, {
      fontSize: 20,
      maxWidth: 40,
      mathSettings: { brkBin: "after", wrapIndent: 0 },
    });
    expect(after.height).toBeGreaterThan(single.height);

    const measured = measureMathExpression(expression, 20, {
      maxWidth: 40,
      mathSettings: { brkBin: "before" },
    });
    expect(measured.height).toBeGreaterThan(
      measureMathExpression(expression, 20).height,
    );
    const fonted = layoutMathExpression(expression, {
      fontSize: 20,
      mathSettings: { mathFont: "STIX Two Math" },
    });
    expect(fonted.ops[0]).toMatchObject({
      kind: "glyph",
      style: { fontFamily: "STIX Two Math" },
    });
  });

  it("aligns forced continuations to operators inside the first run", () => {
    const expression = displayExpression([
      text("a+b=c"),
      { kind: "text", value: "+d", style: { breakBefore: true, alignAt: 2 } },
      { kind: "text", value: "e", style: { breakBefore: true } },
    ]);
    const options = {
      fontSize: 20,
      advanceWidth: (value: string) => value.length * 10,
      mathSettings: { wrapIndent: 12 },
    };
    const layout = layoutMathExpression(expression, options);
    const glyphs = layout.ops.filter((op) => op.kind === "glyph");
    expect(glyphs[5]).toMatchObject({ text: "+", x: 30, baseline: 25 });
    expect(glyphs[7]).toMatchObject({ text: "e", x: 16, baseline: 50 });
    expect(layout.width).toBe(50);
    expect(layoutMathExpression({ ...expression, display: false }, options).height).toBe(20);
    const right = layoutMathExpression(expression, {
      ...options,
      maxWidth: 400,
      mathSettings: { wrapRight: true },
    });
    expect(right.width).toBe(50);
    expect(right.ops[7]).toMatchObject({ x: 40 });
  });

  it("repeats the operator only at the actual break and applies brkBinSub", () => {
    const layout = layoutMathExpression(
      displayExpression([
        text("a+b"),
        { kind: "text", value: "-c", style: { breakBefore: true } },
      ]),
      {
        fontSize: 20,
        maxWidth: 400,
        mathSettings: { brkBin: "repeat", brkBinSub: "+-", wrapIndent: 0 },
      },
    );
    expect(layout.ops.filter((op) => op.kind === "glyph").map((op) => op.text))
      .toEqual(["a", "+", "b", "+", "-", "c"]);
    expect(layout.ops[3]).toMatchObject({ baseline: 0 });
    expect(layout.ops[4]).toMatchObject({ baseline: 25, x: 0 });
  });

  it("applies default display justification from mathPr", () => {
    const expression = displayExpression([text("x")]);
    const paragraph = {
      id: "p",
      type: "paragraph" as const,
      runs: [
        {
          id: "r",
          kind: "math" as const,
          text: "\uFFFC",
          math: expression,
        },
      ],
    };
    const fragments = buildParagraphFragments(paragraph);
    const left = composeMeasuredParagraphLines({
      paragraph,
      fragments,
      contentWidth: 200,
      mathSettings: { defJc: "left" },
    });
    expect(left[0]!.slots[0]!.left).toBe(0);
    const centered = composeMeasuredParagraphLines({
      paragraph,
      fragments,
      contentWidth: 200,
    });
    expect(centered[0]!.slots[0]!.left).toBeGreaterThan(0);
  });
});
