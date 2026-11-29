import { describe, expect, it } from "vitest";
import {
  inventoryDrawingScene,
  type DrawingSceneObject,
} from "@/ooxml/word/drawingSceneInventory.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const WP = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const PIC = "http://schemas.openxmlformats.org/drawingml/2006/picture";
const C = "http://schemas.openxmlformats.org/drawingml/2006/chart";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

const story = (body: string): string =>
  `<w:document xmlns:w="${W}" xmlns:wp="${WP}" xmlns:a="${A}" xmlns:pic="${PIC}" xmlns:c="${C}" xmlns:r="${R}"><w:body>${body}</w:body></w:document>`;

const picture = `<w:p><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="914400" cy="685800"/><wp:docPr id="1" name="Picture 1"/><a:graphic><a:graphicData uri="${PIC}"><pic:pic><pic:blipFill><a:blip r:embed="rId7"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
const chart = `<w:p><w:r><w:drawing><wp:inline><wp:extent cx="1828800" cy="1143000"/><a:graphic><a:graphicData uri="${C}"><c:chart r:id="rId9"/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
const group = `<w:p><w:r><w:drawing><wp:inline><wp:extent cx="2286000" cy="2286000"/><a:graphic><a:graphicData uri="${A}"><a:grpSp><a:xfrm rot="5400000" flipH="1"><a:off x="0" y="0"/><a:ext cx="100" cy="100"/></a:xfrm><a:cxnSp><a:xfrm flipV="1"/></a:cxnSp></a:grpSp></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;

describe("DrawingML scene inventory (OX-020 slice A)", () => {
  it("classifies drawing objects without projecting or fetching targets", () => {
    const items = inventoryDrawingScene(story(picture + chart + group));
    expect(items.map((item) => item.kind)).toEqual([
      "image",
      "chart",
      "group",
      "connector",
    ]);
    expect(items.map((item) => item.ordinal)).toEqual([0, 1, 2, 3]);
    expect(items[0]!.relationshipIds).toEqual(["rId7"]);
    expect(items[1]!.relationshipIds).toEqual(["rId9"]);
    expect(items[0]!.geometry).toMatchObject({
      widthEmu: 914400,
      heightEmu: 685800,
    });
    expect(items[2]!.geometry).toMatchObject({
      widthEmu: 2286000,
      heightEmu: 2286000,
      rotation: 5400000,
      flipH: true,
    });
    expect(items[3]!.geometry.flipV).toBe(true);
  });

  it("marks only typed paths as editable and keeps stable signatures", () => {
    const items = inventoryDrawingScene(story(picture + chart + group));
    expect(items.map((item) => item.preserveOnly)).toEqual([
      false,
      true,
      true,
      true,
    ]);
    const again = inventoryDrawingScene(story(picture + chart + group));
    expect(again.map((item) => item.signature)).toEqual(
      items.map((item) => item.signature),
    );
    const byKind = new Map<DrawingSceneObject["kind"], DrawingSceneObject>(
      items.map((item) => [item.kind, item]),
    );
    expect(byKind.get("image")!.signature).not.toBe(
      byKind.get("chart")!.signature,
    );
  });

  it("fails closed on malformed story XML", () => {
    expect(inventoryDrawingScene("<w:document><w:body>")).toEqual([]);
    expect(inventoryDrawingScene(story("<w:p/>"))).toEqual([]);
  });
});
