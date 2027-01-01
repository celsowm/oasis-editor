import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { DOMParser } from "@xmldom/xmldom";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { parseMathExpression } from "@/import/docx/math.js";
import { serializeMathExpression } from "@/export/docx/text/mathXml.js";
import { layoutMathExpression } from "@/core/math/mathLayout.js";
import { serializeLinearMath } from "@/core/math/linear.js";
import { mathAccessibleText } from "@/core/math/mathEditing.js";
import {
  createEditorDocument,
  createEditorParagraph,
} from "@/core/editorState.js";
import { projectDocumentLayout } from "@/layoutProjection/index.js";
import {
  getDocumentParagraphs,
  type EditorParagraphNode,
} from "@/core/model.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const M = "http://schemas.openxmlformats.org/officeDocument/2006/math";

function parse(xml: string) {
  return parseMathExpression(
    new DOMParser().parseFromString(xml, "text/xml").documentElement!,
  );
}

function fixedAdvance(text: string): number {
  return [...text].length * 10;
}

function glyphOps(layout: ReturnType<typeof layoutMathExpression>) {
  return layout.ops.filter(
    (op): op is Extract<typeof op, { kind: "glyph" }> => op.kind === "glyph",
  );
}

describe("Office Math parity", () => {
  it("imports standalone body and table-cell equations and round-trips them", async () => {
    const zip = new JSZip();
    zip.file(
      "word/document.xml",
      `<w:document xmlns:w="${W}" xmlns:m="${M}"><w:body><w:p><m:oMath><m:r><m:t>x</m:t></m:r></m:oMath></w:p><w:tbl><w:tr><w:tc><w:p><m:oMathPara><m:oMath><m:f><m:num><m:r><m:t>a</m:t></m:r></m:num><m:den><m:r><m:t>b</m:t></m:r></m:den></m:f></m:oMath></m:oMathPara></w:p></w:tc></w:tr></w:tbl><w:sectPr/></w:body></w:document>`,
    );
    const document = await importDocxToEditorDocument(
      await zip.generateAsync({ type: "arraybuffer" }),
    );
    const paragraphs = getDocumentParagraphs(document);
    expect(paragraphs.some((p) => p.runs.some((r) => r.kind === "math" && !r.math.display))).toBe(true);
    expect(paragraphs.some((p) => p.runs.some((r) => r.kind === "math" && r.math.display))).toBe(true);
    const exported = await exportEditorDocumentToDocx(document);
    const reopenedZip = await JSZip.loadAsync(exported);
    const xml = (await reopenedZip.file("word/document.xml")?.async("string")) ?? "";
    expect(xml).toContain("<m:oMath");
    expect(xml).toMatch(/<m:oMathPara\b/);
    const reopened = await importDocxToEditorDocument(exported);
    expect(
      getDocumentParagraphs(reopened).filter((p) =>
        p.runs.some((r) => r.kind === "math"),
      ).length,
    ).toBe(2);
  });

  it("round-trips math run literal, break, alignment, script and word formatting", () => {
    const xml = `<m:oMath xmlns:m="${M}" xmlns:w="${W}"><m:r><m:rPr><m:lit/><m:nor/><m:scr m:val="fraktur"/><m:sty m:val="bi"/><m:brk m:val="2"/></m:rPr><w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/><w:sz w:val="28"/><w:color w:val="FF0000"/></w:rPr><m:t>R</m:t></m:r></m:oMath>`;
    const expression = parse(xml);
    const run = expression.children[0]!;
    expect(run).toMatchObject({
      kind: "text",
      value: "R",
      style: {
        literal: true,
        normalText: true,
        script: "fraktur",
        bold: true,
        italic: true,
        breakBefore: true,
        alignAt: 2,
        fontFamily: "Cambria Math",
        fontSize: 18.6667,
        color: "#FF0000",
      },
    });
    const out = serializeMathExpression(expression);
    expect(out).toContain("<m:lit/>");
    expect(out).toContain("<m:nor/>");
    expect(out).toContain('m:scr m:val="fraktur"');
    expect(out).toContain('<m:brk m:alnAt="2"/>');
    expect(out).toContain('w:ascii="Cambria Math"');
    expect(out).toContain('<w:sz w:val="28"/>');
    expect(out).toContain('<w:color w:val="FF0000"/>');
    const reopened = parse(out);
    expect(reopened.children[0]).toMatchObject({
      kind: "text",
      style: {
        literal: true,
        normalText: true,
        script: "fraktur",
        breakBefore: true,
        alignAt: 2,
        color: "#FF0000",
      },
    });
    const layout = layoutMathExpression(expression, { fontSize: 20 });
    expect(glyphOps(layout)[0]!.style?.color).toBe("#FF0000");
  });

  it("preserves manual breaks in each equation of an OMML display", () => {
    const expression = parse(
      `<m:oMathPara xmlns:m="${M}"><m:oMath><m:r><m:t>a=b</m:t></m:r><m:r><m:rPr><m:brk m:alnAt="1"/></m:rPr><m:t>+c</m:t></m:r></m:oMath><m:oMath><m:r><m:t>x</m:t></m:r><m:r><m:rPr><m:brk/></m:rPr><m:t>y</m:t></m:r></m:oMath></m:oMathPara>`,
    );
    const xml = serializeMathExpression(expression);
    expect(xml).toContain('<m:brk m:alnAt="1"/>');
    expect(xml).toContain("<m:brk/>");
    const layout = layoutMathExpression(parse(xml), {
      fontSize: 20,
      advanceWidth: fixedAdvance,
      mathSettings: { wrapIndent: 0 },
    });
    const glyphs = glyphOps(layout);
    expect(glyphs[3]).toMatchObject({ text: "+", x: 10, baseline: 25 });
    expect(glyphs[5]!.baseline).toBeGreaterThan(glyphs[4]!.baseline);
    expect(glyphs[6]!.baseline).toBeGreaterThan(glyphs[5]!.baseline);
  });

  it("clamps delimiter growth to minSize/maxSize and keeps options round-trippable", () => {
    const expression = parse(
      `<m:oMath xmlns:m="${M}"><m:d><m:dPr><m:begChr m:val="["/><m:endChr m:val="]"/><m:minSz m:val="30"/><m:maxSz m:val="40"/><m:loc m:val="center"/><m:align m:val="center"/></m:dPr><m:e><m:f><m:num><m:r><m:t>a</m:t></m:r></m:num><m:den><m:r><m:t>b</m:t></m:r></m:den></m:f></m:e></m:d></m:oMath>`,
    );
    expect(expression.children[0]).toMatchObject({
      kind: "delimiter",
      minSize: 30,
      maxSize: 40,
      location: "center",
      alignment: "center",
    });
    const layout = layoutMathExpression(expression, {
      fontSize: 20,
      advanceWidth: fixedAdvance,
    });
    expect(layout.width).toBeGreaterThan(0);
    const out = serializeMathExpression(expression);
    expect(out).toContain("<m:d>");
    expect(out).toContain('<m:begChr m:val="["/>');
  });

  it("lays out accents and underbars and defaults integral limits to the side", () => {
    const accent = parse(
      `<m:oMath xmlns:m="${M}"><m:acc><m:accPr><m:chr m:val="^"/></m:accPr><m:e><m:r><m:t>x</m:t></m:r></m:e></m:acc><m:bar><m:barPr><m:pos m:val="bot"/></m:barPr><m:e><m:r><m:t>y</m:t></m:r></m:e></m:bar></m:oMath>`,
    );
    const accentLayout = layoutMathExpression(accent, {
      fontSize: 20,
      advanceWidth: fixedAdvance,
    });
    expect(glyphOps(accentLayout).some((op) => op.text === "^")).toBe(true);
    expect(accentLayout.ops.some((op) => op.kind === "rule")).toBe(true);

    const integral = parse(
      `<m:oMath xmlns:m="${M}"><m:nary><m:naryPr><m:chr m:val="∫"/></m:naryPr><m:sub><m:r><m:t>0</m:t></m:r></m:sub><m:sup><m:r><m:t>1</m:t></m:r></m:sup><m:e><m:r><m:t>f</m:t></m:r></m:e></m:nary></m:oMath>`,
    );
    const layout = layoutMathExpression(integral, {
      fontSize: 20,
      advanceWidth: fixedAdvance,
    });
    const op = glyphOps(layout).find((glyph) => glyph.text === "∫")!;
    const body = glyphOps(layout).find((glyph) => glyph.text === "f")!;
    expect(body.x).toBeGreaterThan(op.x);
    const sum = parse(
      `<m:oMath xmlns:m="${M}"><m:nary><m:naryPr><m:chr m:val="∑"/></m:naryPr><m:sub><m:r><m:t>i</m:t></m:r></m:sub><m:sup><m:r><m:t>n</m:t></m:r></m:sup><m:e><m:r><m:t>x</m:t></m:r></m:e></m:nary></m:oMath>`,
    );
    const sumLayout = layoutMathExpression(sum, {
      fontSize: 20,
      advanceWidth: fixedAdvance,
    });
    const sumGlyph = glyphOps(sumLayout).find((glyph) => glyph.text === "∑")!;
    const limitN = glyphOps(sumLayout).find((glyph) => glyph.text === "n")!;
    expect(limitN.baseline).toBeLessThan(sumGlyph.baseline);
  });

  it("parses and lays out schema matrix properties and column justifications", () => {
    const expression = parse(
      `<m:oMath xmlns:m="${M}"><m:m><m:mPr><m:baseJc m:val="top"/><m:plcHide m:val="1"/><m:rSpRule m:val="3"/><m:cGpRule m:val="2"/><m:rSp m:val="120"/><m:cSp m:val="240"/><m:mcs><m:mc><m:mcPr><m:count m:val="2"/><m:mcJc m:val="right"/></m:mcPr></m:mc></m:mcs></m:mPr><m:mr><m:e><m:r><m:t>a</m:t></m:r></m:e><m:e><m:r><m:t>b</m:t></m:r></m:e></m:mr><m:mr><m:e><m:r><m:t>ccc</m:t></m:r></m:e><m:e><m:r><m:t>d</m:t></m:r></m:e></m:mr></m:m></m:oMath>`,
    );
    expect(expression.children[0]).toMatchObject({
      kind: "matrix",
      baseJustification: "top",
      hidePlaceholders: true,
      rowSpacingRule: "3",
      columnGapRule: "2",
      rowGap: 120,
      columnGap: 240,
      columnJustifications: ["right", "right"],
    });
    const layout = layoutMathExpression(expression, {
      fontSize: 20,
      advanceWidth: fixedAdvance,
    });
    const glyphs = glyphOps(layout);
    const b = glyphs.find((op) => op.text === "b")!;
    const d = glyphs.find((op) => op.text === "d")!;
    // Right-justified cells end at the same column edge.
    expect(b.x + 10).toBeCloseTo(d.x + 10);
    const out = serializeMathExpression(expression);
    expect(out).toContain('<m:baseJc m:val="top"/>');
    expect(out).toContain('<m:plcHide m:val="1"/>');
    expect(out).toContain('<m:count m:val="2"/>');
    expect(out).toContain('<m:mcJc m:val="right"/>');
    expect(out).toContain('<m:rSp m:val="120"/>');
    expect(out).toContain('<m:cSp m:val="240"/>');
  });

  it("round-trips equation array properties and custom equation numbers", () => {
    const expression = parse(
      `<m:oMath xmlns:m="${M}"><m:eqArr><m:eqArrPr><m:baseJc m:val="top"/><m:maxDist m:val="1"/><m:objDist m:val="30"/><m:rSpRule m:val="2"/><m:rSp m:val="480"/></m:eqArrPr><m:e><m:r><m:t>x</m:t></m:r></m:e><m:e><m:r><m:t>y</m:t></m:r><m:r><m:t>#</m:t></m:r><m:r><m:t>(A)</m:t></m:r></m:e></m:eqArr></m:oMath>`,
    );
    expect(expression.children[0]).toMatchObject({
      kind: "equationArray",
      baseJustification: "top",
      objectDistance: 30,
      maxDistanceRule: "2",
      maxDistance: 480,
      numbered: true,
      equationNumber: "(A)",
    });
    const layout = layoutMathExpression(expression, {
      fontSize: 20,
      advanceWidth: fixedAdvance,
    });
    expect(glyphOps(layout).some((op) => op.text === "(A)")).toBe(true);
    const out = serializeMathExpression(expression);
    expect(out).toContain('<m:baseJc m:val="top"/>');
    expect(out).toContain('<m:objDist m:val="30"/>');
    expect(out).toContain('<m:rSpRule m:val="2"/>');
    expect(out).toContain("(A)");
    const reopened = parse(out);
    expect(reopened.children[0]).toMatchObject({
      kind: "equationArray",
      equationNumber: "(A)",
      numbered: true,
    });
  });

  it("supports structured functions, phantom zero dimensions and border diagonals", () => {
    const expression = parse(
      `<m:oMath xmlns:m="${M}"><m:func><m:funcPr/><m:fName><m:r><m:t>sin</m:t></m:r></m:fName><m:e><m:r><m:t>x</m:t></m:r></m:e></m:func><m:phant><m:phantPr><m:show m:val="0"/><m:zeroWid m:val="1"/><m:zeroAsc m:val="1"/><m:zeroDesc m:val="1"/></m:phantPr><m:e><m:r><m:t>h</m:t></m:r></m:e></m:phant><m:borderBox><m:borderBoxPr><m:strikeBLTR m:val="1"/><m:strikeTLBR m:val="1"/></m:borderBoxPr><m:e><m:r><m:t>z</m:t></m:r></m:e></m:borderBox></m:oMath>`,
    );
    expect(expression.children[0]).toMatchObject({
      kind: "function",
      name: [{ kind: "text", value: "sin" }],
      argument: [{ kind: "text", value: "x" }],
    });
    const out = serializeMathExpression(expression);
    expect(out).toContain("<m:func>");
    expect(out).toContain("<m:fName>");
    expect(out).toContain("<m:phant>");
    expect(out).toContain('<m:strikeBLTR m:val="1"/>');
    const layout = layoutMathExpression(expression, {
      fontSize: 20,
      advanceWidth: fixedAdvance,
    });
    expect(layout.ops.some((op) => op.kind === "line")).toBe(true);
    expect(serializeLinearMath(expression)).toContain("sin(x)");
    expect(mathAccessibleText(expression)).toContain("function sin of x");
  });

  it("applies display alignment and round-trips multiple display equations", () => {
    const left = parse(
      `<m:oMathPara xmlns:m="${M}"><m:oMathParaPr><m:jc m:val="left"/></m:oMathParaPr><m:oMath><m:r><m:t>x</m:t></m:r></m:oMath></m:oMathPara>`,
    );
    const paragraph = createEditorParagraph("");
    paragraph.runs = [
      { id: "math", kind: "math", text: "\uFFFC", math: left },
    ];
    const layout = projectDocumentLayout(
      createEditorDocument([paragraph]),
    ).pages[0]!.blocks[0]!.layout!;
    expect(layout.lines[0]!.slots[0]!.left).toBeLessThan(50);

    const multi = parse(
      `<m:oMathPara xmlns:m="${M}"><m:oMathParaPr><m:jc m:val="right"/></m:oMathParaPr><m:oMath><m:r><m:t>a</m:t></m:r></m:oMath><m:oMath><m:r><m:t>b</m:t></m:r></m:oMath></m:oMathPara>`,
    );
    expect(multi.equations).toHaveLength(2);
    expect(multi.displayAlignment).toBe("right");
    const out = serializeMathExpression(multi);
    expect(out.match(/<m:oMath /g)).toHaveLength(2);
    const reopened = parse(out);
    expect(reopened.equations).toHaveLength(2);
    const multiLayout = layoutMathExpression(multi, { fontSize: 20 });
    expect(multiLayout.height).toBeGreaterThan(20);
  });
});
