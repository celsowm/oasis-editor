import { describe, expect, it } from "vitest";
import { hitTestCachedSmartArtNode } from "@/ooxml/word/smartArtCachedHitTest.js";
import type {
  CachedSmartArtScene,
  CachedSmartArtShape,
} from "@/ooxml/word/smartArtCachedScene.js";
import {
  polygon,
  rectSegments,
  roundRectSegments,
} from "@/layoutProjection/presetGeometry/primitives.js";

function shape(
  id: string,
  path: CachedSmartArtShape["path"],
  text = true,
): CachedSmartArtShape {
  return {
    modelId: "pres-" + id,
    logicalId: id,
    path,
    fill: "#336699",
    lineWidth: 1,
    text: text
      ? {
          box: { x: 0, y: 0, width: 100, height: 100 },
          anchor: "ctr",
          wrap: true,
          paragraphs: [
            {
              text: id,
              align: "ctr",
              size: 14,
              family: "Arial",
              color: "#fff",
              bold: false,
              italic: false,
              lineSpacing: 1,
              before: 0,
              after: 0,
            },
          ],
        }
      : undefined,
  };
}
function scene(...shapes: CachedSmartArtShape[]): CachedSmartArtScene {
  return { width: 100, height: 100, shapes };
}
describe("cached SmartArt shape hit geometry", () => {
  it("tests rounded corners and curved geometry at local coordinates rather than bounding boxes", () => {
    const s = scene(shape("node", roundRectSegments(10, 10, 80, 80, 20)));
    const eligible = new Set(["node"]);
    expect(
      hitTestCachedSmartArtNode(s, { x: 11, y: 11 }, eligible),
    ).toBeUndefined();
    expect(hitTestCachedSmartArtNode(s, { x: 20, y: 20 }, eligible)).toBe(
      "node",
    );
    expect(hitTestCachedSmartArtNode(s, { x: 50, y: 50 }, eligible)).toBe(
      "node",
    );
    expect(
      hitTestCachedSmartArtNode(s, { x: 95, y: 95 }, eligible),
    ).toBeUndefined();
    expect(
      hitTestCachedSmartArtNode(s, { x: NaN, y: 0 }, eligible),
    ).toBeUndefined();
  });
  it("uses non-zero winding for compound numeric paths, including holes", () => {
    const outer = rectSegments(0, 0, 100, 100);
    const inner = polygon([
      [25, 25],
      [25, 75],
      [75, 75],
      [75, 25],
    ]);
    const s = scene(shape("ring", [...outer, ...inner]));
    expect(
      hitTestCachedSmartArtNode(s, { x: 15, y: 15 }, new Set(["ring"])),
    ).toBe("ring");
    expect(
      hitTestCachedSmartArtNode(s, { x: 50, y: 50 }, new Set(["ring"])),
    ).toBeUndefined();
  });
  it("honors paint order, excludes decorative and ineligible shapes, and blocks click-through on strokes", () => {
    const a = shape("bottom", rectSegments(0, 0, 90, 90));
    const b = shape("top", rectSegments(40, 40, 50, 50));
    const arrow = shape(
      "decoration",
      polygon([
        [20, 20],
        [80, 20],
        [80, 30],
        [90, 25],
        [80, 10],
        [80, 20],
      ]),
      false,
    );
    const eligible = new Set(["bottom", "top"]);
    expect(
      hitTestCachedSmartArtNode(scene(a, b), { x: 55, y: 55 }, eligible),
    ).toBe("top");
    expect(
      hitTestCachedSmartArtNode(
        scene(a, b),
        { x: 55, y: 55 },
        new Set(["bottom"]),
      ),
    ).toBeUndefined();
    expect(
      hitTestCachedSmartArtNode(scene(a, arrow), { x: 85, y: 25 }, eligible),
    ).toBeUndefined();
    expect(
      hitTestCachedSmartArtNode(scene(a, arrow), { x: 35, y: 35 }, eligible),
    ).toBe("bottom");
    const line = {
      ...shape(
        "line",
        [
          { type: "move", x: 0, y: 50 },
          { type: "line", x: 100, y: 50 },
        ],
        false,
      ),
      fill: undefined,
      stroke: "#123456",
      lineWidth: 4,
    };
    expect(
      hitTestCachedSmartArtNode(scene(a, line), { x: 30, y: 50 }, eligible),
    ).toBeUndefined();
    expect(
      hitTestCachedSmartArtNode(scene(a, line), { x: 30, y: 60 }, eligible),
    ).toBe("bottom");
  });
});
