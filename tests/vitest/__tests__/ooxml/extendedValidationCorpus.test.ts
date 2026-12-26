import { describe, expect, it } from "vitest";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import JSZip from "jszip";
import { buildDocxFixture } from "./nativeChartWorkbookFixture.js";
import { buildGroupedSmartArtFixture } from "./smartArtGroupedFixture.js";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import {
  paragraphOffsetToPosition,
  getDocumentSections,
  getParagraphText,
  type EditorMathNode,
  type EditorTextRun,
} from "@/core/model.js";
import { refreshIndexConvergently } from "@/core/document/indexRefresh.js";
import {
  editHeaderFooter,
  exitHeaderFooter,
  insertPageNumber,
} from "@/core/commands/headerFooter.js";
import {
  insertMathAtSelection,
  insertTextAtSelection,
} from "@/core/commands/text.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { attachDocxSourcePackage } from "@/import/docx/opc/sourcePackage.js";
import { insertDateField } from "@/core/commands/fieldDate.js";
import {
  createDefaultSmartArtData,
  insertNativeSmartArtAtSelection,
} from "@/core/commands/nativeSmartArt.js";
import {
  moveSmartArtNode,
  promoteSmartArtNode,
} from "@/ooxml/word/smartArtHierarchy.js";
import { SMARTART_PALETTES } from "@/ooxml/word/smartArtPalette.js";
import type { SmartArtPalette } from "@/ooxml/word/smartArtTypes.js";
import { insertNativeChartAtSelection } from "@/core/commands/nativeChart.js";
import {
  insertCommentAtSelection,
  replyToComment,
  replaceCommentBody,
} from "@/core/commands/commentAuthoring.js";

const out = process.env.OOXML_VALIDATION_CORPUS;
const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const M = "http://schemas.openxmlformats.org/officeDocument/2006/math";
describe.skipIf(!out)("OOXML extended characterization corpus", () => {
  it("exports separate feature documents through production paths", async () => {
    const dir = join(out!, "extended");
    await mkdir(dir, { recursive: true });
    async function save(
      name: string,
      doc: Parameters<typeof exportEditorDocumentToDocx>[0],
      part: string,
      marker: string,
    ) {
      const bytes = await exportEditorDocumentToDocx(doc),
        zip = await JSZip.loadAsync(bytes);
      const xml = await zip.file(part)?.async("string");
      expect(xml).toContain(marker);
      await writeFile(join(dir, name), new Uint8Array(bytes));
    }
    const body = () =>
      createEditorStateFromDocument(
        createEditorDocument([createEditorParagraph("Body text")]),
      );
    const date = insertDateField(body(), {
      dateFormat: "yyyy-MM-dd",
      value: new Date(2026, 0, 1, 0, 0, 0),
    });
    await save("date-field.docx", date.document, "word/document.xml", "DATE");
    let header = editHeaderFooter(body(), "header");
    header = insertTextAtSelection(header, "Header");
    header = insertPageNumber(header);
    let footer = editHeaderFooter(exitHeaderFooter(header), "footer");
    footer = insertTextAtSelection(footer, "Footer");
    footer = insertPageNumber(footer);
    await save(
      "header-footer.docx",
      exitHeaderFooter(footer).document,
      "word/header1.xml",
      "Header",
    );
    const image = createEditorParagraphFromRuns([
      {
        text: "\uFFFC",
        image: {
          src: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jC2sAAAAASUVORK5CYII=",
          width: 32,
          height: 32,
        },
      },
    ]);
    await save(
      "image.docx",
      createEditorDocument([image]),
      "word/document.xml",
      "<w:drawing>",
    );
    // OT-07: floating square-wrapped image painting above its anchor
    // paragraph (negative paragraph-relative offset), with enough preceding
    // text to wrap around it but not enough to paginate.
    const upwardAnchor = createEditorParagraphFromRuns([
      {
        text: "\uFFFC",
        image: {
          src: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jC2sAAAAASUVORK5CYII=",
          width: 200,
          height: 120,
          floating: {
            type: "floating" as const,
            wrap: "square" as const,
            positionH: { relativeFrom: "column" as const, offset: 0 },
            positionV: {
              relativeFrom: "paragraph" as const,
              offset: -90 * 9525,
            },
          },
        },
      },
      { text: "anchor text ".repeat(20) },
    ]);
    await save(
      "floating-upward.docx",
      createEditorDocument([
        createEditorParagraph("Alpha ".repeat(60)),
        upwardAnchor,
      ]),
      "word/document.xml",
      "<wp:anchor",
    );
    const p = createEditorParagraph("Please review this clause.");
    const state = createEditorStateFromDocument(createEditorDocument([p]));
    const selected = {
      ...state,
      selection: {
        anchor: paragraphOffsetToPosition(p, 7),
        focus: paragraphOffsetToPosition(p, 13),
      },
    };
    const commented = insertCommentAtSelection(selected, {
      id: "comment:root",
      author: "Reviewer",
      text: "Clarify this clause.",
      date: 1760000000000,
    });
    const threaded = replyToComment(commented, "comment:root", {
      id: "comment:reply",
      author: "Writer",
      text: "Clarified.",
      date: 1760000001000,
    });
    await save(
      "threaded-comments.docx",
      threaded.document,
      "word/comments.xml",
      "Clarify this clause.",
    );
    let richState = replaceCommentBody(threaded, "comment:root", [
      (() => {
        const q = createEditorParagraph("Bold body");
        q.runs[0] = {
          ...q.runs[0]!,
          styles: { ...(q.runs[0]!.styles ?? {}), bold: true },
        };
        return q;
      })(),
      (() => {
        const q = createEditorParagraph("Linked body");
        q.runs[0] = {
          ...q.runs[0]!,
          styles: {
            ...(q.runs[0]!.styles ?? {}),
            link: "https://example.com/oxml",
          },
        };
        return q;
      })(),
    ]);
    richState = {
      ...richState,
      document: {
        ...richState.document,
        commentMetadataParts: {
          people:
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w15:people xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml"/>',
          commentsIds:
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w16cid:commentsIds xmlns:w16cid="http://schemas.microsoft.com/office/word/2016/wordml/cid"/>',
          commentsExtensible:
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w16cex:commentsExtensible xmlns:w16cex="http://schemas.microsoft.com/office/word/2018/wordml/cex"/>',
        },
      },
    };
    await save(
      "rich-comments-modern.docx",
      richState.document,
      "word/comments.xml",
      "<w:b/>",
    );
    async function fromMarkup(content: string, numbering?: string) {
      const z = new JSZip();
      z.file(
        "word/document.xml",
        `<w:document xmlns:w="${W}" xmlns:m="${M}"><w:body>${content}<w:sectPr/></w:body></w:document>`,
      );
      if (numbering) z.file("word/numbering.xml", numbering);
      return importDocxToEditorDocument(
        await z.generateAsync({ type: "arraybuffer" }),
      );
    }
    const math = await fromMarkup(
      "<w:p><m:oMath><m:f><m:num><m:r><m:t>a</m:t></m:r></m:num><m:den><m:r><m:t>b</m:t></m:r></m:den></m:f></m:oMath></w:p>",
    );
    await save("equation.docx", math, "word/document.xml", "<m:f>");
    const run = (
      value: string,
      style?: {
        script?:
          "script" | "fraktur" | "doubleStruck" | "sansSerif" | "monospace";
      },
    ): EditorMathNode => ({ kind: "text", value, ...(style ? { style } : {}) });
    const constructs = await fromMarkup(
      `<w:p><m:oMath>${[
        `<m:r><m:rPr><m:scr m:val="double-struck"/></m:rPr><m:t>R</m:t></m:r>`,
        `<m:f><m:fPr><m:type m:val="bar"/></m:fPr><m:num><m:r><m:t>a</m:t></m:r></m:num><m:den><m:r><m:t>b</m:t></m:r></m:den></m:f>`,
        `<m:rad><m:deg><m:r><m:t>3</m:t></m:r></m:deg><m:e><m:r><m:t>x</m:t></m:r></m:e></m:rad>`,
        `<m:sSubSup><m:e><m:r><m:t>x</m:t></m:r></m:e><m:sub><m:r><m:t>i</m:t></m:r></m:sub><m:sup><m:r><m:t>2</m:t></m:r></m:sup></m:sSubSup>`,
        `<m:sPre><m:sub><m:r><m:t>i</m:t></m:r></m:sub><m:sup><m:r><m:t>n</m:t></m:r></m:sup><m:e><m:r><m:t>x</m:t></m:r></m:e></m:sPre>`,
        `<m:d><m:dPr><m:begChr m:val="("/><m:sepChr m:val=","/><m:endChr m:val=")"/><m:grow m:val="1"/></m:dPr><m:e><m:r><m:t>a</m:t></m:r></m:e><m:e><m:r><m:t>b</m:t></m:r></m:e></m:d>`,
        `<m:acc><m:accPr><m:chr m:val="^"/></m:accPr><m:e><m:r><m:t>x</m:t></m:r></m:e></m:acc>`,
        `<m:groupChr><m:groupChrPr><m:chr m:val="⌒"/><m:pos m:val="top"/></m:groupChrPr><m:e><m:r><m:t>x</m:t></m:r></m:e></m:groupChr>`,
        `<m:bar><m:barPr><m:pos m:val="top"/></m:barPr><m:e><m:r><m:t>y</m:t></m:r></m:e></m:bar>`,
        `<m:nary><m:naryPr><m:chr m:val="∑"/><m:limLoc m:val="undOvr"/><m:grow m:val="1"/></m:naryPr><m:sub><m:r><m:t>i=1</m:t></m:r></m:sub><m:sup><m:r><m:t>n</m:t></m:r></m:sup><m:e><m:r><m:t>i</m:t></m:r></m:e></m:nary>`,
        `<m:limLow><m:e><m:r><m:t>lim</m:t></m:r></m:e><m:lim><m:r><m:t>x</m:t></m:r></m:lim></m:limLow>`,
        `<m:limUpp><m:e><m:r><m:t>sup</m:t></m:r></m:e><m:lim><m:r><m:t>y</m:t></m:r></m:lim></m:limUpp>`,
        `<m:eqArr><m:eqArrPr><m:maxDist m:val="1"/><m:rSp m:val="240"/></m:eqArrPr><m:e><m:r><m:t>a &amp; b</m:t></m:r></m:e><m:e><m:r><m:t>c</m:t></m:r></m:e></m:eqArr>`,
        `<m:m><m:mr><m:e><m:r><m:t>a</m:t></m:r></m:e><m:e><m:r><m:t>b</m:t></m:r></m:e></m:mr><m:mr><m:e><m:r><m:t>c</m:t></m:r></m:e><m:e><m:r><m:t>d</m:t></m:r></m:e></m:mr></m:m>`,
        `<m:borderBox><m:borderBoxPr><m:hideTop m:val="1"/><m:strikeH m:val="1"/></m:borderBoxPr><m:e><m:r><m:t>z</m:t></m:r></m:e></m:borderBox>`,
        `<m:phant><m:phantPr><m:show m:val="1"/><m:zeroWid m:val="1"/></m:phantPr><m:e><m:r><m:t>w</m:t></m:r></m:e></m:phant>`,
        `<m:box><m:e><m:r><m:t>q</m:t></m:r></m:e></m:box>`,
        `<m:func><m:fName><m:r><m:t>sin</m:t></m:r></m:fName><m:e><m:r><m:t>x</m:t></m:r></m:e></m:func>`,
      ].join("")}</m:oMath></w:p>`,
    );
    await save(
      "math-constructs.docx",
      constructs,
      "word/document.xml",
      "<m:sPre>",
    );
    const nested = await fromMarkup(
      `<w:p><m:oMath><m:d><m:dPr><m:begChr m:val="["/><m:endChr m:val="]"/></m:dPr><m:e><m:m><m:mr><m:e><m:f><m:num><m:r><m:t>a</m:t></m:r></m:num><m:den><m:r><m:t>b</m:t></m:r></m:den></m:f></m:e><m:e><m:nary><m:naryPr><m:chr m:val="∫"/><m:limLoc m:val="subSup"/></m:naryPr><m:sub><m:r><m:t>0</m:t></m:r></m:sub><m:sup><m:r><m:t>1</m:t></m:r></m:sup><m:e><m:r><m:t>f</m:t></m:r></m:e></m:nary></m:e></m:mr></m:m></m:e></m:d></m:oMath></w:p>`,
    );
    await save("math-nested.docx", nested, "word/document.xml", "<m:mr>");
    const freshNodes: EditorMathNode[] = [
      run("x", { script: "doubleStruck" }),
      { kind: "fraction", numerator: [run("a")], denominator: [run("b")] },
      { kind: "radical", radicand: [run("x")] },
      { kind: "script", base: [run("x")], superscript: [run("2")] },
      {
        kind: "script",
        base: [run("x")],
        preSubscript: [run("i")],
        preSuperscript: [run("n")],
      },
      {
        kind: "delimiter",
        begin: "(",
        end: ")",
        children: [[run("a")], [run("b")]],
      },
      { kind: "accent", accent: "^", children: [run("x")] },
      { kind: "bar", children: [run("y")], position: "top" },
      {
        kind: "nary",
        operator: "∑",
        subscript: [run("1")],
        superscript: [run("n")],
        children: [run("i")],
      },
      { kind: "limit", operator: "low", base: [run("lim")], limit: [run("x")] },
      { kind: "matrix", rows: [[[run("a")]], [[run("b")]]] },
      {
        kind: "equationArray",
        rows: [[run("a"), run("b")]],
        columnStarts: [[1]],
      },
      { kind: "box", children: [run("z")], border: true },
      { kind: "box", children: [run("w")], hidden: true },
    ];
    const freshState = insertMathAtSelection(
      createEditorStateFromDocument(
        createEditorDocument([createEditorParagraph("")]),
      ),
      { version: 1, children: freshNodes },
    );
    await save(
      "math-fresh.docx",
      freshState.document,
      "word/document.xml",
      "<m:eqArr>",
    );
    // OX-015 slice D: a font-driven equation whose delimiter assembly, accent
    // attachment and fraction geometry come from the bundled OFL MATH table.
    const fontDriven: EditorMathNode[] = [
      { kind: "fraction", numerator: [run("a")], denominator: [run("b")] },
      {
        kind: "delimiter",
        begin: "(",
        end: ")",
        children: [[run("a")], [run("b")]],
      },
      { kind: "accent", accent: "^", children: [run("x")] },
    ];
    const fontDrivenState = insertMathAtSelection(
      createEditorStateFromDocument(
        createEditorDocument([createEditorParagraph("")]),
      ),
      { version: 1, children: fontDriven },
    );
    await save(
      "math-font-driven.docx",
      fontDrivenState.document,
      "word/document.xml",
      "<m:d>",
    );
    const list = await fromMarkup(
      '<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="21"/></w:numPr></w:pPr><w:r><w:t>Item</w:t></w:r></w:p>',
      `<w:numbering xmlns:w="${W}"><w:abstractNum w:abstractNumId="12"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/><w:lvlJc w:val="left"/></w:lvl></w:abstractNum><w:num w:numId="21"><w:abstractNumId w:val="12"/></w:num></w:numbering>`,
    );
    await save("numbering.docx", list, "word/numbering.xml", "<w:numFmt");
    const revision = await fromMarkup(
      '<w:p><w:pPr><w:jc w:val="center"/><w:pPrChange w:id="21" w:author="Reviewer" w:date="2026-02-03T04:05:06Z"><w:pPr><w:keepNext/><w:jc w:val="right"/></w:pPr></w:pPrChange></w:pPr><w:r><w:rPr><w:i/><w:rPrChange w:id="20" w:author="Reviewer" w:date="2026-02-02T03:04:05Z"><w:rPr><w:b/></w:rPr></w:rPrChange></w:rPr><w:t>Revision</w:t></w:r></w:p>',
    );
    await save(
      "property-revisions.docx",
      revision,
      "word/document.xml",
      "<w:pPrChange",
    );
    const field = (
      id: string,
      kind: "begin" | "separate" | "end",
    ): EditorTextRun => ({
      id,
      kind: "fieldChar",
      text: "",
      fieldChar: { kind },
    });
    const code = (id: string, raw: string): EditorTextRun => ({
      id,
      kind: "fieldInstruction",
      text: "",
      fieldInstruction: raw,
    });
    const indexHead = createEditorParagraph("");
    indexHead.runs = [
      field("index-b", "begin"),
      code("index-i", ' INDEX \\z "1046" '),
      field("index-s", "separate"),
    ];
    const indexTail = createEditorParagraph("");
    indexTail.runs = [field("index-e", "end")];
    const indexBody = createEditorParagraph("Texto jurídico");
    const xe = [
      ' XE "Contratos:Licitação" \\b \\i ',
      ' XE "Água" ',
      ' XE "Concurso" \\t "Ver Servidor" ',
    ];
    xe.forEach((raw, i) =>
      indexBody.runs.push(
        field("xe-b" + i, "begin"),
        code("xe-i" + i, raw),
        field("xe-e" + i, "end"),
      ),
    );
    const indexDoc = createEditorDocument([
      createEditorParagraph("Índice"),
      indexHead,
      createEditorParagraph("Antigo, 99"),
      indexTail,
      indexBody,
    ]);
    await save("index-xe-source.docx", indexDoc, "word/document.xml", "INDEX");
    const refreshed = refreshIndexConvergently(
      createEditorStateFromDocument(indexDoc),
    );
    expect(refreshed.status).toBe("updated");
    await save(
      "index-xe-refreshed.docx",
      refreshed.state.document,
      "word/document.xml",
      "Licitação",
    );
    const reopened = await importDocxToEditorDocument(
      await exportEditorDocumentToDocx(refreshed.state.document),
    );
    const paragraphs = getDocumentSections(reopened)[0]!.blocks.filter(
      (b) => b.type === "paragraph",
    );
    expect(paragraphs.map(getParagraphText)).toContain("Licitação, 1");
    expect(
      paragraphs
        .flatMap((p) => p.runs)
        .filter((r) => r.kind === "fieldInstruction")
        .map((r) => r.fieldInstruction.trim()),
    ).toEqual(['INDEX \\z "1046"', ...xe.map((raw) => raw.trim())]);

    // OX-021 Slice J: authored native chart DOCX should pass validation.
    const chartParagraph = createEditorParagraphFromRuns([{ text: "ab" }]);
    const chartDocument = createEditorDocument([chartParagraph]);
    const baseState = createEditorStateFromDocument(chartDocument);
    const caretState = {
      ...baseState,
      selection: {
        anchor: paragraphOffsetToPosition(chartParagraph, 1),
        focus: paragraphOffsetToPosition(chartParagraph, 1),
      },
    };
    const chartState = insertNativeChartAtSelection(caretState, {
      kind: "barChart",
    });
    const authoredBytes = await exportEditorDocumentToDocx(chartState.document);
    await writeFile(
      join(dir, "chart-authored.docx"),
      new Uint8Array(authoredBytes),
    );

    // Native SmartArt parts must be valid at the package and SDK level, not
    // merely individually well-formed DiagramML XML fragments.
    let diagrams = body();
    for (const layout of [
      "orgChart",
      "process",
      "cycle",
      "pyramid",
      "list",
      "hierarchy",
      "matrix",
      "relationship",
    ]) {
      diagrams = insertNativeSmartArtAtSelection(diagrams, { layout });
    }
    await save(
      "smartart-authored.docx",
      diagrams.document,
      "word/document.xml",
      "<dgm:relIds",
    );

    // Named palettes also require valid native data/color/cache parts.
    const colored = createEditorDocument(
      (Object.keys(SMARTART_PALETTES) as SmartArtPalette[]).map((palette) => {
        const data = createDefaultSmartArtData();
        return createEditorParagraphFromRuns([
          {
            text: "\uFFFC",
            nativeSmartArt: { ...data, model: { ...data.model, palette } },
          },
        ]);
      }),
    );
    await save(
      "smartart-palettes.docx",
      colored,
      "word/diagrams/colors2.xml",
      "Oasis teal",
    );

    const hierarchy = createDefaultSmartArtData();
    await save(
      "smartart-reordered.docx",
      createEditorDocument([
        createEditorParagraphFromRuns([
          {
            text: "\uFFFC",
            nativeSmartArt: {
              ...hierarchy,
              model: moveSmartArtNode(
                promoteSmartArtNode(hierarchy.model, "2"),
                "2",
                "up",
              ),
            },
          },
        ]),
      ]),
      "word/diagrams/data1.xml",
      "First",
    );

    // A nested Microsoft diagram-drawing group is part of the actual SDK
    // qualification corpus, not just an ad hoc local fixture.
    const group = await buildGroupedSmartArtFixture();
    expect(group.grouped).toContain("<dsp:grpSp>");
    await writeFile(
      join(dir, "smartart-grouped.docx"),
      new Uint8Array(group.input),
    );

    // OX-021 Slice J: source-backed chart DOCX round trip should pass validation.
    const sourceFixture = await buildDocxFixture({ source: "ref" });
    const importedDoc = await importDocxToEditorDocument(sourceFixture.buffer);
    const attached = await attachDocxSourcePackage(
      importedDoc,
      sourceFixture.buffer,
    );
    const sourceBacked =
      await exportEditorDocumentToDocxPreservingSource(attached);
    await writeFile(
      join(dir, "chart-source-backed.docx"),
      new Uint8Array(sourceBacked),
    );
  }, 30000);
});
