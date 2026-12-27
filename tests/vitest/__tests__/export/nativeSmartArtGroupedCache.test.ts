import { describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { writeFile } from "node:fs/promises";
import { inflateSync } from "node:zlib";
import { setNativeSmartArtNodeText } from "@/core/commands/nativeSmartArt.js";
import { createEditorStateFromDocument } from "@/core/editorState.js";
import {
  getDocumentParagraphs,
  getParagraphs,
  paragraphOffsetToPosition,
} from "@/core/model.js";
import {
  getSelectedImportedSmartArtTextNodes,
  resolveSmartArtTextPreviewSource,
} from "@/core/commands/nativeSmartArtSourceText.js";
import { getSelectedSmartArtNodeOrder } from "@/core/commands/nativeSmartArtSelection.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import { exportEditorDocumentToPdfBlob } from "@/export/pdf/exportEditorDocumentToPdf.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { attachDocxSourcePackage } from "@/import/docx/opc/sourcePackage.js";
import {
  resolveConvertibleSmartArt,
  resolveSmartArtCachedScene,
} from "@/ooxml/word/nativeSmartArtSource.js";
import { hitTestCachedSmartArtNode } from "@/ooxml/word/smartArtCachedHitTest.js";
import {
  listSourceSmartArtTextNodes,
  planSourceSmartArtTextEdit,
} from "@/ooxml/word/nativeSmartArtTextEdit.js";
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
    expect(
      getSelectedImportedSmartArtTextNodes(selected).map((n) => n.text),
    ).toEqual(["Headings", "First", "Second", "Third"]);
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

  it("edits nested and top-level grouped labels and synchronizes data and drawing through DOCX roundtrip", async () => {
    const { doc, source, run, input } = await fixture();
    const originalZip = await JSZip.loadAsync(input);
    const dataPath = "word/diagrams/data1.xml";
    const originalData = await originalZip.file(dataPath)!.async("string");
    const originalCache = await originalZip.file(CACHE)!.async("string");
    const paragraph = getDocumentParagraphs(doc).find((p) =>
      p.runs.some(
        (r) => r.kind === "opaque" && r.opaque.objectKind === "diagram",
      ),
    )!;
    const state = createEditorStateFromDocument(doc);
    const selected = {
      ...state,
      selection: {
        anchor: paragraphOffsetToPosition(paragraph, 0),
        focus: paragraphOffsetToPosition(paragraph, 1),
      },
    };
    const nodes = getSelectedImportedSmartArtTextNodes(selected);
    expect(nodes.map((n) => n.text)).toEqual([
      "Headings",
      "First",
      "Second",
      "Third",
    ]);
    expect(getSelectedSmartArtNodeOrder(selected)).toEqual(
      nodes.map((n) => n.id),
    );
    const [headings, , second, third] = nodes;
    const before = resolveSmartArtCachedScene(source, run)!;
    const firstEdit = setNativeSmartArtNodeText(selected, {
      nodeId: headings!.id,
      text: "Raiz & <A>",
    });
    const secondEdit = setNativeSmartArtNodeText(firstEdit, {
      nodeId: second!.id,
      text: "Revisão",
    });
    const edited = setNativeSmartArtNodeText(secondEdit, {
      nodeId: third!.id,
      text: "Fim",
    });
    expect(edited.document.sourcePackage).toBe(source);
    expect(edited.document.nativeSmartArtTextIntent?.edits).toEqual([
      { nodeId: headings!.id, text: "Raiz & <A>" },
      { nodeId: second!.id, text: "Revisão" },
      { nodeId: third!.id, text: "Fim" },
    ]);
    expect(
      getSelectedImportedSmartArtTextNodes(edited).map((n) => n.text),
    ).toEqual(["Raiz & <A>", "First", "Revisão", "Fim"]);

    // Preview derives both changed parts without mutating the original source
    // or the group geometry.
    const preview = resolveSmartArtTextPreviewSource(
      edited.document,
      paragraph.id,
      run,
    );
    const scene = resolveSmartArtCachedScene(preview, run)!;
    expect(scene.shapes.map((s) => s.text?.paragraphs[0]?.text)).toEqual([
      undefined,
      undefined,
      undefined,
      "Raiz & <A>",
      "First",
      "Revisão",
      "Fim",
    ]);
    expect(scene.shapes.map((s) => s.path)).toEqual(
      before.shapes.map((s) => s.path),
    );
    expect(scene.shapes.map((s) => s.text?.box)).toEqual(
      before.shapes.map((s) => s.text?.box),
    );
    const previewPdf = Buffer.from(
      await (
        await exportEditorDocumentToPdfBlob(edited.document)
      ).arrayBuffer(),
    );
    const previewText = extractPdfPages(previewPdf)
      .flatMap((p) => p.lines.map((l) => l.text))
      .join(" ");
    for (const label of ["Raiz & <A>", "Revisão", "Fim"])
      expect(previewText).toContain(label);

    const output = await exportEditorDocumentToDocxPreservingSource(
      edited.document,
    );
    const zip = await JSZip.loadAsync(output);
    let expectedData = originalData,
      expectedCache = originalCache;
    for (const [from, to] of [
      [">Headings<", ">Raiz &amp; &lt;A&gt;<"],
      [">Second<", ">Revisão<"],
      [">Third<", ">Fim<"],
    ] as const) {
      expect(expectedData).toContain(from);
      expect(expectedCache).toContain(from);
      expectedData = expectedData.replace(from, to);
      expectedCache = expectedCache.replace(from, to);
    }
    expect(await zip.file(dataPath)!.async("string")).toBe(expectedData);
    expect(await zip.file(CACHE)!.async("string")).toBe(expectedCache);
    for (const name of ["layout", "colors", "style"]) {
      const path = `word/diagrams/${name}1.xml`;
      expect(await zip.file(path)!.async("string")).toBe(
        await originalZip.file(path)!.async("string"),
      );
    }
    expect(source.parts[dataPath]!.data).toBe(originalData);
    expect(source.parts[CACHE]!.data).toBe(originalCache);

    const reimported = await imported(output);
    const reimportedParagraph = getDocumentParagraphs(reimported.doc).find(
      (p) =>
        p.runs.some(
          (r) => r.kind === "opaque" && r.opaque.objectKind === "diagram",
        ),
    )!;
    const reimportedState = createEditorStateFromDocument(reimported.doc);
    const reimportedSelected = {
      ...reimportedState,
      selection: {
        anchor: paragraphOffsetToPosition(reimportedParagraph, 0),
        focus: paragraphOffsetToPosition(reimportedParagraph, 1),
      },
    };
    expect(
      getSelectedImportedSmartArtTextNodes(reimportedSelected).map(
        (n) => n.text,
      ),
    ).toEqual(["Raiz & <A>", "First", "Revisão", "Fim"]);
    const reimportedScene = resolveSmartArtCachedScene(
      reimported.source,
      reimported.run,
    )!;
    expect(
      reimportedScene.shapes.flatMap(
        (s) => s.text?.paragraphs.map((p) => p.text) ?? [],
      ),
    ).toEqual(["Raiz & <A>", "First", "Revisão", "Fim"]);
    const reimportedPdf = Buffer.from(
      await (await exportEditorDocumentToPdfBlob(reimported.doc)).arrayBuffer(),
    );
    const reimportedText = extractPdfPages(reimportedPdf)
      .flatMap((p) => p.lines.map((l) => l.text))
      .join(" ");
    for (const label of ["Raiz & <A>", "Revisão", "Fim"])
      expect(reimportedText).toContain(label);
  }, 30000);

  it("keeps stale or unsupported grouped caches read-only", async () => {
    const { source, run } = await fixture();
    const first = listSourceSmartArtTextNodes(source, run).find(
      (n) => n.text === "First",
    )!;
    expect(first).toBeTruthy();
    const stale = structuredClone(source);
    stale.parts[CACHE]!.data = stale.parts[CACHE]!.data.replace(
      ">First<",
      ">Changed<",
    );
    expect(
      listSourceSmartArtTextNodes(stale, run).some((n) => n.id === first.id),
    ).toBe(false);
    expect(
      planSourceSmartArtTextEdit(stale, run, [
        { nodeId: first.id, text: "Changed" },
      ]).kind,
    ).toBe("unsupported");
    const hidden = structuredClone(source);
    hidden.parts[CACHE]!.data = hidden.parts[CACHE]!.data.replace(
      '<dsp:cNvPr id="101" name="Group 101"/>',
      '<dsp:cNvPr id="101" name="Group 101" hidden="1"/>',
    );
    expect(listSourceSmartArtTextNodes(hidden, run)).toEqual([]);
    expect(
      planSourceSmartArtTextEdit(hidden, run, [
        { nodeId: first.id, text: "Changed" },
      ]).kind,
    ).toBe("unsupported");
  });

  it("composes reflected and rotated group frames without mirroring glyphs", async () => {
    const { source, run, grouped, input } = await fixture();
    const before = resolveSmartArtCachedScene(source, run)!;
    const xml = grouped.replace(
      '<dsp:grpSpPr><a:xfrm><a:off x="285750"',
      '<dsp:grpSpPr><a:xfrm rot="5400000" flipH="1"><a:off x="285750"',
    );
    const zip = await JSZip.loadAsync(input);
    zip.file(CACHE, xml);
    const changed = await imported(
      await zip.generateAsync({ type: "arraybuffer" }),
    );
    const scene = resolveSmartArtCachedScene(changed.source, changed.run)!;
    expect(scene.shapes).toHaveLength(7);
    // Flip around (110, 65), then rotate clockwise by a quarter turn.
    for (let i = 0; i < 5; i++) {
      const original = before.shapes[i]!;
      const shape = scene.shapes[i]!;
      for (const [j, segment] of original.path.entries()) {
        const transformed = shape.path[j]!;
        if (segment.type === "close" || transformed.type === "close") continue;
        expect(transformed.x).toBeCloseTo(175 - segment.y);
        expect(transformed.y).toBeCloseTo(175 - segment.x);
      }
      if (original.text) {
        expect(shape.text?.rotation).toBe(90);
        const a = original.text.box;
        const b = shape.text!.box;
        expect(b.x + b.width / 2).toBeCloseTo(175 - a.y - a.height / 2);
        expect(b.y + b.height / 2).toBeCloseTo(175 - a.x - a.width / 2);
      }
    }
    expect(scene.shapes.slice(5)).toEqual(before.shapes.slice(5));
    const label = scene.shapes[3]!;
    const frame = label.text!.box;
    const point = {
      x: frame.x + frame.width / 2,
      y: frame.y + frame.height / 2 + frame.width * 0.4,
    };
    const transparent = {
      ...scene,
      shapes: [{ ...label, fill: undefined, stroke: undefined }],
    };
    expect(point.y).toBeGreaterThan(frame.y + frame.height);
    expect(
      hitTestCachedSmartArtNode(transparent, point, new Set([label.logicalId])),
    ).toBe(label.logicalId);
    const rotate = vi.fn();
    const ctx = new Proxy({} as CanvasRenderingContext2D, {
      get: (_t, key) => (key === "rotate" ? rotate : () => undefined),
      set: () => true,
    });
    paintCachedSmartArt(ctx, scene, 0, 0);
    expect(rotate.mock.calls).toEqual([[Math.PI / 2], [Math.PI / 2]]);
    const pdf = await (
      await exportEditorDocumentToPdfBlob(changed.doc)
    ).arrayBuffer();
    const bytes = Buffer.from(pdf);
    const raw = bytes.toString("latin1");
    const stream = raw.match(/\/Contents (\d+) 0 R/)![1];
    const start = raw.indexOf("stream\n", raw.indexOf(`${stream} 0 obj\n`)) + 7;
    const content = inflateSync(
      bytes.subarray(start, raw.indexOf("endstream", start)),
    ).toString();
    expect(content.match(/0 -1 1 0 [^\n]+ cm/g)).toHaveLength(2);
    const exported = await JSZip.loadAsync(
      await exportEditorDocumentToDocxPreservingSource(changed.doc),
    );
    expect(await exported.file(CACHE)!.async("string")).toBe(xml);
  });

  it("scales each group axis independently and composes rotation through a reflected parent", async () => {
    const { source, run, grouped } = await fixture();
    const before = resolveSmartArtCachedScene(source, run)!;
    const changed = structuredClone(source);
    changed.parts[CACHE]!.data = grouped.replace(
      'cx="1524000" cy="857250"',
      'cx="3048000" cy="857250"',
    );
    const stretched = resolveSmartArtCachedScene(changed, run)!;
    const a = before.shapes[3]!.text!.box;
    const b = stretched.shapes[3]!.text!.box;
    expect(b.x).toBeCloseTo(30 + (a.x - 30) * 2);
    expect(b.width).toBeCloseTo(a.width * 2);
    expect(b.height).toBeCloseTo(a.height);
    changed.parts[CACHE]!.data = grouped
      .replace(
        '<dsp:grpSpPr><a:xfrm><a:off x="285750"',
        '<dsp:grpSpPr><a:xfrm flipV="true"><a:off x="285750"',
      )
      .replace(
        '<dsp:grpSpPr><a:xfrm><a:off x="190500"',
        '<dsp:grpSpPr><a:xfrm rot="1800000"><a:off x="190500"',
      );
    const nested = resolveSmartArtCachedScene(changed, run)!;
    expect(nested.shapes[3]!.text?.rotation).toBe(-30);
    expect(nested.shapes[5]).toEqual(before.shapes[5]);
  });

  it("fails the entire preview closed on invalid, hidden or excessively deep groups", async () => {
    const { source, run, grouped, firstShape, outer } = await fixture();
    const invalid = [
      grouped.replace(
        "<dsp:grpSpPr><a:xfrm>",
        '<dsp:grpSpPr><a:xfrm rot="invalid">',
      ),
      grouped.replace(
        "<dsp:grpSpPr><a:xfrm>",
        '<dsp:grpSpPr><a:xfrm flipH="invalid">',
      ),
      grouped.replace(
        '<dsp:cNvPr id="101" name="Group 101"/>',
        '<dsp:cNvPr id="101" name="Group 101" hidden="1"/>',
      ),
      grouped.replace('cx="1524000" cy="857250"', 'cx="0" cy="857250"'),
      grouped
        .replace('cx="1524000" cy="857250"', 'cx="3048000" cy="857250"')
        .replace(
          '<dsp:grpSpPr><a:xfrm><a:off x="190500"',
          '<dsp:grpSpPr><a:xfrm rot="1800000"><a:off x="190500"',
        ),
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
