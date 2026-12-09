import { describe, expect, it } from "vitest";
import {
  resolveCapturedTop,
  retargetFloatingVerticalReference,
  type CapturedPlacement,
} from "@/core/commands/floatingReference.js";
import { applyMoveWithText } from "@/core/commands/floatingLayout.js";
import { EMU_PER_PX } from "@/core/units.js";
import type { EditorImageFloatingLayout } from "@/core/model.js";

function floatingOn(
  relativeFrom: "page" | "paragraph" | "margin" | "line",
  offsetPx: number,
): EditorImageFloatingLayout {
  return {
    type: "floating",
    wrap: "square",
    positionH: { relativeFrom: "column", offset: 0 },
    positionV: { relativeFrom, offset: offsetPx * EMU_PER_PX },
  };
}

const placement: CapturedPlacement = {
  top: 420,
  paragraphTop: 300,
  pageTop: 40,
  marginTop: 60,
  lineTop: 320,
};

describe("floating vertical reference retargeting", () => {
  it("preserves the resolved top when switching paragraph → page", () => {
    const before = floatingOn("paragraph", 120);
    expect(resolveCapturedTop(before, placement)).toBeCloseTo(420, 9);

    const after = retargetFloatingVerticalReference(before, "page", placement);
    expect(after.positionV?.relativeFrom).toBe("page");
    expect(after.positionV?.offset).toBeCloseTo((420 - 40) * EMU_PER_PX, 6);
    expect(resolveCapturedTop(after, placement)).toBeCloseTo(420, 9);
  });

  it("preserves the resolved top when switching page → paragraph", () => {
    const before = floatingOn("page", 380);
    const after = retargetFloatingVerticalReference(before, "paragraph", placement);
    expect(after.positionV?.offset).toBeCloseTo((420 - 300) * EMU_PER_PX, 6);
    expect(resolveCapturedTop(after, placement)).toBeCloseTo(420, 9);
  });

  it("supports margin and line references", () => {
    const fromLine = floatingOn("line", 100);
    const toMargin = retargetFloatingVerticalReference(fromLine, "page", placement);
    expect(resolveCapturedTop(toMargin, placement)).toBeCloseTo(420, 9);

    const marginPlacement = {
      ...placement,
      top: 90,
      marginTop: 60,
      paragraphTop: 60,
    };
    const margin = retargetFloatingVerticalReference(
      floatingOn("page", 50),
      "paragraph",
      marginPlacement,
    );
    expect(margin.positionV?.offset).toBeCloseTo(30 * EMU_PER_PX, 6);
    expect(resolveCapturedTop(margin, marginPlacement)).toBeCloseTo(90, 9);
  });

  it("materializes an alignment as an explicit offset", () => {
    const aligned: EditorImageFloatingLayout = {
      type: "floating",
      positionH: { relativeFrom: "column", offset: 0 },
      positionV: { relativeFrom: "paragraph", align: "bottom" },
    };
    const next = retargetFloatingVerticalReference(aligned, "page", placement);
    expect(next.positionV?.align).toBeUndefined();
    expect(next.positionV?.offset).toBeCloseTo((420 - 40) * EMU_PER_PX, 6);
  });

  it("falls back to changing the reference without placement geometry", () => {
    const before = floatingOn("paragraph", 120);
    const after = retargetFloatingVerticalReference(before, "page", undefined);
    expect(after.positionV?.relativeFrom).toBe("page");
    expect(after.positionV?.offset).toBeCloseTo(120 * EMU_PER_PX, 6);
  });

  it("is idempotent when the reference is already the target", () => {
    const before = floatingOn("page", 120);
    const after = retargetFloatingVerticalReference(before, "page", placement);
    expect(after.positionV?.offset).toBeCloseTo(120 * EMU_PER_PX, 6);
  });

  it("round-trips paragraph → page → paragraph", () => {
    const before = floatingOn("paragraph", 120);
    const there = retargetFloatingVerticalReference(before, "page", placement);
    const back = retargetFloatingVerticalReference(there, "paragraph", placement);
    expect(resolveCapturedTop(back, placement)).toBeCloseTo(420, 9);
    expect(back.positionV?.offset).toBeCloseTo(120 * EMU_PER_PX, 6);
  });

  it("drives the Move with Text / Fix Position toggle", () => {
    const before = floatingOn("paragraph", 120);
    const fixed = applyMoveWithText(before, true, placement);
    expect(fixed.positionV?.relativeFrom).toBe("page");
    expect(resolveCapturedTop(fixed, placement)).toBeCloseTo(420, 9);

    const moving = applyMoveWithText(fixed, false, placement);
    expect(moving.positionV?.relativeFrom).toBe("paragraph");
    expect(resolveCapturedTop(moving, placement)).toBeCloseTo(420, 9);
  });

  it("keeps horizontal placement untouched", () => {
    const before: EditorImageFloatingLayout = {
      ...floatingOn("paragraph", 120),
      positionH: { relativeFrom: "margin", offset: 17 * EMU_PER_PX },
    };
    const after = retargetFloatingVerticalReference(before, "page", placement);
    expect(after.positionH).toEqual(before.positionH);
  });
});
