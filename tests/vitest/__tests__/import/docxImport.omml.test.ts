import JSZip from "jszip";
import { DOMParser } from "@xmldom/xmldom";
import { describe, expect, it } from "vitest";
import { parseMathExpression } from "@/import/docx/math.js";
import { serializeMathExpression } from "@/export/docx/text/mathXml.js";
import { parseLinearMath, serializeLinearMath } from "@/core/math/linear.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { getDocumentParagraphs } from "./docxTestHelpers.js";

const MATH_NS = "http://schemas.openxmlformats.org/officeDocument/2006/math";

describe("OMML", () => {
  it("parses and serializes common structures", () => {
    const xml = `<m:oMath xmlns:m="${MATH_NS}"><m:f><m:num><m:r><m:t>a</m:t></m:r></m:num><m:den><m:r><m:t>b</m:t></m:r></m:den></m:f><m:sSup><m:e><m:r><m:t>x</m:t></m:r></m:e><m:sup><m:r><m:t>2</m:t></m:r></m:sup></m:sSup></m:oMath>`;
    const element = new DOMParser().parseFromString(xml, "text/xml").documentElement!;
    const expression = parseMathExpression(element);
    expect(expression.children.map((node) => node.kind)).toEqual(["fraction", "script"]);
    expect(serializeMathExpression(expression)).toContain("<m:f>");
    expect(serializeMathExpression(expression)).toContain("<m:sSup>");
  });

  it("keeps unsupported OMML nodes for round-trip", () => {
    const xml = `<m:oMath xmlns:m="${MATH_NS}"><m:custom future="1"><m:r><m:t>z</m:t></m:r></m:custom></m:oMath>`;
    const expression = parseMathExpression(
      new DOMParser().parseFromString(xml, "text/xml").documentElement!,
    );
    expect(expression.children[0]).toMatchObject({ kind: "raw", fallbackText: "z" });
    expect(serializeMathExpression(expression)).toContain("future=\"1\"");
  });

  it("supports linear fraction, radical and scripts", () => {
    const expression = parseLinearMath("\\frac{a}{\\sqrt{x}}+x^{2}");
    expect(serializeLinearMath(expression)).toBe("\\frac{a}{\\sqrt{x}}+x^{2}");
  });

  it("imports an OMML paragraph as an inline math atom", async () => {
    const zip = new JSZip();
    zip.file(
      "word/document.xml",
      `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="${MATH_NS}"><w:body><w:p><w:r><w:t>A</w:t></w:r><m:oMathPara><m:oMath><m:r><m:t>x</m:t></m:r></m:oMath></m:oMathPara><w:r><w:t>B</w:t></w:r></w:p><w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>`,
    );
    const document = await importDocxToEditorDocument(
      await zip.generateAsync({ type: "arraybuffer" }),
    );
    const runs = getDocumentParagraphs(document)[0]!.runs;
    expect(runs.map((run) => run.kind)).toEqual(["text", "math", "text"]);
    expect(runs[1]).toMatchObject({ kind: "math", text: "\uFFFC" });
  });

  it("parses equation arrays, pre-scripts, bars and n-ary options", () => {
    const xml = `<m:oMath xmlns:m="${MATH_NS}"><m:eqArr><m:eqArrPr><m:baseJc m:val="center"/><m:maxDist m:val="1"/><m:rSp m:val="240"/></m:eqArrPr><m:e><m:r><m:t>a</m:t></m:r></m:e><m:e><m:r><m:t>b</m:t></m:r></m:e></m:eqArr><m:sPre><m:e><m:r><m:t>x</m:t></m:r></m:e><m:sub><m:r><m:t>i</m:t></m:r></m:sub></m:sPre><m:bar><m:barPr><m:pos m:val="bot"/></m:barPr><m:e><m:r><m:t>y</m:t></m:r></m:e></m:bar><m:nary><m:naryPr><m:chr m:val="∫"/><m:limLoc m:val="subSup"/><m:subHide m:val="1"/></m:naryPr><m:sub><m:r><m:t>0</m:t></m:r></m:sub><m:e><m:r><m:t>f</m:t></m:r></m:e></m:nary></m:oMath>`;
    const element = new DOMParser().parseFromString(xml, "text/xml").documentElement!;
    const expression = parseMathExpression(element);
    expect(expression.children.map((node) => node.kind)).toEqual([
      "equationArray",
      "script",
      "bar",
      "nary",
    ]);
    expect(expression.children[0]).toMatchObject({
      justify: true,
      maxDistance: 240,
    });
    expect(expression.children[1]).toMatchObject({
      preSubscript: [{ kind: "text", value: "i" }],
    });
    expect(expression.children[2]).toMatchObject({ position: "bottom" });
    expect(expression.children[3]).toMatchObject({
      operator: "∫",
      limitLocation: "subSup",
      hideSubscript: true,
    });
    const out = serializeMathExpression(expression);
    expect(out).toContain("<m:eqArr>");
    expect(out).toContain("<m:sPre>");
    expect(out).toContain("<m:bar>");
    expect(out).toContain("m:limLoc m:val=\"subSup\"");
  });

  it("preserves border/phantom options and unknown property children", () => {
    const xml = `<m:oMath xmlns:m="${MATH_NS}"><m:borderBox><m:borderBoxPr><m:hideTop m:val="1"/><m:strikeH m:val="1"/><m:customPr m:val="keep"/></m:borderBoxPr><m:e><m:r><m:t>z</m:t></m:r></m:e></m:borderBox><m:phant><m:phantPr><m:show m:val="1"/><m:zeroWid m:val="1"/><m:customPhantom m:val="keep"/></m:phantPr><m:e><m:r><m:t>w</m:t></m:r></m:e></m:phant></m:oMath>`;
    const expression = parseMathExpression(
      new DOMParser().parseFromString(xml, "text/xml").documentElement!,
    );
    expect(expression.children[0]).toMatchObject({
      kind: "box",
      borderSides: { top: false },
      borderStrike: { horizontal: true },
    });
    expect(expression.children[1]).toMatchObject({
      kind: "box",
      hidden: true,
      showPhantom: true,
      phantomZero: { width: true },
    });
    const out = serializeMathExpression(expression);
    expect(out).toContain("customPr");
    expect(out).toContain("customPhantom");
    expect(out).toContain("m:strikeH m:val=\"1\"");
  });

  it("round-trips fraction types and run script styles", () => {
    const xml = `<m:oMath xmlns:m="${MATH_NS}"><m:f><m:fPr><m:type m:val="skw"/></m:fPr><m:num><m:r><m:t>a</m:t></m:r></m:num><m:den><m:r><m:t>b</m:t></m:r></m:den></m:f><m:r><m:rPr><m:sty m:val="bi"/><m:scr m:val="doubleStruck"/><m:unknown m:val="1"/></m:rPr><m:t>R</m:t></m:r></m:oMath>`;
    const expression = parseMathExpression(
      new DOMParser().parseFromString(xml, "text/xml").documentElement!,
    );
    expect(expression.children[0]).toMatchObject({
      kind: "fraction",
      fractionType: "skew",
    });
    expect(expression.children[1]).toMatchObject({
      kind: "text",
      style: { bold: true, italic: true, script: "doubleStruck" },
    });
    const out = serializeMathExpression(expression);
    expect(out).toContain("m:type m:val=\"skw\"");
    expect(out).toContain("m:scr m:val=\"double-struck\"");
    expect(out).toContain("<m:unknown");
  });

  it("round-trips delimiter options", () => {
    const xml = `<m:oMath xmlns:m="${MATH_NS}"><m:d><m:dPr><m:begChr m:val="["/><m:endChr m:val="]"/><m:sepChr m:val="|"/><m:grow m:val="0"/><m:minSz m:val="24"/><m:maxSz m:val="48"/><m:loc m:val="center"/><m:align m:val="center"/></m:dPr><m:e><m:r><m:t>a</m:t></m:r></m:e><m:e><m:r><m:t>b</m:t></m:r></m:e></m:d></m:oMath>`;
    const expression = parseMathExpression(
      new DOMParser().parseFromString(xml, "text/xml").documentElement!,
    );
    expect(expression.children[0]).toMatchObject({
      kind: "delimiter",
      begin: "[",
      end: "]",
      separator: "|",
      grow: false,
      minSize: 24,
      maxSize: 48,
      location: "center",
      alignment: "center",
    });
    const out = serializeMathExpression(expression);
    expect(out).toContain("m:begChr m:val=\"[\"");
    expect(out).toContain("m:sepChr m:val=\"|\"");
    expect(out).toContain("m:grow m:val=\"0\"");
    // Non-schema dPr properties remain in the model but are not emitted.
    expect(out).not.toContain("m:minSz");
  });

  it("round-trips matrix and equation array rows", () => {
    const xml = `<m:oMath xmlns:m="${MATH_NS}"><m:m><m:mPr><m:jc m:val="right"/></m:mPr><m:mr><m:e><m:r><m:t>a</m:t></m:r></m:e><m:e><m:r><m:t>b</m:t></m:r></m:e></m:mr></m:m><m:eqArr><m:eqArrPr><m:maxDist m:val="1"/><m:rSp m:val="480"/></m:eqArrPr><m:e><m:r><m:t>x</m:t></m:r></m:e><m:e><m:r><m:t>y</m:t></m:r></m:e></m:eqArr></m:oMath>`;
    const expression = parseMathExpression(
      new DOMParser().parseFromString(xml, "text/xml").documentElement!,
    );
    expect(expression.children[0]).toMatchObject({
      kind: "matrix",
      alignment: "right",
    });
    expect(expression.children[0]).toMatchObject({
      rows: [[[{ kind: "text", value: "a" }], [{ kind: "text", value: "b" }]]],
    });
    expect(expression.children[1]).toMatchObject({
      kind: "equationArray",
      justify: true,
      maxDistance: 480,
      rows: [[{ kind: "text", value: "x" }], [{ kind: "text", value: "y" }]],
    });
    const out = serializeMathExpression(expression);
    expect(out).toContain("<m:mr>");
    expect(out).toContain("<m:eqArr>");
    expect(out).toContain("m:rSp m:val=\"480\"");
  });

  it("round-trips equation array columns, numbering and math properties", () => {
    const xml = `<m:oMathPara xmlns:m="${MATH_NS}"><m:oMathParaPr><m:jc m:val="centerGroup"/></m:oMathParaPr><m:oMath><m:mathPr><m:mathFont m:val="Cambria Math"/></m:mathPr><m:eqArr><m:eqArrPr><m:defJc m:val="left"/><m:jc m:val="left"/><m:jc m:val="center"/></m:eqArrPr><m:e><m:r><m:t>a</m:t></m:r><m:r><m:t>&amp;</m:t></m:r><m:r><m:t>b</m:t></m:r></m:e><m:e><m:r><m:t>c</m:t></m:r><m:r><m:t>#</m:t></m:r></m:e></m:eqArr></m:oMath></m:oMathPara>`;
    const expression = parseMathExpression(
      new DOMParser().parseFromString(xml, "text/xml").documentElement!,
    );
    expect(expression.display).toBe(true);
    expect(expression.displayAlignment).toBe("centerGroup");
    expect(expression.mathPrXml).toContain("Cambria Math");
    expect(expression.children[0]).toMatchObject({
      kind: "equationArray",
      columnStarts: [[1], []],
      columnJustification: ["left", "center"],
      numbered: true,
    });
    const out = serializeMathExpression(expression);
    expect(out).toContain("<m:oMathParaPr><m:jc m:val=\"centerGroup\"/></m:oMathParaPr>");
    // m:mathPr is document-level in ECMA-376; canonical OMML must not emit it
    // inside m:oMath. The raw value stays in the model for source-backed export.
    expect(out).not.toContain("<m:mathPr");
    expect(out).toContain("&amp;");
    expect(out).toContain("#");
  });

  it("emits schema-required radical degree and complete script wrappers", () => {
    const out = serializeMathExpression({
      version: 1,
      children: [
        { kind: "radical", radicand: [{ kind: "text", value: "x" }] },
        {
          kind: "script",
          base: [{ kind: "text", value: "x" }],
          preSubscript: [{ kind: "text", value: "i" }],
        },
      ],
    });
    expect(out).toContain('<m:degHide m:val="1"/>');
    expect(out).toContain("<m:deg></m:deg>");
    expect(out).not.toContain("<m:sSup>");
    expect(out).toContain("<m:sPre>");
  });
});
