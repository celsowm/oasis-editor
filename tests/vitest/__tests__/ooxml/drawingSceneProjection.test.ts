import { describe, expect, it } from "vitest";
import { projectDrawingScene } from "@/ooxml/word/drawingSceneProjection.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const WP = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const PIC = "http://schemas.openxmlformats.org/drawingml/2006/picture";
const WPS = "http://schemas.microsoft.com/office/word/2010/wordprocessingShape";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const CHART = "http://schemas.openxmlformats.org/drawingml/2006/chart";

const story = (drawing: string): string =>
  `<w:document xmlns:w="${W}" xmlns:wp="${WP}" xmlns:a="${A}" xmlns:pic="${PIC}" xmlns:wps="${WPS}" xmlns:r="${R}" xmlns:c="${CHART}"><w:body><w:p><w:r>${drawing}</w:r></w:p></w:body></w:document>`;

describe("DrawingML typed projection (OX-020 slice B)", () => {
  it("projects a picture with transform, crop and relationship id", () => {
    const [node] = projectDrawingScene(
      story(`<w:drawing><wp:inline><wp:extent cx="914400" cy="685800"/><a:graphic><a:graphicData uri="${PIC}"><pic:pic><pic:spPr><a:xfrm rot="90" flipH="1"><a:off x="10" y="20"/></a:xfrm><a:prstGeom prst="rect"/><a:blip r:embed="rId3"><a:srcRect l="1000" t="2000" r="3000" b="4000"/></a:blip></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing>`),
    );
    expect(node).toMatchObject({
      kind: "image",
      relationshipId: "rId3",
      presetGeometry: "rect",
      transform: {
        offsetX: 10,
        offsetY: 20,
        extentX: 914400,
        extentY: 685800,
        rotation: 90,
        flipH: true,
      },
      crop: { left: 1000, top: 2000, right: 3000, bottom: 4000 },
    });
  });

  it("projects nested groups and connectors recursively", () => {
    const [node] = projectDrawingScene(
      story(`<w:drawing><wp:inline><wp:extent cx="100" cy="100"/><a:graphic><a:graphicData uri="${A}"><a:grpSp><a:grpSpPr><a:xfrm flipV="1"/></a:grpSpPr><pic:pic><pic:spPr><a:blip r:embed="rId4"/></pic:spPr></pic:pic><a:cxnSp><a:spPr><a:prstGeom prst="line"/></a:spPr></a:cxnSp></a:grpSp></a:graphicData></a:graphic></wp:inline></w:drawing>`),
    );
    expect(node?.kind).toBe("group");
    if (node?.kind !== "group") throw new Error("Expected group");
    expect(node.children.map((child) => child.kind)).toEqual([
      "image",
      "connector",
    ]);
    expect(node.children[1]).toMatchObject({ presetGeometry: "line" });
    expect(node.transform.flipV).toBe(true);
  });

  it("projects text boxes and keeps chart payloads opaque", () => {
    const [textBox] = projectDrawingScene(
      story(`<w:drawing><wp:inline><wp:extent cx="100" cy="50"/><a:graphic><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:wsp><wps:bodyPr wrap="square" anchor="ctr" vert="horz"/><wps:txbx><w:txbxContent><w:p><w:r><w:t>Hello</w:t></w:r></w:p></w:txbxContent></wps:txbx></wps:wsp></a:graphicData></a:graphic></wp:inline></w:drawing>`),
    );
    expect(textBox).toMatchObject({
      kind: "textBox",
      text: "Hello",
      bodyProperties: { wrap: "square", anchor: "ctr", vertical: "horz" },
    });
    const [chart] = projectDrawingScene(
      story(`<w:drawing><wp:inline><wp:extent cx="100" cy="50"/><a:graphic><a:graphicData uri="${CHART}"><c:chart r:id="rId8"/></a:graphicData></a:graphic></wp:inline></w:drawing>`),
    );
    expect(chart?.kind).toBe("opaque");
    if (chart?.kind !== "opaque") throw new Error("Expected opaque chart");
    expect(chart.reason).toContain("chart");
  });

  it("fails closed on malformed story XML", () => {
    expect(projectDrawingScene("<w:document>")).toEqual([]);
    expect(projectDrawingScene(story("<w:br/>"))).toEqual([]);
  });
});
