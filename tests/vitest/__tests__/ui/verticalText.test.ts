import { describe, expect, it, vi } from "vitest";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import {
  estimateStackedColumnWidth,
  estimateStackedParagraphHeight,
  drawStackedParagraph,
  layoutStackedGlyphs,
  projectRotatedPoint,
  projectRotatedSlot,
  resolveVerticalMode,
} from "@/ui/canvas/verticalText.js";
import { resolveParagraphLineMetrics } from "@/ui/textMeasurement/paragraphLineHeight.js";

function stateWith(text: string) {
  const paragraph = createEditorParagraph(text);
  const state = createEditorStateFromDocument(
    createEditorDocument([paragraph]),
  );
  return { paragraph, state };
}

describe("resolveVerticalMode", () => {
  it("maps OOXML/DrawingML direction tokens to render modes like Word", () => {
    // Rotated 90° clockwise. `tbRlV` renders like `tbRl` for Latin text.
    expect(resolveVerticalMode("tbRl")).toBe("rotate-cw");
    expect(resolveVerticalMode("tbRlV")).toBe("rotate-cw");
    expect(resolveVerticalMode("vert")).toBe("rotate-cw");
    // Rotated 90° counter-clockwise.
    expect(resolveVerticalMode("btLr")).toBe("rotate-ccw");
    expect(resolveVerticalMode("vert270")).toBe("rotate-ccw");
    // Only WordArt vertical stacks glyphs upright.
    expect(resolveVerticalMode("wordArtVert")).toBe("stack");
    // `lrTbV` and plain `lrTb` render as horizontal Latin text.
    expect(resolveVerticalMode("lrTbV")).toBe("horizontal");
    expect(resolveVerticalMode("lrTb")).toBe("horizontal");
    expect(resolveVerticalMode(null)).toBe("horizontal");
  });
});

describe("layoutStackedGlyphs", () => {
  it("emits one slot per non-newline glyph with the paragraph offsets", () => {
    const { paragraph, state } = stateWith("AB\nCD");
    const box = { x: 0, y: 0, width: 100, height: 1000 };
    const { glyphs } = layoutStackedGlyphs(paragraph, state, box, box.width);

    expect(glyphs.map((g) => g.char)).toEqual(["A", "B", "C", "D"]);
    // The "\n" at offset 2 is skipped; offsets stay aligned to paragraph text.
    expect(glyphs.map((g) => g.offset)).toEqual([0, 1, 3, 4]);
  });

  it("stacks glyphs downward within a column and advances columns right-to-left", () => {
    const { paragraph, state } = stateWith("AB\nCD");
    const box = { x: 0, y: 0, width: 100, height: 1000 };
    const { glyphs } = layoutStackedGlyphs(paragraph, state, box, box.width);

    // Same column: monotonically increasing top.
    expect(glyphs[1]!.top).toBeGreaterThan(glyphs[0]!.top);
    // New column after the hard break advances left (East-Asian RTL columns).
    expect(glyphs[2]!.centerX).toBeLessThan(glyphs[0]!.centerX);
    // Each new column resets to the top of the box.
    expect(glyphs[2]!.top).toBeCloseTo(glyphs[0]!.top, 6);
  });

  it("advances columns left-to-right from the left edge when not RTL", () => {
    // wordArtVert (Word's "Stacked" Latin text) flows columns left→right.
    const { paragraph, state } = stateWith("AB\nCD");
    const box = { x: 0, y: 0, width: 100, height: 1000 };
    const { glyphs } = layoutStackedGlyphs(paragraph, state, box, box.x, false);

    // First column sits at the left edge; the next column advances rightward.
    expect(glyphs[0]!.centerX).toBeLessThan(box.width / 2);
    expect(glyphs[2]!.centerX).toBeGreaterThan(glyphs[0]!.centerX);
    expect(glyphs[2]!.top).toBeCloseTo(glyphs[0]!.top, 6);
  });

  it("reports a positive natural column width", () => {
    const { paragraph, state } = stateWith("AB");
    expect(estimateStackedColumnWidth(paragraph, state)).toBeGreaterThan(15);
  });

  it("keeps a ruby group together and paints its reading beside upright base glyphs", () => {
    const paragraph = createEditorParagraphFromRuns([
      { text: "A" },
      {
        text: "漢字",
        ruby: {
          ruby: "かんじ",
          align: "center",
          size: 6,
          raise: 11,
          baseSize: 12,
        },
      },
      { text: "𠮷" },
    ]);
    const state = createEditorStateFromDocument(
      createEditorDocument([paragraph]),
    );
    const box = { x: 0, y: 0, width: 200, height: 45 };
    const layout = layoutStackedGlyphs(paragraph, state, box, box.width);
    expect(layout.glyphs.map((glyph) => glyph.offset)).toEqual([0, 1, 2, 3]);
    expect(layout.glyphs[1]!.centerX).toBe(layout.glyphs[2]!.centerX);
    expect(layout.glyphs[1]!.centerX).toBeLessThan(layout.glyphs[0]!.centerX);
    expect(layout.readings.map((reading) => reading.char)).toEqual([
      "か",
      "ん",
      "じ",
    ]);
    expect(layout.readings[0]!.centerX).toBeGreaterThan(
      layout.glyphs[1]!.centerX,
    );
    expect(layout.readings[2]!.top).toBeGreaterThan(layout.readings[0]!.top);
    expect(estimateStackedColumnWidth(paragraph, state)).toBeGreaterThan(20);
    const context = {
      save: vi.fn(),
      restore: vi.fn(),
      fillText: vi.fn(),
    } as unknown as CanvasRenderingContext2D;
    drawStackedParagraph(context, paragraph, state, box, box.width);
    expect(
      vi.mocked(context.fillText).mock.calls.map((call) => call[0]),
    ).toEqual(["A", "漢", "字", "𠮷", "か", "ん", "じ"]);
  });

  it("preserves individual base and reading styles in stacked text", () => {
    const paragraph = createEditorParagraphFromRuns([
      {
        text: "漢字",
        styles: { bold: true },
        ruby: {
          ruby: "かじ",
          align: "center",
          size: 6,
          raise: 11,
          baseSize: 12,
          baseRuns: [
            { text: "漢", styles: { bold: true, underline: true } },
            { text: "字", styles: { italic: true, fontSize: 24 } },
          ],
          readingRuns: [
            { text: "か", styles: { bold: true } },
            { text: "じ", styles: { italic: true, strike: true } },
          ],
        },
      },
    ]);
    const state = createEditorStateFromDocument(
      createEditorDocument([paragraph]),
    );
    const box = { x: 0, y: 0, width: 200, height: 100 };
    const layout = layoutStackedGlyphs(paragraph, state, box, box.width);
    expect(
      layout.glyphs.map((glyph) => [glyph.styles.bold, glyph.styles.italic]),
    ).toEqual([
      [true, false],
      [false, true],
    ]);
    expect(
      layout.readings.map((glyph) => [glyph.styles.bold, glyph.styles.italic]),
    ).toEqual([
      [true, false],
      [false, true],
    ]);
    expect(layout.glyphs[1]!.height).toBeGreaterThan(layout.glyphs[0]!.height);
    const context = {
      save: vi.fn(),
      restore: vi.fn(),
      fillText: vi.fn(),
      setLineDash: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
    } as unknown as CanvasRenderingContext2D;
    drawStackedParagraph(context, paragraph, state, box, box.width);
    expect(context.stroke).toHaveBeenCalledTimes(2);
  });

  it("reserves line height and paints emphasis marks in stacked vertical text", () => {
    const plain = createEditorParagraphFromRuns([{ text: "漢" }]);
    const marked = createEditorParagraphFromRuns([
      { text: "漢", styles: { emphasisMark: "dot" } },
    ]);
    const plainState = createEditorStateFromDocument(
      createEditorDocument([plain]),
    );
    const markedState = createEditorStateFromDocument(
      createEditorDocument([marked]),
    );
    const plainMetrics = resolveParagraphLineMetrics(
      plain,
      plainState.document.styles,
      16,
      {},
    );
    const markedMetrics = resolveParagraphLineMetrics(
      marked,
      markedState.document.styles,
      16,
      {},
    );
    expect(markedMetrics.lineHeight).toBeGreaterThan(plainMetrics.lineHeight);

    const box = { x: 0, y: 0, width: 200, height: 200 };
    const context = {
      save: vi.fn(),
      restore: vi.fn(),
      fillText: vi.fn(),
      setLineDash: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
    } as unknown as CanvasRenderingContext2D;
    drawStackedParagraph(context, marked, markedState, box, box.width);
    expect(
      vi.mocked(context.fillText).mock.calls.map((call) => call[0]),
    ).toContain("•");
  });

  it("reserves vertical space when the reading is longer than the base", () => {
    const paragraph = createEditorParagraphFromRuns([
      {
        text: "漢",
        ruby: {
          ruby: "かんじよみ",
          align: "center",
          size: 12,
          raise: 11,
          baseSize: 12,
        },
      },
    ]);
    const state = createEditorStateFromDocument(
      createEditorDocument([paragraph]),
    );
    const box = { x: 0, y: 0, width: 200, height: 1000 };
    const layout = layoutStackedGlyphs(paragraph, state, box, box.width);
    expect(
      estimateStackedParagraphHeight(paragraph, state),
    ).toBeGreaterThanOrEqual(
      layout.readings.at(-1)!.top + 12 * (96 / 72) * 1.25,
    );
  });
});

describe("projectRotatedPoint", () => {
  const box = { x: 10, y: 20, width: 100, height: 200 };

  it("maps the local layout space onto the box for clockwise rotation", () => {
    expect(projectRotatedPoint(box, "rotate-cw", 0, 0)).toEqual({
      x: 110,
      y: 20,
    });
    expect(projectRotatedPoint(box, "rotate-cw", 200, 100)).toEqual({
      x: 10,
      y: 220,
    });
  });

  it("maps the local layout space onto the box for counter-clockwise rotation", () => {
    expect(projectRotatedPoint(box, "rotate-ccw", 0, 0)).toEqual({
      x: 10,
      y: 220,
    });
    expect(projectRotatedPoint(box, "rotate-ccw", 200, 100)).toEqual({
      x: 110,
      y: 20,
    });
  });
});

describe("projectRotatedSlot", () => {
  const box = { x: 10, y: 20, width: 100, height: 200 };

  it("produces a screen rectangle whose height is the glyph advance", () => {
    const cw = projectRotatedSlot(box, "rotate-cw", 0, 0, 10, 18);
    expect(cw).toEqual({ left: 10 + 100 - 9, top: 20, height: 10 });

    const ccw = projectRotatedSlot(box, "rotate-ccw", 0, 0, 10, 18);
    expect(ccw).toEqual({ left: 10 + 9, top: 20 + 200 - 10, height: 10 });
  });
});
