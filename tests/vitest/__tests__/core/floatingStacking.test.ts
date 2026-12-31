import { describe, expect, it } from "vitest";
import type {
  EditorImageFloatingLayout,
  EditorImageRunData,
  EditorLayoutLine,
  EditorPageSettings,
  EditorTextBoxData,
} from "@/core/model.js";
import {
  compareFloatingStackOrder,
  orderByFloatingStack,
  orderFloatingParagraphFragments,
} from "@/layoutProjection/floatingStacking.js";
import { resolveFloatingObjectRect } from "@/layoutProjection/floatingObjects.js";
import { EMU_PER_PX } from "@/core/units.js";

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

describe("floating stacking order", () => {
  it("sorts explicit relativeHeight ascending and puts absent values above them", () => {
    const ordered = orderByFloatingStack([
      { id: "absent-a" },
      { id: "thirty", relativeHeight: 30 },
      { id: "zero", relativeHeight: 0 },
      { id: "ten", relativeHeight: 10 },
      { id: "absent-b" },
    ]);
    expect(ordered.map((entry) => entry.id)).toEqual([
      "zero",
      "ten",
      "thirty",
      "absent-a",
      "absent-b",
    ]);
  });

  it("keeps source order for equal explicit orders", () => {
    expect(
      orderByFloatingStack([
        { id: "a", relativeHeight: 5 },
        { id: "b", relativeHeight: 5 },
      ]).map((entry) => entry.id),
    ).toEqual(["a", "b"]);
    expect(
      compareFloatingStackOrder(
        { relativeHeight: 2, order: 4 },
        { relativeHeight: 2, order: 1 },
      ),
    ).toBeGreaterThan(0);
  });

  it("interleaves images and text boxes in one layer by relativeHeight", () => {
    const floating = (
      relativeHeight?: number,
      behindDoc = false,
    ): EditorImageFloatingLayout => ({
      type: "floating",
      wrap: "square",
      behindDoc,
      ...(relativeHeight !== undefined ? { relativeHeight } : {}),
      positionH: { relativeFrom: "column", offset: 0 },
      positionV: { relativeFrom: "paragraph", offset: 0 },
    });
    const image = (relativeHeight?: number): EditorImageRunData => ({
      src: "asset:1",
      width: 20,
      height: 20,
      floating: floating(relativeHeight),
    });
    const textBox = (relativeHeight: number): EditorTextBoxData => ({
      width: 20,
      height: 20,
      blocks: [],
      floating: floating(relativeHeight),
    });
    const line = {
      paragraphId: "p1",
      index: 0,
      startOffset: 0,
      endOffset: 3,
      top: 0,
      height: 20,
      slots: [],
      fragments: [
        {
          paragraphId: "p1",
          runId: "image-high",
          startOffset: 0,
          endOffset: 1,
          text: "\uFFFC",
          image: image(30),
          chars: [],
        },
        {
          paragraphId: "p1",
          runId: "box-low",
          startOffset: 1,
          endOffset: 2,
          text: "\uFFFC",
          textBox: textBox(10),
          chars: [],
        },
        {
          paragraphId: "p1",
          runId: "image-absent",
          startOffset: 2,
          endOffset: 3,
          text: "\uFFFC",
          image: image(),
          chars: [],
        },
      ],
    } as unknown as EditorLayoutLine;
    const ordered = orderFloatingParagraphFragments([line], "front");
    expect(ordered.map((entry) => entry.fragment.runId)).toEqual([
      "box-low",
      "image-high",
      "image-absent",
    ]);
    expect(ordered.map((entry) => entry.kind)).toEqual([
      "textBox",
      "image",
      "image",
    ]);
  });
});

describe("layoutInCell confinement", () => {
  const rect = (
    floating: Partial<EditorImageFloatingLayout>,
    cellBounds?: { left: number; right: number },
  ) =>
    resolveFloatingObjectRect({
      object: {
        width: 80,
        height: 40,
        floating: {
          type: "floating",
          wrap: "square",
          positionH: { relativeFrom: "column", offset: -95 * EMU_PER_PX },
          positionV: { relativeFrom: "paragraph", offset: 0 },
          ...floating,
        },
      },
      pageSettings,
      contentLeft: 80,
      contentTop: 80,
      contentWidth: 640,
      paragraphTop: 200,
      lineTop: 200,
      anchorLeft: 80,
      cellBounds,
    });

  it("pulls an offset wrapping object inside the cell on both sides", () => {
    const cellBounds = { left: 100, right: 300 };
    expect(rect({}, cellBounds).x).toBe(100);
    const right = resolveFloatingObjectRect({
      object: {
        width: 80,
        height: 40,
        floating: {
          type: "floating",
          wrap: "square",
          positionH: {
            relativeFrom: "column",
            offset: 300 * EMU_PER_PX,
          },
          positionV: { relativeFrom: "paragraph", offset: 0 },
        },
      },
      pageSettings,
      contentLeft: 80,
      contentTop: 80,
      contentWidth: 640,
      paragraphTop: 200,
      lineTop: 200,
      anchorLeft: 80,
      cellBounds,
    });
    expect(right.x).toBe(220);
  });

  it("keeps the offset when layoutInCell is off or the object does not wrap", () => {
    const cellBounds = { left: 100, right: 300 };
    expect(rect({ layoutInCell: false }, cellBounds).x).toBeCloseTo(-15, 9);
    expect(rect({ wrap: "none" }, cellBounds).x).toBeCloseTo(-15, 9);
    expect(
      rect(
        { positionH: { relativeFrom: "column", align: "left" } },
        cellBounds,
      ).x,
    ).toBe(80);
  });
});
