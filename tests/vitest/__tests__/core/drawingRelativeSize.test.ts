import { describe, expect, it } from "vitest";
import type { EditorPageSettings, EditorImageRunData } from "@/core/model.js";
import { collectParagraphFloatingExclusions } from "@/layoutProjection/floatingObjects.js";

const pageSettings: EditorPageSettings = {
  width: 800,
  height: 1000,
  margins: {
    top: 80,
    right: 90,
    bottom: 70,
    left: 100,
    header: 40,
    footer: 40,
    gutter: 10,
  },
};

function image(overrides: Partial<EditorImageRunData>): EditorImageRunData {
  return {
    src: "asset:1",
    width: 50,
    height: 40,
    floating: {
      type: "floating",
      wrap: "square",
      positionH: { relativeFrom: "column", offset: 0 },
      positionV: { relativeFrom: "paragraph", offset: 0 },
    },
    ...overrides,
  };
}

function exclusionFor(
  overrides: Partial<EditorImageRunData>,
  pageIndex = 0,
  mirrorMargins = false,
) {
  return collectParagraphFloatingExclusions({
    fragments: [
      {
        paragraphId: "p1",
        runId: "r1",
        startOffset: 0,
        endOffset: 1,
        text: "\uFFFC",
        image: image(overrides),
        chars: [],
      },
    ],
    preliminaryLines: [],
    pageSettings,
    contentWidth: 600,
    pageIndex,
    mirrorMargins,
  })[0]!;
}

describe("wp14:sizeRelH/V resolution", () => {
  it("uses own size when no relative size is present", () => {
    const rect = exclusionFor({});
    expect(rect.width).toBeCloseTo(50);
    expect(rect.height).toBeCloseTo(40);
  });

  it("leaves own size when pct is 0", () => {
    const rect = exclusionFor({
      relativeWidth: { from: "page", pct: 0 },
      relativeHeight: { from: "page", pct: 0 },
    });
    expect(rect.width).toBeCloseTo(50);
    expect(rect.height).toBeCloseTo(40);
  });

  it("resolves page, margin and margin-side shares", () => {
    // margin width = 800 - 110 - 90 = 600; top margin = 80.
    expect(
      exclusionFor({
        relativeWidth: { from: "margin", pct: 50000 },
        relativeHeight: { from: "topMargin", pct: 100000 },
      }),
    ).toMatchObject({ width: 300, height: 80 });
    expect(
      exclusionFor({
        relativeWidth: { from: "page", pct: 25000 },
        relativeHeight: { from: "margin", pct: 50000 },
      }),
    ).toMatchObject({ width: 200, height: 425 });
  });

  it("swaps mirrored margins on even pages", () => {
    // Odd page (index 0): left=inside=110, right=outside=90; inside across = right.
    expect(
      exclusionFor({ relativeWidth: { from: "leftMargin", pct: 100000 } }),
    ).toMatchObject({ width: 110 });
    expect(
      exclusionFor({ relativeWidth: { from: "insideMargin", pct: 100000 } }),
    ).toMatchObject({ width: 90 });
    expect(
      exclusionFor({ relativeWidth: { from: "outsideMargin", pct: 100000 } }),
    ).toMatchObject({ width: 110 });
    // Even page (index 1) with mirror margins: left=90, right=110.
    expect(
      exclusionFor(
        { relativeWidth: { from: "leftMargin", pct: 100000 } },
        1,
        true,
      ),
    ).toMatchObject({ width: 90 });
    expect(
      exclusionFor(
        { relativeWidth: { from: "rightMargin", pct: 100000 } },
        1,
        true,
      ),
    ).toMatchObject({ width: 110 });
    // Inside/outside follow the swapped left/right sides on an even page.
    expect(
      exclusionFor(
        { relativeWidth: { from: "insideMargin", pct: 100000 } },
        1,
        true,
      ),
    ).toMatchObject({ width: 90 });
    expect(
      exclusionFor(
        { relativeWidth: { from: "outsideMargin", pct: 100000 } },
        1,
        true,
      ),
    ).toMatchObject({ width: 110 });
    // Vertical inside/outside margins are top on odd, bottom on even.
    expect(
      exclusionFor(
        { relativeHeight: { from: "insideMargin", pct: 100000 } },
        1,
        true,
      ),
    ).toMatchObject({ height: 70 });
  });

  it("clamps the share length to 15,840 pt and own size to 4,000 pt", () => {
    const largePage = { ...pageSettings, width: 50_000, height: 50_000 };
    const rect = collectParagraphFloatingExclusions({
      fragments: [
        {
          paragraphId: "p1",
          runId: "r1",
          startOffset: 0,
          endOffset: 1,
          text: "\uFFFC",
          image: image({ width: 50_000, height: 50_000 }),
          chars: [],
        },
      ],
      preliminaryLines: [],
      pageSettings: largePage,
      contentWidth: 600,
    })[0]!;
    expect(rect.width).toBeCloseTo(4000 * (96 / 72));
    expect(rect.height).toBeCloseTo(4000 * (96 / 72));

    const shared = collectParagraphFloatingExclusions({
      fragments: [
        {
          paragraphId: "p1",
          runId: "r1",
          startOffset: 0,
          endOffset: 1,
          text: "\uFFFC",
          image: image({
            relativeWidth: { from: "page", pct: 1_000_000 },
          }),
          chars: [],
        },
      ],
      preliminaryLines: [],
      pageSettings: { ...pageSettings, width: 100_000 },
      contentWidth: 600,
    })[0]!;
    expect(shared.width).toBeCloseTo(15_840 * (96 / 72));
  });

  it("omits hidden floating drawings from exclusions", () => {
    const exclusions = collectParagraphFloatingExclusions({
      fragments: [
        {
          paragraphId: "p1",
          runId: "r1",
          startOffset: 0,
          endOffset: 1,
          text: "\uFFFC",
          image: image({ hidden: true }),
          chars: [],
        },
      ],
      preliminaryLines: [],
      pageSettings,
      contentWidth: 600,
    });
    expect(exclusions).toHaveLength(0);
  });
});
