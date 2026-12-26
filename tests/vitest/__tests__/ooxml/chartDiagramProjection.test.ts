import { describe, expect, it } from "vitest";
import {
  findChartOrDiagramReference,
  projectCachedChart,
  projectCachedDiagram,
} from "@/ooxml/word/chartDiagramProjection.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const C = "http://schemas.openxmlformats.org/drawingml/2006/chart";
const DG = "http://schemas.openxmlformats.org/drawingml/2006/diagram";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

const story = (payload: string): string =>
  `<w:document xmlns:w="${W}" xmlns:a="${A}" xmlns:c="${C}" xmlns:dgm="${DG}" xmlns:r="${R}"><w:body><w:p><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="100" cy="100"/><a:graphic><a:graphicData uri="urn:payload">${payload}</a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p></w:body></w:document>`;

const chartXml = `<?xml version="1.0"?><c:chartSpace xmlns:c="${C}" xmlns:a="${A}"><c:chart><c:title><c:tx><c:rich><a:p><a:r><a:t>Revenue</a:t></a:r></a:p></c:rich></c:tx></c:title><c:plotArea><c:barChart><c:ser><c:tx><c:v>Sales</c:v></c:tx><c:cat><c:numRef><c:numCache><c:pt idx="0"><c:v>2024</c:v></c:pt><c:pt idx="1"><c:v>2025</c:v></c:pt></c:numCache></c:numRef></c:cat><c:val><c:numRef><c:numCache><c:pt idx="0"><c:v>10</c:v></c:pt><c:pt idx="1"><c:v>20</c:v></c:pt></c:numCache></c:numRef></c:val></c:ser></c:barChart></c:plotArea></c:chart></c:chartSpace>`;

const diagramXml = `<?xml version="1.0"?><dgm:dataModel xmlns:dgm="${DG}"><dgm:pt><dgm:prSet loTypeId="hierarchy"/><dgm:t>Root</dgm:t></dgm:pt><dgm:pt><dgm:t>Child</dgm:t></dgm:pt></dgm:dataModel>`;

describe("chart and SmartArt projection (OX-021/022 slice A)", () => {
  it("resolves chart and diagram relationship ids from story XML", () => {
    expect(
      findChartOrDiagramReference(story(`<c:chart r:id="rId5"/>`)),
    ).toEqual({
      kind: "chart",
      relationshipId: "rId5",
    });
    expect(
      findChartOrDiagramReference(
        story(`<dgm:relIds r:dm="rId6" r:lo="rId7" r:qs="rId8" r:cs="rId9"/>`),
      ),
    ).toEqual({
      kind: "diagram",
      relationshipId: "rId6",
    });
    expect(findChartOrDiagramReference(story(""))).toBeUndefined();
  });

  it("finds the first chart or diagram after unrelated drawings", () => {
    const firstDrawing = story("<a:sp/>");
    const secondDrawing = story('<dgm:relIds r:dm="rId12"/>');
    const thirdDrawing = story('<c:chart r:id="rId13"/>');
    const paragraph = (xml: string): string =>
      xml.slice(xml.indexOf("<w:p>"), xml.indexOf("</w:body>"));
    const xml = firstDrawing.replace(
      "</w:body>",
      paragraph(secondDrawing) + paragraph(thirdDrawing) + "</w:body>",
    );
    expect(findChartOrDiagramReference(xml)).toEqual({
      kind: "diagram",
      relationshipId: "rId12",
    });
    expect(
      findChartOrDiagramReference(
        firstDrawing.replace("</w:body>", paragraph(thirdDrawing) + "</w:body>"),
      ),
    ).toEqual({ kind: "chart", relationshipId: "rId13" });
  });

  it("resolves diagram data by namespace rather than literal prefix", () => {
    expect(
      findChartOrDiagramReference(
        story(`<dgm:relIds xmlns:rel="${R}" rel:dm="rId10"/>`),
      ),
    ).toEqual({ kind: "diagram", relationshipId: "rId10" });
  });

  it("does not treat layout or nonstandard diagram attributes as data ids", () => {
    expect(
      findChartOrDiagramReference(
        story('<dgm:relIds dgm:data="wrong" r:lo="rId8"/>'),
      ),
    ).toEqual({ kind: "diagram" });
  });

  it("projects cached chart series without editing the workbook", () => {
    const projected = projectCachedChart(chartXml);
    expect(projected).toMatchObject({
      kind: "chart",
      chartType: "barChart",
      preserveOnly: true,
    });
    expect(projected!.series[0]).toMatchObject({
      name: "Sales",
      values: [10, 20],
    });
  });

  it("projects diagram node texts as read-only", () => {
    expect(projectCachedDiagram(diagramXml)).toMatchObject({
      kind: "diagram",
      nodeTexts: ["Root", "Child"],
      preserveOnly: true,
    });
  });

  it("fails closed on malformed or foreign parts", () => {
    expect(projectCachedChart("<c:chartSpace>")).toBeUndefined();
    expect(projectCachedChart('<a:root xmlns:a="' + A + '"/>')).toBeUndefined();
    expect(projectCachedDiagram("<broken")).toBeUndefined();
    expect(findChartOrDiagramReference("<w:document>")).toBeUndefined();
  });
});
