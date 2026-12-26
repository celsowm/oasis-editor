import { describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { writeFile } from "node:fs/promises";
import { setNativeSmartArtNodeText } from "@/core/commands/nativeSmartArt.js";
import { createEditorStateFromDocument } from "@/core/editorState.js";
import {
  getDocumentParagraphs,
  getParagraphs,
  paragraphOffsetToPosition,
} from "@/core/model.js";
import { getSelectedImportedSmartArtTextNodes } from "@/core/commands/nativeSmartArtSourceText.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import { exportEditorDocumentToPdfBlob } from "@/export/pdf/exportEditorDocumentToPdf.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { attachDocxSourcePackage } from "@/import/docx/opc/sourcePackage.js";
import {
  resolveConvertibleSmartArt,
  resolveSmartArtCachedScene,
} from "@/ooxml/word/nativeSmartArtSource.js";
import { hitTestCachedSmartArtNode } from "@/ooxml/word/smartArtCachedHitTest.js";
import { paintCachedSmartArt } from "@/ui/canvas/canvasNativeSmartArtPainter.js";
import {
  buildGroupedSmartArtFixture,
  grouping,
  GROUPED_SMARTART_CACHE_PATH as CACHE,
} from "../ooxml/smartArtGroupedFixture.js";
import { extractPdfPages } from "../../../../scripts/extract-pdf-lines.mjs";

async function imported(bytes: ArrayBuffer) {
  const doc = await attachDocxSourcePackage(
    await importDocxToEditorDocument(bytes),
    bytes,
  );
  const run = getDocumentParagraphs(doc)
    .flatMap((p) => p.runs)
    .find((r) => r.kind === "opaque" && r.opaque.objectKind === "diagram");
  if (run?.kind !== "opaque" || !doc.sourcePackage)
    throw Error("No imported diagram");
  return { doc, source: doc.sourcePackage, run: run.opaque };
}

async function fixture() {
  const { original, grouped, input, firstShape, outer } =
    await buildGroupedSmartArtFixture();
  if (process.env.OASIS_GROUPED_SMARTART_DOCX_OUTPUT)
    await writeFile(
      process.env.OASIS_GROUPED_SMARTART_DOCX_OUTPUT,
      new Uint8Array(input),
    );
  return {
    ...(await imported(input)),
    baseline: await imported(original),
    grouped,
    input,
    firstShape,
    outer,
  };
}

describe("nested imported SmartArt drawing groups", () => {
  it("composes two native group frames, preserves paint order and renders Canvas and vector PDF", async () => {
    const { doc, source, run, baseline, input } = await fixture();
    const flat = resolveSmartArtCachedScene(baseline.source, baseline.run)!;
    const scene = resolveSmartArtCachedScene(source, run)!;
    expect(scene?.shapes).toHaveLength(7);
    expect(scene.shapes.map((s) => s.modelId)).toEqual(
      flat.shapes.map((s) => s.modelId),
    );
    for (const [i, a] of flat.shapes.entries()) {
      const b = scene.shapes[i]!;
      // Independent oracle: outer x'=25+0.5x, y'=17+0.5y; nesting composes
      // to x'=29+0.75x, y'=19+0.75y. Direct shapes remain unchanged.
      const [scale, dx, dy] =
        i === 0 ? [0.5, 25, 17] : i < 5 ? [0.75, 29, 19] : [1, 0, 0];
      expect(b.logicalId).toBe(a.logicalId);
      expect(b.fill).toBe(a.fill);
      expect(b.stroke).toBe(a.stroke);
      expect(b.lineWidth).toBeCloseTo(a.lineWidth * scale!, 8);
      expect(b.path).toHaveLength(a.path.length);
      for (const [j, segment] of a.path.entries()) {
        const next = b.path[j]!;
        expect(next.type).toBe(segment.type);
        if (segment.type === "close" || next.type === "close") continue;
        expect(next.x).toBeCloseTo(segment.x * scale! + dx!, 7);
        expect(next.y).toBeCloseTo(segment.y * scale! + dy!, 7);
        if (segment.type === "cubic" && next.type === "cubic") {
          expect(next.x1).toBeCloseTo(segment.x1 * scale! + dx!, 7);
          expect(next.y1).toBeCloseTo(segment.y1 * scale! + dy!, 7);
          expect(next.x2).toBeCloseTo(segment.x2 * scale! + dx!, 7);
          expect(next.y2).toBeCloseTo(segment.y2 * scale! + dy!, 7);
        }
      }
      if (a.text) {
        expect(b.text?.box.x).toBeCloseTo(a.text.box.x * scale! + dx!, 7);
        expect(b.text?.box.y).toBeCloseTo(a.text.box.y * scale! + dy!, 7);
        expect(b.text?.box.width).toBeCloseTo(a.text.box.width * scale!, 7);
        expect(b.text?.box.height).toBeCloseTo(a.text.box.height * scale!, 7);
        expect(b.text?.paragraphs[0]?.size).toBeCloseTo(
          a.text.paragraphs[0]!.size * scale!,
          7,
        );
      }
    }
    const root = scene.shapes[3]!;
    const b = root.text!.box;
    const pos = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    expect(
      hitTestCachedSmartArtNode(scene, pos, new Set([root.logicalId])),
    ).toBe(root.logicalId);
    // No grouped source label is eligible for a mutation just because its
    // geometry is now understood.
    const state = createEditorStateFromDocument(doc),
      p = getParagraphs(state)[0]!;
    const selected = {
      ...state,
      selection: {
        anchor: paragraphOffsetToPosition(p, 0),
        focus: paragraphOffsetToPosition(p, 1),
      },
    };
    expect(resolveConvertibleSmartArt(source, run)).toBeUndefined();
    expect(getSelectedImportedSmartArtTextNodes(selected)).toEqual([]);
    expect(
      setNativeSmartArtNodeText(selected, {
        nodeId: root.logicalId,
        text: "Unsafe change",
      }),
    ).toBe(selected);
    const fillText = vi.fn(),
      moveTo = vi.fn();
    const ctx = new Proxy({} as CanvasRenderingContext2D, {
      get: (_t, key) =>
        key === "fillText"
          ? fillText
          : key === "moveTo"
            ? moveTo
            : () => undefined,
      set: () => true,
    });
    paintCachedSmartArt(ctx, scene, 0, 0);
    expect(fillText.mock.calls.map((c) => c[0])).toEqual([
      "Headings",
      "First",
      "Second",
      "Third",
    ]);
    const first = scene.shapes[0]!.path[0]!;
    if (first.type === "close") throw Error("Missing move");
    expect(moveTo.mock.calls[0]).toEqual([first.x, first.y]);
    const pdf = await (await exportEditorDocumentToPdfBlob(doc)).arrayBuffer();
    if (process.env.OASIS_GROUPED_SMARTART_PDF_OUTPUT)
      await writeFile(
        process.env.OASIS_GROUPED_SMARTART_PDF_OUTPUT,
        new Uint8Array(pdf),
      );
    const text = extractPdfPages(Buffer.from(pdf))
      .flatMap((p) => p.lines.map((l) => l.text))
      .join(" ");
    for (const label of ["Headings", "First", "Second", "Third"])
      expect(text).toContain(label);
    const original = await JSZip.loadAsync(input),
      exported = await JSZip.loadAsync(
        await exportEditorDocumentToDocxPreservingSource(doc),
      );
    for (const name of ["data", "layout", "colors", "style", "drawing"]) {
      const path = `word/diagrams/${name}1.xml`;
      expect(await exported.file(path)!.async("string")).toBe(
        await original.file(path)!.async("string"),
      );
    }
  }, 20000);

  it("fails the entire preview closed on invalid, nonuniform, rotated, hidden or excessively deep groups", async () => {
    const { source, run, grouped, firstShape, outer } = await fixture();
    const invalid = [
      grouped.replace(
        '<dsp:grpSpPr><a:xfrm><a:off x="285750"',
        '<dsp:grpSpPr><a:xfrm rot="60000"><a:off x="285750"',
      ),
      grouped.replace(
        '<dsp:grpSpPr><a:xfrm><a:off x="285750"',
        '<dsp:grpSpPr><a:xfrm flipH="1"><a:off x="285750"',
      ),
      grouped.replace(
        '<dsp:cNvPr id="101" name="Group 101"/>',
        '<dsp:cNvPr id="101" name="Group 101" hidden="1"/>',
      ),
      grouped.replace('cx="1524000" cy="857250"', 'cx="1524001" cy="857250"'),
      grouped.replace('<a:chOff x="95250" y="57150"/>', ""),
      grouped.replace(
        "</a:xfrm></dsp:grpSpPr><dsp:sp",
        '</a:xfrm><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill></dsp:grpSpPr><dsp:sp',
      ),
      grouped.replace("</dsp:spTree>", firstShape + "</dsp:spTree>"),
      grouped.replace(
        "</dsp:spTree>",
        Array.from({ length: 257 }, (_, i) =>
          grouping(i + 1000, [0, 0], [1, 1], [0, 0], [1, 1], ""),
        ).join("") + "</dsp:spTree>",
      ),
      grouped.replace(
        '<dsp:grpSpPr><a:xfrm><a:off x="285750"',
        '<dsp:grpSpPr bwMode="black"><a:xfrm><a:off x="285750"',
      ),
      grouped.replace(
        outer,
        Array.from({ length: 17 }, (_, i) => i + 200).reduce(
          (content, id) =>
            grouping(id, [0, 0], [320, 180], [0, 0], [320, 180], content),
          outer,
        ),
      ),
    ];
    for (const xml of invalid) {
      expect(xml).not.toBe(grouped);
      const changed = structuredClone(source);
      changed.parts[CACHE]!.data = xml;
      expect(resolveSmartArtCachedScene(changed, run)).toBeUndefined();
    }
  });
});
