import { describe, expect, it } from "vitest";
import { createEditorParagraphFromRuns } from "@/core/editorState.js";
import type { EditorImageRunData, EditorLayoutFragment } from "@/core/model.js";
import { collectParagraphFloatingExclusions } from "@/layoutProjection/floatingObjects.js";
import { resolveLineFlowBox } from "@/core/geometry/lineFlow.js";

const pageSettings = {
  width: 800,
  height: 1000,
  orientation: "portrait" as const,
  margins: {
    top: 80,
    right: 80,
    bottom: 80,
    left: 80,
    header: 40,
    footer: 40,
    gutter: 0,
  },
};

function fragment(image: EditorImageRunData): EditorLayoutFragment {
  return {
    paragraphId: "p1",
    runId: "r1",
    startOffset: 0,
    endOffset: 1,
    text: "\uFFFC",
    image,
    chars: [],
  };
}

const squarePolygon = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

describe("polygon wrapping matrix coverage", () => {
  it("maps flipped and rotated wrap polygons through the object frame", () => {
    const image: EditorImageRunData = {
      src: "asset:1",
      width: 200,
      height: 100,
      flipH: true,
      wrapPolygon: squarePolygon,
      floating: {
        type: "floating",
        wrap: "through",
        positionH: { relativeFrom: "column", offset: 914400 },
        positionV: { relativeFrom: "paragraph", offset: 914400 },
      },
    };
    const exclusions = collectParagraphFloatingExclusions({
      fragments: [fragment(image)],
      preliminaryLines: [],
      pageSettings,
      contentWidth: 640,
    });
    expect(exclusions).toHaveLength(1);
    const polygon = exclusions[0]!.polygon!;
    expect(polygon).toHaveLength(4);
    expect(Math.min(...polygon.map((point) => point.x))).toBeCloseTo(96, 2);
    expect(Math.max(...polygon.map((point) => point.x))).toBeCloseTo(296, 2);
  });

  it("carves through gaps around a polygon and honors wrapText side", () => {
    const paragraph = createEditorParagraphFromRuns([{ text: "flow" }]);
    const base = {
      paragraph,
      contentWidth: 400,
      isFirstLine: true,
      lineTop: 100,
      lineHeight: 20,
    };
    const through = resolveLineFlowBox({
      ...base,
      exclusions: [
        {
          x: 150,
          y: 90,
          width: 100,
          height: 60,
          wrap: "through",
          sourceRunId: "r1",
          polygon: [
            { x: 150, y: 90 },
            { x: 250, y: 90 },
            { x: 250, y: 150 },
            { x: 150, y: 150 },
          ],
        },
      ],
    });
    expect(through.segments).toEqual([
      { left: 0, width: 150 },
      { left: 250, width: 150 },
    ]);

    const rightSide = resolveLineFlowBox({
      ...base,
      exclusions: [
        {
          x: 100,
          y: 90,
          width: 100,
          height: 60,
          wrap: "tight",
          wrapText: "right",
          sourceRunId: "r1",
          polygon: [
            { x: 100, y: 90 },
            { x: 200, y: 90 },
            { x: 200, y: 150 },
            { x: 100, y: 150 },
          ],
        },
      ],
    });
    expect(rightSide.segments).toEqual([{ left: 200, width: 200 }]);
  });
});
