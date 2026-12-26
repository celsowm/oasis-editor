import { describe, expect, it } from "vitest";
import { projectDiagramGraph } from "@/ooxml/word/diagramGraph.js";

const DG = "http://schemas.openxmlformats.org/drawingml/2006/diagram";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";

const model = (points: string, connections = ""): string =>
  `<d:dataModel xmlns:d="${DG}" xmlns:a="${A}"><d:ptLst>${points}</d:ptLst><d:cxnLst>${connections}</d:cxnLst></d:dataModel>`;

const root = '<d:pt modelId="0" type="doc"/>';
const node = '<d:pt modelId="1"/>';
const edge =
  '<d:cxn modelId="2" srcId="0" destId="1" srcOrd="3" destOrd="0"/>';

describe("SmartArt data graph (OX-022 B1)", () => {
  it("preserves identities, defaults, connection order and paragraph text", () => {
    const label = '<d:pt modelId="1"><d:t><a:p><a:r><a:t>Legal </a:t></a:r><a:r><a:t>team</a:t></a:r></a:p><a:p><a:r><a:t>RJ</a:t></a:r></a:p></d:t></d:pt>';
    expect(projectDiagramGraph(model(root + label, edge))).toEqual({
      points: [
        { id: "0", type: "doc", text: "" },
        { id: "1", type: "node", text: "Legal team\nRJ" },
      ],
      connections: [
        {
          id: "2",
          type: "parOf",
          sourceId: "0",
          destinationId: "1",
          sourceOrder: 3,
          destinationOrder: 0,
        },
      ],
      preserveOnly: true,
    });
  });

  it("keeps presentation links and their explicit types", () => {
    const presentation = '<d:pt modelId="3" type="pres"/>';
    const link = '<d:cxn modelId="4" type="presOf" srcId="1" destId="3"/>';
    expect(
      projectDiagramGraph(model(root + node + presentation, edge + link))
        ?.connections[1],
    ).toEqual({
      id: "4",
      type: "presOf",
      sourceId: "1",
      destinationId: "3",
    });
  });

  it("refuses duplicate point and connection identities", () => {
    expect(projectDiagramGraph(model(root + node + node))).toBeUndefined();
    expect(
      projectDiagramGraph(model(root + node, edge + edge)),
    ).toBeUndefined();
  });

  it("refuses dangling references and invalid ordinal values", () => {
    expect(projectDiagramGraph(model(root, edge))).toBeUndefined();
    for (const invalid of ["-1", "1.5", "4294967296", "NaN", ""]) {
      expect(
        projectDiagramGraph(
          model(root + node, edge.replace('srcOrd="3"', `srcOrd="${invalid}"`)),
        ),
      ).toBeUndefined();
    }
  });

  it("does not collect points from nested extension content", () => {
    const extra = '<d:extLst><d:pt modelId="99"/></d:extLst>';
    const xml = model(root + node, edge).replace(
      "</d:dataModel>",
      extra + "</d:dataModel>",
    );
    expect(projectDiagramGraph(xml)?.points.map((point) => point.id)).toEqual([
      "0",
      "1",
    ]);
  });

  it("rejects malformed, incomplete and oversized input without truncating", () => {
    expect(projectDiagramGraph("<d:dataModel>")).toBeUndefined();
    expect(
      projectDiagramGraph(model(root).replace("<d:cxnLst></d:cxnLst>", "")),
    ).toBeUndefined();
    expect(
      projectDiagramGraph(
        model(Array.from({ length: 1001 }, (_, i) => `<d:pt modelId="${i}"/>`).join("")),
      ),
    ).toBeUndefined();
    expect(projectDiagramGraph("<!DOCTYPE x>" + model(root))).toBeUndefined();
  });
});
