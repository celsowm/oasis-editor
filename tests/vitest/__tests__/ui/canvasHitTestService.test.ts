import JSZip from "jszip";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { attachDocxSourcePackage } from "@/import/docx/opc/sourcePackage.js";
import { getDocumentParagraphs } from "@/core/model.js";
import { resolveSmartArtCachedScene } from "@/ooxml/word/nativeSmartArtSource.js";
import { createDefaultSmartArtData } from "@/core/commands/nativeSmartArt.js";
import { layoutNativeSmartArt } from "@/ooxml/word/nativeSmartArtLayout.js";
import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import type { CanvasLayoutSnapshot } from "@/ui/canvas/CanvasLayoutSnapshot.js";
import type { EditorParagraphNode } from "@/core/model.js";
import { resolveCanvasSurfaceHitAtPoint } from "@/ui/canvas/CanvasHitTestService.js";
import { buildObjectScene } from "@/layoutProjection/objectScene.js";
import { createDefaultNativeChartData } from "@/core/commands/nativeChart.js";

function createSnapshotWithInlineImage(): {
  snapshot: CanvasLayoutSnapshot;
  state: ReturnType<typeof createEditorStateFromDocument>;
} {
  const paragraph = createEditorParagraphFromRuns([
    {
      text: "\uFFFC",
      image: {
        src: "data:image/png;base64,abc",
        width: 120,
        height: 72,
      },
    },
    { text: "x" },
  ]);
  const state = createEditorStateFromDocument(
    createEditorDocument([paragraph]),
  );
  const snapshot: CanvasLayoutSnapshot = {
    surfaceRect: { left: 0, top: 0, width: 900, height: 700 } as DOMRect,
    pages: [
      {
        index: 0,
        left: 0,
        top: 0,
        width: 800,
        height: 1000,
        bodyTop: 90,
        bodyBottom: 910,
      },
    ],
    paragraphs: [
      {
        paragraph,
        paragraphId: paragraph.id,
        paragraphIndex: 0,
        zone: "main",
        pageIndex: 0,
        startOffset: 0,
        endOffset: 2,
        textLength: 2,
        left: 120,
        top: 200,
        width: 300,
        height: 90,
        lines: [
          {
            startOffset: 0,
            endOffset: 2,
            top: 200,
            height: 90,
            slots: [
              { offset: 0, left: 120, top: 200, height: 90 },
              { offset: 1, left: 240, top: 200, height: 90 },
              { offset: 2, left: 252, top: 200, height: 90 },
            ],
          },
        ],
      },
    ],
    paragraphsById: new Map(),
    inlineImages: [
      {
        paragraphId: paragraph.id,
        paragraphIndex: 0,
        zone: "main",
        pageIndex: 0,
        startOffset: 0,
        endOffset: 1,
        left: 120,
        top: 218,
        width: 120,
        height: 72,
      },
    ],
    floatingTextBoxes: [],
    floatingImages: [],
    unsupportedRegions: [],
  } as unknown as CanvasLayoutSnapshot;
  snapshot.paragraphsById.set(paragraph.id, [snapshot.paragraphs[0]!]);
  return { snapshot, state };
}

describe("canvas hit-test service image hit", () => {
  it("returns image payload when pointer is inside inline image bounds", () => {
    const { snapshot, state } = createSnapshotWithInlineImage();
    const hit = resolveCanvasSurfaceHitAtPoint({
      snapshot,
      state,
      clientX: 160,
      clientY: 240,
    });

    expect(hit).not.toBeNull();
    expect(hit?.image).toBeDefined();
    expect(hit?.image?.startOffset).toBe(0);
    expect(hit?.image?.endOffset).toBe(1);
    expect(hit?.paragraphOffset).toBe(0);
  });

  it("keeps text hit flow when pointer is outside image bounds", () => {
    const { snapshot, state } = createSnapshotWithInlineImage();
    const hit = resolveCanvasSurfaceHitAtPoint({
      snapshot,
      state,
      clientX: 248,
      clientY: 240,
    });

    expect(hit).not.toBeNull();
    expect(hit?.image).toBeUndefined();
    expect(hit?.resolvedFromParagraph).toBe(true);
  });

  it("hit-tests the rotated frame, not its unrotated box", () => {
    const { snapshot, state } = createSnapshotWithInlineImage();
    snapshot.inlineImages[0]!.rotation = 90;

    // Inside the rotated 90° frame (extends to y≈314) but below the unrotated
    // box's 290 bottom edge.
    const inside = resolveCanvasSurfaceHitAtPoint({
      snapshot,
      state,
      clientX: 180,
      clientY: 305,
    });
    expect(inside?.image).toBeDefined();

    // Beyond the rotated half-height as well.
    const outside = resolveCanvasSurfaceHitAtPoint({
      snapshot,
      state,
      clientX: 180,
      clientY: 320,
    });
    expect(outside?.image).toBeUndefined();
  });
});

describe("canvas hit-test service footnote zone", () => {
  it("returns footnote zone when pointer is inside a footnote paragraph", () => {
    const paragraph = createEditorParagraphFromRuns([{ text: "note" }]);
    const state = createEditorStateFromDocument(
      createEditorDocument([paragraph]),
    );
    const snapshot: CanvasLayoutSnapshot = {
      surfaceRect: { left: 0, top: 0, width: 900, height: 1100 } as DOMRect,
      pages: [
        {
          index: 0,
          left: 0,
          top: 0,
          width: 800,
          height: 1000,
          bodyTop: 90,
          bodyBottom: 820,
          footerTop: 910,
          footnoteSeparatorTop: 830,
          footnoteTop: 840,
        },
      ],
      paragraphs: [
        {
          paragraph,
          paragraphId: paragraph.id,
          paragraphIndex: 0,
          zone: "footnote",
          footnoteId: "footnote:1",
          pageIndex: 0,
          startOffset: 0,
          endOffset: 4,
          textLength: 4,
          left: 144,
          top: 850,
          width: 300,
          height: 20,
          lines: [
            {
              startOffset: 0,
              endOffset: 4,
              top: 850,
              height: 20,
              slots: [
                { offset: 0, left: 144, top: 850, height: 20 },
                { offset: 1, left: 152, top: 850, height: 20 },
                { offset: 2, left: 160, top: 850, height: 20 },
                { offset: 3, left: 168, top: 850, height: 20 },
                { offset: 4, left: 176, top: 850, height: 20 },
              ],
            },
          ],
        },
      ],
      paragraphsById: new Map(),
      inlineImages: [],
      floatingImages: [],
      inlineTextBoxes: [],
      floatingTextBoxes: [],
      floatingTables: [],
      unsupportedRegions: [],
    };
    snapshot.paragraphsById.set(paragraph.id, [snapshot.paragraphs[0]!]);

    const hit = resolveCanvasSurfaceHitAtPoint({
      snapshot,
      state,
      clientX: 150,
      clientY: 858,
    });

    expect(hit?.zone).toBe("footnote");
    expect(hit?.footnoteId).toBe("footnote:1");
    expect(hit?.paragraphId).toBe(paragraph.id);
  });

  it("keeps main zone above the footnote separator", () => {
    const paragraph = createEditorParagraphFromRuns([{ text: "body" }]);
    const state = createEditorStateFromDocument(
      createEditorDocument([paragraph]),
    );
    const snapshot: CanvasLayoutSnapshot = {
      surfaceRect: { left: 0, top: 0, width: 900, height: 1100 } as DOMRect,
      pages: [
        {
          index: 0,
          left: 0,
          top: 0,
          width: 800,
          height: 1000,
          bodyTop: 90,
          bodyBottom: 820,
          footerTop: 910,
          footnoteSeparatorTop: 830,
          footnoteTop: 840,
        },
      ],
      paragraphs: [
        {
          paragraph,
          paragraphId: paragraph.id,
          paragraphIndex: 0,
          zone: "main",
          pageIndex: 0,
          startOffset: 0,
          endOffset: 4,
          textLength: 4,
          left: 120,
          top: 200,
          width: 300,
          height: 20,
          lines: [
            {
              startOffset: 0,
              endOffset: 4,
              top: 200,
              height: 20,
              slots: [
                { offset: 0, left: 120, top: 200, height: 20 },
                { offset: 1, left: 128, top: 200, height: 20 },
                { offset: 2, left: 136, top: 200, height: 20 },
                { offset: 3, left: 144, top: 200, height: 20 },
                { offset: 4, left: 152, top: 200, height: 20 },
              ],
            },
          ],
        },
      ],
      paragraphsById: new Map(),
      inlineImages: [],
      floatingImages: [],
      inlineTextBoxes: [],
      floatingTextBoxes: [],
      floatingTables: [],
      unsupportedRegions: [],
    };
    snapshot.paragraphsById.set(paragraph.id, [snapshot.paragraphs[0]!]);

    const hit = resolveCanvasSurfaceHitAtPoint({
      snapshot,
      state,
      clientX: 128,
      clientY: 208,
    });

    expect(hit?.zone).toBe("main");
    expect(hit?.paragraphId).toBe(paragraph.id);
  });
});

describe("canvas hit-test service floating text box", () => {
  it("hit-tests a floating text box as an anchored object", () => {
    const paragraph: EditorParagraphNode = createEditorParagraphFromRuns([
      {
        text: "\uFFFC",
        textBox: {
          width: 248,
          height: 147,
          blocks: [],
          floating: {
            type: "floating",
            wrap: "square",
            positionH: { relativeFrom: "column", offset: -275590 },
            positionV: { relativeFrom: "paragraph", offset: 87630 },
          },
        },
      },
      { text: "x" },
    ]);
    const state = createEditorStateFromDocument(
      createEditorDocument([paragraph]),
    );

    const textBoxLeft = 113 - 275590 / 9525;
    const textBoxTop = 120 + 87630 / 9525;

    const snapshot: CanvasLayoutSnapshot = {
      surfaceRect: { left: 0, top: 0, width: 1000, height: 1000 } as DOMRect,
      pages: [
        {
          index: 0,
          left: 0,
          top: 0,
          width: 794,
          height: 1123,
          bodyTop: 96,
          bodyBottom: 1027,
        },
      ],
      paragraphs: [
        {
          paragraph,
          paragraphId: paragraph.id,
          paragraphIndex: 0,
          zone: "main",
          pageIndex: 0,
          startOffset: 0,
          endOffset: 2,
          textLength: 2,
          left: 113,
          top: 120,
          width: 568,
          height: 24,
          lines: [
            {
              startOffset: 0,
              endOffset: 2,
              top: 120,
              height: 24,
              slots: [
                { offset: 0, left: 113, top: 120, height: 24 },
                { offset: 1, left: 125, top: 120, height: 24 },
                { offset: 2, left: 137, top: 120, height: 24 },
              ],
            },
          ],
        },
      ],
      paragraphsById: new Map(),
      inlineImages: [],
      floatingImages: [],
      inlineTextBoxes: [],
      floatingTextBoxes: [
        {
          paragraphId: paragraph.id,
          paragraphIndex: 0,
          zone: "main",
          pageIndex: 0,
          startOffset: 0,
          endOffset: 1,
          left: textBoxLeft,
          top: textBoxTop,
          width: 248,
          height: 147,
        },
      ],
      unsupportedRegions: [],
    } as unknown as CanvasLayoutSnapshot;
    snapshot.paragraphsById.set(paragraph.id, [snapshot.paragraphs[0]!]);

    const hit = resolveCanvasSurfaceHitAtPoint({
      snapshot,
      state,
      clientX: textBoxLeft + 10,
      clientY: textBoxTop + 10,
    });

    expect(hit?.textBox).toBeDefined();
    expect(hit?.paragraphOffset).toBe(0);
  });
});

describe("canvas hit-test service behindDoc + pierce", () => {
  // A paragraph with text, plus a behind-text floating object overlapping it.
  function createBehindSnapshot(kind: "image" | "textBox"): {
    snapshot: CanvasLayoutSnapshot;
    state: ReturnType<typeof createEditorStateFromDocument>;
  } {
    const paragraph = createEditorParagraphFromRuns([{ text: "behind text" }]);
    const state = createEditorStateFromDocument(
      createEditorDocument([paragraph]),
    );
    const floatingObject = {
      paragraphId: paragraph.id,
      paragraphIndex: 0,
      zone: "main" as const,
      pageIndex: 0,
      startOffset: 0,
      endOffset: 1,
      left: 110,
      top: 195,
      width: 200,
      height: 100,
      behindDoc: true,
    };
    const snapshot: CanvasLayoutSnapshot = {
      surfaceRect: { left: 0, top: 0, width: 900, height: 700 } as DOMRect,
      pages: [
        {
          index: 0,
          left: 0,
          top: 0,
          width: 800,
          height: 1000,
          bodyTop: 90,
          bodyBottom: 910,
        },
      ],
      paragraphs: [
        {
          paragraph,
          paragraphId: paragraph.id,
          paragraphIndex: 0,
          zone: "main",
          pageIndex: 0,
          startOffset: 0,
          endOffset: 11,
          textLength: 11,
          left: 120,
          top: 200,
          width: 300,
          height: 24,
          lines: [
            {
              startOffset: 0,
              endOffset: 11,
              top: 200,
              height: 24,
              slots: [
                { offset: 0, left: 120, top: 200, height: 24 },
                { offset: 1, left: 132, top: 200, height: 24 },
              ],
            },
          ],
        },
      ],
      paragraphsById: new Map(),
      inlineImages: [],
      floatingImages: kind === "image" ? [floatingObject] : [],
      inlineTextBoxes: [],
      floatingTextBoxes: kind === "textBox" ? [floatingObject] : [],
      unsupportedRegions: [],
    } as unknown as CanvasLayoutSnapshot;
    snapshot.paragraphsById.set(paragraph.id, [snapshot.paragraphs[0]!]);
    return { snapshot, state };
  }

  it("falls through behindDoc image to the text on top without pierce", () => {
    const { snapshot, state } = createBehindSnapshot("image");
    const hit = resolveCanvasSurfaceHitAtPoint({
      snapshot,
      state,
      clientX: 130,
      clientY: 205,
    });
    expect(hit?.image).toBeUndefined();
    expect(hit?.resolvedFromParagraph).toBe(true);
  });

  it("selects the behindDoc image when piercing (Alt+click)", () => {
    const { snapshot, state } = createBehindSnapshot("image");
    const hit = resolveCanvasSurfaceHitAtPoint({
      snapshot,
      state,
      clientX: 130,
      clientY: 205,
      pierce: true,
    });
    expect(hit?.image).toBeDefined();
    expect(hit?.image?.startOffset).toBe(0);
  });

  it("falls through behindDoc text box to the text on top without pierce", () => {
    const { snapshot, state } = createBehindSnapshot("textBox");
    const hit = resolveCanvasSurfaceHitAtPoint({
      snapshot,
      state,
      clientX: 130,
      clientY: 205,
    });
    expect(hit?.textBox).toBeUndefined();
    expect(hit?.resolvedFromParagraph).toBe(true);
  });

  it("selects the behindDoc text box when piercing (Alt+click)", () => {
    const { snapshot, state } = createBehindSnapshot("textBox");
    const hit = resolveCanvasSurfaceHitAtPoint({
      snapshot,
      state,
      clientX: 130,
      clientY: 205,
      pierce: true,
    });
    expect(hit?.textBox).toBeDefined();
  });
});

describe("canvas field control affinity", () => {
  it("distinguishes the two sides of an interior shared slot", () => {
    const { snapshot } = createSnapshotWithInlineImage();
    const paragraph: EditorParagraphNode = {
      id: "field-paragraph",
      type: "paragraph",
      runs: [
        { id: "left", kind: "text", text: "A" },
        {
          id: "begin",
          kind: "fieldChar",
          text: "",
          fieldChar: { kind: "begin", fieldLock: true },
        },
        {
          id: "code",
          kind: "fieldInstruction",
          text: "",
          fieldInstruction: " PAGE ",
        },
        { id: "end", kind: "fieldChar", text: "", fieldChar: { kind: "end" } },
        { id: "right", kind: "text", text: "B" },
      ],
    };
    const entry = {
      ...snapshot.paragraphs[0]!,
      paragraph,
      paragraphId: paragraph.id,
      lines: [
        {
          startOffset: 0,
          endOffset: 2,
          top: 200,
          height: 20,
          slots: [
            { offset: 0, left: 120, top: 200, height: 20 },
            { offset: 1, left: 130, top: 200, height: 20 },
            { offset: 2, left: 140, top: 200, height: 20 },
          ],
        },
      ],
    };
    const state = createEditorStateFromDocument(
      createEditorDocument([paragraph]),
    );
    const testSnapshot = {
      ...snapshot,
      paragraphs: [entry],
      paragraphsById: new Map([[paragraph.id, [entry]]]),
      inlineImages: [],
    };
    const at = (clientX: number) =>
      resolveCanvasSurfaceHitAtPoint({
        snapshot: testSnapshot,
        state,
        clientX,
        clientY: 210,
      });
    expect(at(129)?.position.fieldBoundaryAffinity).toBe("before-markers");
    expect(at(131)?.position.fieldBoundaryAffinity).toBe("after-markers");
    expect(at(130)?.position.fieldBoundaryAffinity).toBeUndefined();
    expect(at(120)?.position.fieldBoundaryAffinity).toBeUndefined();
  });
});

describe("canvas hit-test service authored chart table cell", () => {
  it("returns the chart hit with table-cell key and anchor position", () => {
    const paragraph = createEditorParagraphFromRuns([
      {
        text: "\uFFFC",
        nativeChart: createDefaultNativeChartData({
          kind: "barChart",
          width: 120,
          height: 80,
        }),
      },
    ]);
    const state = createEditorStateFromDocument(
      createEditorDocument([paragraph]),
    );
    const anchorOne = {
      paragraphId: paragraph.id,
      runId: "anchor:one",
      offset: 0,
    };
    const anchorTwo = {
      paragraphId: paragraph.id,
      runId: "anchor:two",
      offset: 0,
    };
    const baseSegment = {
      paragraph,
      paragraphId: paragraph.id,
      paragraphIndex: 0,
      zone: "main" as const,
      pageIndex: 0,
      columnIndex: 0,
      startOffset: 0,
      endOffset: 1,
      textLength: 1,
      left: 200,
      top: 100,
      width: 120,
      height: 80,
      lines: [],
    };
    const first = {
      ...baseSegment,
      tableCell: {
        tableId: "tbl",
        rowIndex: 0,
        cellIndex: 0,
        left: 190,
        top: 90,
        width: 140,
        height: 100,
        anchorPosition: anchorOne,
      },
    };
    const second = {
      ...baseSegment,
      tableCell: {
        tableId: "tbl",
        rowIndex: 0,
        cellIndex: 1,
        left: 190,
        top: 90,
        width: 140,
        height: 100,
        anchorPosition: anchorTwo,
      },
    };
    const [chart] = buildObjectScene([
      {
        kind: "chart",
        floating: false,
        paragraphId: paragraph.id,
        startOffset: 0,
        endOffset: 1,
        zone: "main",
        pageIndex: 0,
        columnIndex: 0,
        tableCellKey: "tbl:0:1",
        left: 200,
        top: 100,
        width: 120,
        height: 80,
      },
    ]);
    const snapshot: CanvasLayoutSnapshot = {
      surfaceRect: { left: 0, top: 0, width: 900, height: 700 } as DOMRect,
      pages: [
        {
          index: 0,
          left: 0,
          top: 0,
          width: 800,
          height: 1000,
          bodyTop: 90,
          bodyBottom: 910,
        },
      ],
      paragraphs: [first, second],
      paragraphsById: new Map([[paragraph.id, [first, second]]]),
      inlineCharts: [chart!],
      inlineImages: [],
      floatingImages: [],
      inlineTextBoxes: [],
      floatingTextBoxes: [],
      floatingTables: [],
      unsupportedRegions: [],
    } as unknown as CanvasLayoutSnapshot;

    const hit = resolveCanvasSurfaceHitAtPoint({
      snapshot,
      state,
      clientX: 250,
      clientY: 130,
    });
    expect(hit?.chart?.tableCellKey).toBe("tbl:0:1");
    expect(hit?.tableCellAnchorPosition).toEqual(anchorTwo);
    expect(hit?.paragraphOffset).toBe(0);
  });
});

describe("SmartArt node hit testing", () => {
  it("selects a relocated imported cache shape at nonzero surface origin and 150% zoom", async () => {
    const diagram = createDefaultSmartArtData({ width: 320, height: 180 });
    const authored = createEditorDocument([
      createEditorParagraphFromRuns([
        { text: "AB" },
        { text: "\uFFFC", nativeSmartArt: diagram },
        { text: "C" },
      ]),
    ]);
    const zip = await JSZip.loadAsync(
      await exportEditorDocumentToDocx(authored),
    );
    const data = await zip.file("word/diagrams/data1.xml")!.async("string");
    const presId = data.match(
      /<dgm:pt modelId="([^"]+)" type="pres"><dgm:prSet presAssocID="3"/,
    )?.[1];
    expect(presId).toBeTruthy();
    const path = "word/diagrams/drawing1.xml",
      original = await zip.file(path)!.async("string");
    const matching = original.match(
      new RegExp('<dsp:sp modelId="' + presId + '">[\\s\\S]*?</dsp:sp>'),
    )?.[0];
    expect(matching).toBeTruthy();
    // Keep the logical org chart unchanged: only the actual persisted
    // presentation node is moved to a different, unobstructed position.
    zip.file(
      path,
      original.replace(
        matching!,
        matching!.replace(
          /<a:off x="[^"]+" y="[^"]+"\/>/,
          '<a:off x="114300" y="114300"/>',
        ),
      ),
    );
    const bytes = await zip.generateAsync({ type: "arraybuffer" });
    const doc = await attachDocxSourcePackage(
      await importDocxToEditorDocument(bytes),
      bytes,
    );
    const paragraph = getDocumentParagraphs(doc).find((p) =>
      p.runs.some((r) => r.kind === "opaque"),
    )!;
    const sourceRun = paragraph.runs.find((r) => r.kind === "opaque")!;
    if (sourceRun.kind !== "opaque") throw Error("Expected source diagram");
    const state = createEditorStateFromDocument(doc);
    const { snapshot } = createSnapshotWithInlineImage();
    snapshot.surfaceRect = {
      ...snapshot.surfaceRect,
      left: 25,
      top: 40,
    } as DOMRect;
    const segment = {
      ...snapshot.paragraphs[0]!,
      paragraph,
      paragraphId: paragraph.id,
      endOffset: 4,
      textLength: 4,
    };
    snapshot.paragraphs = [segment];
    snapshot.paragraphsById = new Map([[paragraph.id, [segment]]]);
    snapshot.inlineImages = [];
    snapshot.inlineSmartArts = buildObjectScene([
      {
        kind: "smartArt",
        floating: false,
        paragraphId: paragraph.id,
        startOffset: 2,
        endOffset: 3,
        zone: "main",
        pageIndex: 0,
        left: 120,
        top: 210,
        width: 240,
        height: 135,
      },
    ]);
    const scene = resolveSmartArtCachedScene(doc.sourcePackage, {
      ...sourceRun.opaque,
      width: 240,
      height: 135,
    })!;
    const moved = scene.shapes.find((s) => s.logicalId === "3")!;
    const box = moved.text!.box;
    const point = {
      x: 120 + box.x + box.width / 2,
      y: 210 + box.y + box.height / 2,
    };
    const old = layoutNativeSmartArt(diagram.model, 240, 135).nodes.find(
      (n) => n.id === "3",
    )!.box;
    expect(point.y - 210).toBeLessThan(old.y);
    const hit = resolveCanvasSurfaceHitAtPoint({
      snapshot,
      state,
      zoomFactor: 1.5,
      clientX: 25 + (point.x - 25) * 1.5,
      clientY: 40 + (point.y - 40) * 1.5,
    });
    expect(hit?.smartArt?.nodeId).toBe("3");
    expect(hit?.smartArt?.startOffset).toBe(2);
    const previousPosition = resolveCanvasSurfaceHitAtPoint({
      snapshot,
      state,
      zoomFactor: 1.5,
      clientX: 25 + (120 + old.x + old.width / 2 - 25) * 1.5,
      clientY: 40 + (210 + old.y + old.height / 2 - 40) * 1.5,
    });
    expect(previousPosition?.smartArt?.nodeId).not.toBe("3");
    const locked = resolveCanvasSurfaceHitAtPoint({
      snapshot,
      state: { ...state, trackChangesEnabled: true },
      zoomFactor: 1.5,
      clientX: 25 + (point.x - 25) * 1.5,
      clientY: 40 + (point.y - 40) * 1.5,
    });
    expect(locked?.smartArt).toBeDefined();
    expect(locked?.smartArt?.nodeId).toBeUndefined();
  });

  it("resolves the actual painted child after preceding text at 150% zoom", () => {
    const diagram = createDefaultSmartArtData({ width: 320, height: 180 });
    const paragraph = createEditorParagraphFromRuns([
      { text: "AB" },
      { text: "\uFFFC", nativeSmartArt: diagram },
      { text: "C" },
    ]);
    const state = createEditorStateFromDocument(
      createEditorDocument([paragraph]),
    );
    const { snapshot } = createSnapshotWithInlineImage();
    const segment = {
      ...snapshot.paragraphs[0]!,
      paragraph,
      paragraphId: paragraph.id,
      endOffset: 4,
      textLength: 4,
    };
    snapshot.paragraphs = [segment];
    snapshot.paragraphsById = new Map([[paragraph.id, [segment]]]);
    snapshot.inlineImages = [];
    snapshot.inlineSmartArts = buildObjectScene([
      {
        kind: "smartArt",
        floating: false,
        paragraphId: paragraph.id,
        startOffset: 2,
        endOffset: 3,
        zone: "main",
        pageIndex: 0,
        left: 120,
        top: 210,
        width: 320,
        height: 180,
      },
    ]);
    const scene = layoutNativeSmartArt(diagram.model, 320, 180);
    const child = scene.nodes.find((n) => n.id === "3")!.box;
    const hit = resolveCanvasSurfaceHitAtPoint({
      snapshot,
      state,
      zoomFactor: 1.5,
      clientX: (120 + child.x + child.width / 2) * 1.5,
      clientY: (210 + child.y + child.height / 2) * 1.5,
    });
    expect(hit?.smartArt?.nodeId).toBe("3");
    expect(hit?.smartArt?.startOffset).toBe(2);
    expect(hit?.chart).toBeUndefined();
    const blank = resolveCanvasSurfaceHitAtPoint({
      snapshot,
      state,
      zoomFactor: 1.5,
      clientX: 121 * 1.5,
      clientY: 211 * 1.5,
    });
    expect(blank?.smartArt).toBeDefined();
    expect(blank?.smartArt?.nodeId).toBeUndefined();
  });
});

describe("canvas hit-test service drawing hyperlinks", () => {
  it("carries direct hyperlinks through image and inline text box hits", () => {
    const { snapshot, state } = createSnapshotWithInlineImage();
    snapshot.inlineImages[0]!.hyperlink = "https://example.com/pic";
    const imageHit = resolveCanvasSurfaceHitAtPoint({
      snapshot,
      state,
      clientX: 160,
      clientY: 240,
    });
    expect(imageHit?.image?.hyperlink).toBe("https://example.com/pic");

    snapshot.inlineTextBoxes = [
      {
        paragraphId: snapshot.paragraphs[0]!.paragraphId,
        paragraphIndex: 0,
        zone: "main",
        pageIndex: 0,
        startOffset: 0,
        endOffset: 1,
        left: 260,
        top: 210,
        width: 80,
        height: 40,
        hyperlink: "#Target",
      },
    ];
    const textBoxHit = resolveCanvasSurfaceHitAtPoint({
      snapshot,
      state,
      clientX: 280,
      clientY: 225,
    });
    expect(textBoxHit?.textBox?.hyperlink).toBe("#Target");
  });
});
