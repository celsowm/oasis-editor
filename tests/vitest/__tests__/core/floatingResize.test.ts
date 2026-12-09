import { describe, expect, it } from "vitest";
import {
  shiftFloatingOffsets,
  topLeftShiftForResize,
} from "@/core/commands/floatingResize.js";
import { EMU_PER_PX } from "@/core/units.js";
import type { EditorImageFloatingLayout } from "@/core/model.js";

function offsetFloating(x: number, y: number): EditorImageFloatingLayout {
  return {
    type: "floating",
    wrap: "square",
    positionH: { relativeFrom: "column", offset: x * EMU_PER_PX },
    positionV: { relativeFrom: "paragraph", offset: y * EMU_PER_PX },
  };
}

describe("floating resize offset conversion", () => {
  it("subtracts half the size delta from a center shift", () => {
    expect(topLeftShiftForResize({ x: 30, y: -20 }, 40, 10)).toEqual({
      x: 10,
      y: -25,
    });
  });

  it("collapses to the legacy west/north offset for unrotated frames", () => {
    // Unrotated east drag: center moves +Δw/2, so the top-left stays put.
    expect(topLeftShiftForResize({ x: 20, y: 0 }, 40, 0)).toEqual({
      x: 0,
      y: 0,
    });
    // Unrotated west drag: center moves −Δw/2, top-left moves by −Δw.
    expect(topLeftShiftForResize({ x: -20, y: 0 }, 40, 0)).toEqual({
      x: -40,
      y: 0,
    });
  });

  it("moves both offsets by a page-space delta in EMU", () => {
    const next = shiftFloatingOffsets(offsetFloating(100, 200), 12.5, -7.25);
    expect(next.positionH?.offset).toBeCloseTo((100 + 12.5) * EMU_PER_PX, 6);
    expect(next.positionV?.offset).toBeCloseTo((200 - 7.25) * EMU_PER_PX, 6);
  });

  it("returns the same object for a zero delta", () => {
    const floating = offsetFloating(100, 200);
    expect(shiftFloatingOffsets(floating, 0, 0)).toBe(floating);
  });

  it("leaves align-anchored axes untouched", () => {
    const floating: EditorImageFloatingLayout = {
      type: "floating",
      positionH: { relativeFrom: "margin", align: "center" },
      positionV: { relativeFrom: "page", offset: 5 * EMU_PER_PX },
    };
    const next = shiftFloatingOffsets(floating, 40, 10);
    expect(next.positionH).toEqual(floating.positionH);
    expect(next.positionV?.offset).toBeCloseTo(15 * EMU_PER_PX, 6);
  });

  it("preserves unrelated layout fields", () => {
    const floating: EditorImageFloatingLayout = {
      ...offsetFloating(0, 0),
      behindDoc: true,
      wrapText: "left",
      distT: 12,
    };
    const next = shiftFloatingOffsets(floating, 1, 1);
    expect(next.behindDoc).toBe(true);
    expect(next.wrapText).toBe("left");
    expect(next.distT).toBe(12);
  });
});
