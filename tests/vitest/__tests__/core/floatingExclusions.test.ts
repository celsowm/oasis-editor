import { describe, expect, it } from "vitest";
import type {
  EditorImageRunData,
  EditorLayoutFragment,
  EditorPageSettings,
} from "@/core/model.js";
import { collectParagraphFloatingExclusions } from "@/layoutProjection/floatingObjects.js";

const pageSettings: EditorPageSettings = {
  width: 800,
  height: 1000,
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

function image(overrides: Partial<EditorImageRunData>): EditorImageRunData {
  return {
    src: "asset:1",
    width: 100,
    height: 50,
    floating: {
      type: "floating",
      wrap: "square",
      positionH: { relativeFrom: "column", offset: 0 },
      positionV: { relativeFrom: "paragraph", offset: 0 },
    },
    ...overrides,
  };
}

function exclusionsFor(value: EditorImageRunData) {
  return collectParagraphFloatingExclusions({
    fragments: [fragment(value)],
    preliminaryLines: [],
    pageSettings,
    contentWidth: 640,
  });
}

describe("rotated floating exclusions (OT-05)", () => {
  it("uses the rotated axis-aligned bounds for square wrap", () => {
    const exclusions = exclusionsFor(image({ rotation: 90 }));
    expect(exclusions).toHaveLength(1);
    expect(exclusions[0]!.x).toBeCloseTo(25, 9);
    expect(exclusions[0]!.y).toBeCloseTo(-25, 9);
    expect(exclusions[0]!.width).toBeCloseTo(50, 9);
    expect(exclusions[0]!.height).toBeCloseTo(100, 9);
  });

  it("keeps the unrotated rect unchanged at 0°", () => {
    const exclusions = exclusionsFor(image({}));
    expect(exclusions[0]).toMatchObject({ x: 0, y: 0, width: 100, height: 50 });
  });

  it("falls back to rotated bounds for a degenerate contour", () => {
    const exclusions = exclusionsFor(
      image({
        rotation: 90,
        wrapPolygon: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
        ],
        floating: {
          type: "floating",
          wrap: "tight",
          positionH: { relativeFrom: "column", offset: 0 },
          positionV: { relativeFrom: "paragraph", offset: 0 },
        },
      }),
    );
    expect(exclusions[0]!.polygon).toBeUndefined();
    expect(exclusions[0]!.width).toBeCloseTo(50, 9);
    expect(exclusions[0]!.height).toBeCloseTo(100, 9);
  });

  it("drops a contour with non-finite points", () => {
    const exclusions = exclusionsFor(
      image({
        wrapPolygon: [
          { x: 0, y: 0 },
          { x: Number.NaN, y: 0 },
          { x: 1, y: 1 },
        ],
        floating: {
          type: "floating",
          wrap: "through",
          positionH: { relativeFrom: "column", offset: 0 },
          positionV: { relativeFrom: "paragraph", offset: 0 },
        },
      }),
    );
    expect(exclusions[0]!.polygon).toBeUndefined();
  });

  it("keeps a valid contour for tight/through wrap", () => {
    const exclusions = exclusionsFor(
      image({
        rotation: 30,
        wrapPolygon: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 1, y: 1 },
          { x: 0, y: 1 },
        ],
        floating: {
          type: "floating",
          wrap: "through",
          positionH: { relativeFrom: "column", offset: 0 },
          positionV: { relativeFrom: "paragraph", offset: 0 },
        },
      }),
    );
    expect(exclusions[0]!.polygon).toHaveLength(4);
  });
});
