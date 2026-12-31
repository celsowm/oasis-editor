import { describe, expect, it } from "vitest";
import type { EditorPageSettings } from "@/core/model.js";
import { resolveFloatingObjectRect } from "@/layoutProjection/floatingObjects.js";
import { EMU_PER_PX } from "@/core/units.js";

const pageSettings: EditorPageSettings = {
  width: 800,
  height: 1000,
  margins: {
    top: 80,
    right: 90,
    bottom: 100,
    left: 70,
    header: 40,
    footer: 40,
    gutter: 0,
  },
};

function rect(
  positionH: { relativeFrom?: string; align?: string; offset?: number },
  positionV: { relativeFrom?: string; align?: string; offset?: number },
  pageIndex = 0,
) {
  return resolveFloatingObjectRect({
    object: {
      width: 40,
      height: 30,
      floating: { type: "floating", positionH, positionV },
    },
    pageSettings,
    contentLeft: 70,
    contentTop: 80,
    contentWidth: 640,
    paragraphTop: 200,
    lineTop: 220,
    anchorLeft: 120,
    pageIndex,
  });
}

describe("floating anchor coordinate references", () => {
  it("resolves page, column, character and line references", () => {
    expect(
      rect(
        { relativeFrom: "page", align: "right" },
        { relativeFrom: "page", align: "bottom" },
      ),
    ).toMatchObject({ x: 760, y: 970 });
    expect(
      rect(
        { relativeFrom: "character", offset: 5 * EMU_PER_PX },
        { relativeFrom: "line", offset: 7 * EMU_PER_PX },
      ),
    ).toMatchObject({ x: 125, y: 227 });
    expect(
      rect(
        { relativeFrom: "column", align: "center" },
        { relativeFrom: "paragraph", offset: 12 * EMU_PER_PX },
      ),
    ).toMatchObject({ x: 370, y: 212 });
  });

  it("resolves left/right and top/bottom margin strips", () => {
    expect(
      rect(
        { relativeFrom: "leftMargin", align: "right" },
        { relativeFrom: "topMargin", align: "bottom" },
      ),
    ).toMatchObject({ x: 30, y: 50 });
    expect(
      rect(
        { relativeFrom: "rightMargin", align: "right" },
        { relativeFrom: "bottomMargin", align: "bottom" },
      ),
    ).toMatchObject({ x: 760, y: 970 });
    expect(
      rect(
        { relativeFrom: "leftMargin", offset: 4 * EMU_PER_PX },
        { relativeFrom: "topMargin", offset: 6 * EMU_PER_PX },
      ),
    ).toMatchObject({ x: 4, y: 6 });
  });

  it("mirrors inside/outside margin references on facing pages", () => {
    expect(
      rect(
        { relativeFrom: "insideMargin", align: "left" },
        { relativeFrom: "insideMargin", align: "top" },
        0,
      ),
    ).toMatchObject({ x: 0, y: 0 });
    expect(
      rect(
        { relativeFrom: "insideMargin", align: "left" },
        { relativeFrom: "insideMargin", align: "top" },
        1,
      ),
    ).toMatchObject({ x: 710, y: 900 });
    expect(
      rect(
        { relativeFrom: "outsideMargin", align: "left" },
        { relativeFrom: "outsideMargin", align: "top" },
        0,
      ),
    ).toMatchObject({ x: 710, y: 900 });
    expect(
      rect(
        { relativeFrom: "outsideMargin", align: "left" },
        { relativeFrom: "outsideMargin", align: "top" },
        1,
      ),
    ).toMatchObject({ x: 0, y: 0 });
  });
});
