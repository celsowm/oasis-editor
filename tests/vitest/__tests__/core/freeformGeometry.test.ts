import { describe, expect, it } from "vitest";
import {
  freeformPathSegments,
  inkShapeName,
  parseInkShapeName,
} from "@/core/geometry/freeformGeometry.js";

describe("freeform geometry", () => {
  it("scales paths into the shape frame and filters fill-only segments", () => {
    const freeform = {
      width: 100,
      height: 50,
      paths: [
        {
          points: [
            { x: 0, y: 0 },
            { x: 50, y: 50 },
          ],
          closed: true,
        },
        {
          points: [
            { x: 10, y: 10 },
            { x: 20, y: 20 },
          ],
          closed: false,
          fill: false,
        },
      ],
    };
    expect(
      freeformPathSegments(freeform, 10, 20, 200, 100, { fillOnly: true }),
    ).toEqual([
      { type: "move", x: 10, y: 20 },
      { type: "line", x: 110, y: 120 },
      { type: "close" },
    ]);
    const all = freeformPathSegments(freeform, 10, 20, 200, 100);
    expect(all).toHaveLength(5);
    expect(freeformPathSegments({ ...freeform, ink: { tool: "pen" } }, 0, 0, 100, 50, { fillOnly: true })).toEqual([]);
  });

  it("round-trips Word/WordCraft ink shape names", () => {
    expect(inkShapeName("pen", 3, 12)).toBe("Ink Pen 3 #12");
    expect(inkShapeName("pencil", 1)).toBe("Ink Pencil 1");
    expect(inkShapeName("highlighter", 4, 0)).toBe("Ink Highlighter 4 #0");
    for (const [name, expected] of [
      ["Ink Pen 3 #12", { tool: "pen", order: 12 }],
      ["Ink Pencil 1", { tool: "pencil" }],
      ["Ink Highlighter 4 #0", { tool: "highlighter", order: 0 }],
    ] as const) {
      expect(parseInkShapeName(name)).toEqual(expected);
    }
    expect(parseInkShapeName("Shape 3")).toBeUndefined();
    expect(parseInkShapeName("Ink Pen nope")).toBeUndefined();
  });
});
