import JSZip from "jszip";
import { describe, expect, it, vi } from "vitest";
import type { EditorDocument } from "@/core/model.js";
import { createEditorStateFromDocument } from "@/core/editorState.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import { projectDocumentLayout } from "@/layoutProjection/documentLayout.js";
import { resolveHorizontalRuleRect } from "@/layoutProjection/horizontalRule.js";
import { drawParagraph } from "@/ui/canvas/canvasParagraphPainter.js";
import { exportEditorDocumentToPdf } from "@/export/pdf/exportEditorDocumentToPdf.js";
import { OasisPdfWriter } from "@/export/pdf/OasisPdfWriter.js";

const RULES = [
  `<w:p><w:r><w:pict><v:rect style="width:0;height:1.5pt" o:hralign="center" o:hrstd="t" o:hr="t" fillcolor="#a0a0a0" stroked="f"/></w:pict></w:r></w:p>`,
  `<w:p><w:r><w:pict><v:rect style="width:0;height:1.5pt" o:hrpct="500" o:hralign="right" o:hr="t" fillcolor="#ff0000"/></w:pict></w:r></w:p>`,
  `<w:p><w:r><w:pict><v:rect style="width:100pt;height:3pt" o:hrpct="0" o:hralign="center" o:hr="t" o:hrnoshade="t" fillcolor="#008080" stroked="f"/></w:pict></w:r></w:p>`,
];

async function buildRuleDocx(includePositioned = false): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
  xmlns:v="urn:schemas-microsoft-com:vml"
  xmlns:o="urn:schemas-microsoft-com:office:office">
  <w:body>
    ${RULES.join("")}
    ${includePositioned ? `<w:p><w:r><w:pict><v:rect style="position:absolute;margin-left:10pt;width:100pt;height:2pt" o:hr="t"/></w:pict></w:r></w:p>` : ""}
    <w:sectPr>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`,
  );
  return zip.generateAsync({ type: "arraybuffer" });
}

function rulesOf(document: EditorDocument) {
  return document.sections!.flatMap((section) =>
    section.blocks.flatMap((block) =>
      block.type === "paragraph"
        ? block.runs.filter((run) => run.kind === "horizontalRule")
        : [],
    ),
  );
}

function recordingContext() {
  const rects: Array<{
    x: number;
    y: number;
    width: number;
    height: number;
    fill: string;
  }> = [];
  let fillStyle = "";
  const ctx = new Proxy({} as CanvasRenderingContext2D, {
    get: (_target, key) => {
      if (key === "fillRect") {
        return (x: number, y: number, width: number, height: number) => {
          rects.push({ x, y, width, height, fill: fillStyle });
        };
      }
      if (key === "measureText") return () => ({ width: 8 });
      if (key === "canvas") return { width: 800, height: 1000 };
      if (key === "fillStyle" || key === "strokeStyle" || key === "font")
        return "";
      return () => undefined;
    },
    set: (_target, key, value) => {
      if (key === "fillStyle") fillStyle = String(value);
      return true;
    },
  });
  return { ctx, rects };
}

describe("VML horizontal rules", () => {
  it("imports o:hr rules with width, alignment, shading and colour", async () => {
    const document = await importDocxToEditorDocument(
      await buildRuleDocx(true),
    );
    const rules = rulesOf(document).map((run) =>
      run.kind === "horizontalRule" ? run.horizontalRule : undefined,
    );
    expect(rules[0]).toEqual({
      width: 0,
      height: 2,
      widthPercent: 100,
      align: "center",
      standard: true,
      color: "#a0a0a0",
    });
    expect(rules[1]).toEqual({
      width: 0,
      height: 2,
      widthPercent: 50,
      align: "right",
      color: "#ff0000",
    });
    expect(rules[2]).toMatchObject({
      height: 4,
      widthPercent: 0,
      align: "center",
      noShade: true,
      color: "#008080",
    });
    expect(rules[2]!.width).toBeCloseTo(133.3333, 3);
    const paragraphs = document.sections![0]!.blocks.filter(
      (block) => block.type === "paragraph",
    );
    const positioned = paragraphs[3]!;
    expect(positioned.type === "paragraph" && positioned.runs[0]!.kind).toBe(
      "opaque",
    );
  });

  it("lays out the rule across its line and paints it in canvas and PDF", async () => {
    const document = await importDocxToEditorDocument(
      await buildRuleDocx(false),
    );
    const state = createEditorStateFromDocument(document);
    const layout = projectDocumentLayout(document);
    const page = layout.pages[0]!;
    const blocks = page.blocks.filter((block) => block.layout);
    const { ctx, rects } = recordingContext();
    for (const block of blocks.slice(0, 3)) {
      if (block.sourceBlock.type !== "paragraph") continue;
      drawParagraph(
        ctx,
        block.sourceBlock,
        block.layout!.lines,
        state,
        0,
        0,
        () => undefined,
        {} as never,
        0,
      );
    }
    expect(rects).toHaveLength(3);
    const firstLine = blocks[0]!.layout!.lines[0]!;
    const firstRule =
      rulesOf(document)[0]!.kind === "horizontalRule"
        ? rulesOf(document)[0]!.horizontalRule
        : undefined;
    const firstSlot = firstLine.slots[0]!;
    const expected = resolveHorizontalRuleRect({
      rule: firstRule!,
      line: firstLine,
      slotLeft: firstSlot.left,
      originX: 0,
      originY: 0,
    });
    expect(rects[0]!.x).toBeCloseTo(expected.left);
    expect(rects[0]!.width).toBeCloseTo(expected.width);
    expect(rects[0]!.width).toBeCloseTo(firstLine.availableWidth!);
    expect(rects[0]!.fill).toBe("#a0a0a0");
    expect(rects[1]!.width).toBeCloseTo(firstLine.availableWidth! / 2);
    expect(rects[2]!.width).toBeCloseTo(133.3333, 3);

    const drawRect = vi.spyOn(OasisPdfWriter.prototype, "drawRect");
    try {
      await exportEditorDocumentToPdf(document);
      const calls = drawRect.mock.calls
        .map(([, options]) => options)
        .filter((options) => options.fill === "#a0a0a0");
      expect(calls).toHaveLength(1);
      expect(calls[0]!.width).toBeGreaterThan(100);
      const red = drawRect.mock.calls
        .map(([, options]) => options)
        .find((options) => options.fill === "#ff0000");
      expect(red).toBeDefined();
      expect(red!.width).toBeCloseTo(calls[0]!.width / 2, 1);
    } finally {
      drawRect.mockRestore();
    }
  });

  it("exports canonical and source-backed rules", async () => {
    const document = await importDocxToEditorDocument(
      await buildRuleDocx(false),
    );
    const canonical = await JSZip.loadAsync(
      await exportEditorDocumentToDocx(document),
    );
    const canonicalXml = await canonical
      .file("word/document.xml")!
      .async("string");
    expect(canonicalXml).toContain('o:hr="t"');
    expect(canonicalXml).toContain('o:hrpct="500"');
    expect(canonicalXml).toContain('o:hralign="right"');
    expect(canonicalXml).toContain('o:hrstd="t"');
    expect(canonicalXml).toContain('o:hrnoshade="t"');
    expect(canonicalXml).toContain('fillcolor="#008080"');
    const reimported = await importDocxToEditorDocument(
      await canonical.generateAsync({ type: "arraybuffer" }),
    );
    expect(
      rulesOf(reimported).map((run) =>
        run.kind === "horizontalRule" ? run.horizontalRule : undefined,
      ),
    ).toEqual(
      rulesOf(document).map((run) =>
        run.kind === "horizontalRule" ? run.horizontalRule : undefined,
      ),
    );

    const preserved = await JSZip.loadAsync(
      await exportEditorDocumentToDocxPreservingSource(document),
    );
    const preservedXml = await preserved
      .file("word/document.xml")!
      .async("string");
    expect(preservedXml).toContain('o:hrpct="500"');
    expect(preservedXml).toContain('fillcolor="#a0a0a0"');
  });
});
