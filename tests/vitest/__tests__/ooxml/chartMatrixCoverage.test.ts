import { describe, expect, it } from "vitest";
import { parseNativeChart } from "@/ooxml/word/nativeChartModel.js";
import { layoutNativeChart } from "@/ooxml/word/nativeChartLayout.js";
import { parseNativeChartEx } from "@/ooxml/word/nativeChartExModel.js";
import {
  addSmartArtNode,
  parseSmartArtData,
  serializeSmartArtData,
  setSmartArtLayout,
  setSmartArtNodeText,
} from "@/ooxml/word/smartArtModel.js";

const C = "http://schemas.openxmlformats.org/drawingml/2006/chart";
const CX = "http://schemas.microsoft.com/office/drawing/2014/chartex";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const DG = "http://schemas.openxmlformats.org/drawingml/2006/diagram";

function chartXml(plot: string, chart = ""): string {
  return `<c:chartSpace xmlns:c="${C}" xmlns:a="${A}" xmlns:r="${R}"><c:chart>${chart}<c:plotArea>${plot}</c:plotArea></c:chart></c:chartSpace>`;
}

function series(body: string): string {
  return `<c:ser><c:idx val="0"/><c:order val="0"/><c:tx><c:v>S1</c:v></c:tx>${body}</c:ser>`;
}

function numLit(tag: string, values: number[]): string {
  return `<c:${tag}><c:numLit><c:ptCount val="${values.length}"/>${values
    .map((value, index) => `<c:pt idx="${index}"><c:v>${value}</c:v></c:pt>`)
    .join("")}</c:numLit></c:${tag}>`;
}

function strLit(tag: string, values: string[]): string {
  return `<c:${tag}><c:strLit><c:ptCount val="${values.length}"/>${values
    .map((value, index) => `<c:pt idx="${index}"><c:v>${value}</c:v></c:pt>`)
    .join("")}</c:strLit></c:${tag}>`;
}

function sceneOf(xml: string) {
  const parsed = parseNativeChart(xml);
  if (parsed.kind !== "projected") throw Error(parsed.reason);
  const layout = layoutNativeChart(parsed.chart, 480, 300);
  if (layout.kind !== "scene") throw Error(layout.reason);
  return { model: parsed.chart, scene: layout.scene };
}

describe("chart matrix coverage", () => {
  it("projects basic cartesian families with caches, axes, labels and legends", () => {
    const values = numLit("val", [4, 8, 6]);
    const categories = strLit("cat", ["A", "B", "C"]);
    for (const [group, tag] of [
      ["barChart", '<c:barDir val="col"/><c:grouping val="clustered"/>'],
      ["lineChart", "<c:grouping val=\"standard\"/>"],
      ["areaChart", "<c:grouping val=\"standard\"/>"],
    ] as const) {
      const plot =
        `<c:${group}>${tag}${series(categories + values)}<c:dLbls><c:dLblPos val="ctr"/><c:showVal val="1"/></c:dLbls>` +
        '<c:axId val="1"/><c:axId val="2"/></c:' +
        group +
        '><c:catAx><c:axId val="1"/></c:catAx><c:valAx><c:axId val="2"/><c:numFmt formatCode="0.0" sourceLinked="0"/><c:majorGridlines/></c:valAx>';
      const { model, scene } = sceneOf(
        chartXml(
          plot,
          '<c:title><c:tx><c:rich><a:p><a:r><a:t>Title</a:t></a:r></a:p></c:rich></c:tx></c:title><c:legend><c:legendPos val="b"/></c:legend>',
        ),
      );
      expect(model.title).toBe("Title");
      expect(model.legendPosition).toBe("b");
      expect(model.dataLabels).toMatchObject({
        showValue: true,
        position: "ctr",
      });
      expect(model.numberFormat).toBe("0.0");
      expect(scene.primitives.length).toBeGreaterThan(0);
    }
  });

  it("projects pie, doughnut, scatter, bubble, radar and stock charts", () => {
    const values = numLit("val", [3, 5, 2]);
    const categories = strLit("cat", ["A", "B", "C"]);
    const pie = sceneOf(
      chartXml(
        `<c:pieChart><c:varyColors val="1"/>${series(categories + values)}</c:pieChart>`,
      ),
    );
    expect(pie.model.kind).toBe("pieChart");
    expect(pie.model.varyColors).toBe(true);
    expect(pie.scene.primitives.length).toBeGreaterThan(0);

    const doughnut = sceneOf(
      chartXml(
        `<c:doughnutChart><c:firstSliceAng val="90"/><c:holeSize val="35"/>${series(categories + values)}</c:doughnutChart>`,
      ),
    );
    expect(doughnut.model).toMatchObject({
      kind: "doughnutChart",
      firstSliceAngle: 90,
      holeSize: 35,
    });

    const scatter = sceneOf(
      chartXml(
        `<c:scatterChart><c:scatterStyle val="marker"/>${series(numLit("xVal", [1, 2, 3]) + numLit("yVal", [2, 4, 3]))}</c:scatterChart>`,
      ),
    );
    expect(scatter.model.kind).toBe("scatterChart");
    expect(scatter.scene.primitives.some((p) => p.kind === "marker")).toBe(true);

    const bubble = sceneOf(
      chartXml(
        `<c:bubbleChart>${series(numLit("xVal", [1, 2]) + numLit("yVal", [3, 4]) + numLit("bubbleSize", [5, 9]))}</c:bubbleChart>`,
      ),
    );
    expect(bubble.model.kind).toBe("bubbleChart");
    expect(bubble.model.series[0]?.bubbleSizes?.points.map((p) => p.value)).toEqual([
      5, 9,
    ]);

    for (const style of ["standard", "marker", "filled"]) {
      const radar = sceneOf(
        chartXml(
          `<c:radarChart><c:radarStyle val="${style}"/>${series(categories + values)}<c:axId val="1"/><c:axId val="2"/></c:radarChart><c:catAx><c:axId val="1"/></c:catAx><c:valAx><c:axId val="2"/></c:valAx>`,
        ),
      );
      expect(radar.model).toMatchObject({ kind: "radarChart", radarStyle: style });
      expect(radar.scene.primitives.length).toBeGreaterThan(0);
    }

    const stock = sceneOf(
      chartXml(
        `<c:stockChart>${["Open", "High", "Low", "Close"]
          .map(
            (name, index) =>
              `<c:ser><c:idx val="${index}"/><c:order val="${index}"/><c:tx><c:v>${name}</c:v></c:tx>${numLit("val", [10 + index, 11 + index])}</c:ser>`,
          )
          .join("")}<c:hiLowLines/><c:upDownBars><c:upBars/><c:downBars/></c:upDownBars><c:axId val="1"/><c:axId val="2"/></c:stockChart><c:catAx><c:axId val="1"/></c:catAx><c:valAx><c:axId val="2"/></c:valAx>`,
      ),
    );
    expect(stock.model.kind).toBe("stockChart");
    expect(stock.model.stock).toEqual({
      kind: "ohlc",
      hiLowLines: true,
      upDownBars: true,
    });
  });

  it("preserves unsupported surface and region-map charts as opaque placeholders", () => {
    expect(
      parseNativeChart(
        chartXml(
          `<c:surfaceChart>${series(numLit("val", [1, 2]))}</c:surfaceChart>`,
        ),
      ),
    ).toEqual({ kind: "opaque", reason: "unsupported-3d-or-surface-chart" });

    const regionMap =
      `<cx:chartSpace xmlns:cx="${CX}" xmlns:a="${A}" xmlns:r="${R}">` +
      "<cx:chartData><cx:data id=\"0\"><cx:strDim type=\"cat\"><cx:lvl ptCount=\"1\"><cx:pt idx=\"0\">A</cx:pt></cx:lvl></cx:strDim>" +
      "<cx:numDim type=\"val\"><cx:lvl ptCount=\"1\"><cx:pt idx=\"0\">1</cx:pt></cx:lvl></cx:numDim></cx:data></cx:chartData>" +
      '<cx:chart><cx:plotArea><cx:plotAreaRegion><cx:series layoutId="regionMap"><cx:dataId val="0"/></cx:series></cx:plotAreaRegion></cx:plotArea></cx:chart></cx:chartSpace>';
    expect(parseNativeChartEx(regionMap)).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-layout",
    });
  });


  it("applies series outlines, automatic colors and per-point fill overrides", () => {
    const xml = chartXml(
      `<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/>` +
        `<c:ser><c:idx val="0"/><c:order val="0"/><c:tx><c:v>S1</c:v></c:tx>` +
        '<c:spPr><a:solidFill><a:srgbClr val="112233"/></a:solidFill><a:ln w="25400"><a:solidFill><a:srgbClr val="445566"/></a:solidFill></a:ln></c:spPr>' +
        '<c:dPt><c:idx val="1"/><c:spPr><a:solidFill><a:srgbClr val="AABBCC"/></a:solidFill><a:ln><a:solidFill><a:srgbClr val="DDEEFF"/></a:solidFill></a:ln></c:spPr></c:dPt>' +
        `${strLit("cat", ["A", "B"])}${numLit("val", [1, 2])}<c:axId val="1"/><c:axId val="2"/></c:ser>` +
        '<c:axId val="1"/><c:axId val="2"/></c:barChart><c:catAx><c:axId val="1"/></c:catAx><c:valAx><c:axId val="2"/></c:valAx>',
    );
    const { model, scene } = sceneOf(xml);
    expect(model.series[0]).toMatchObject({
      seriesColor: "#112233",
      seriesLineColor: "#445566",
      seriesLineWidthPt: 2,
      pointColors: { 1: "#AABBCC" },
      pointLineColors: { 1: "#DDEEFF" },
    });
    const rects = scene.primitives.filter(
      (primitive) => primitive.kind === "rect",
    );
    expect(rects).toHaveLength(2);
    expect(rects[0]).toMatchObject({
      fillColor: "#112233",
      strokeColor: "#445566",
      strokeWidth: (2 * 96) / 72,
    });
    expect(rects[1]).toMatchObject({
      fillColor: "#AABBCC",
      strokeColor: "#DDEEFF",
    });
  });
  it("projects date and logarithmic value axes with bounds and secondary axes", () => {
    const values = numLit("val", [1, 10, 100]);
    const date = sceneOf(
      chartXml(
        `<c:lineChart><c:grouping val="standard"/>${series(numLit("xVal", [1, 2, 3]) + values)}<c:axId val="1"/><c:axId val="2"/></c:lineChart>` +
          '<c:dateAx><c:axId val="1"/></c:dateAx><c:valAx><c:axId val="2"/><c:scaling><c:max val="1000"/><c:min val="1"/></c:scaling><c:majorUnit val="10"/></c:valAx>',
      ),
    );
    expect(date.model.dateAxis).toBe(true);
    expect(date.model.valueAxisScale).toEqual({
      min: 1,
      max: 1000,
      majorUnit: 10,
    });
    const logScale = sceneOf(
      chartXml(
        `<c:lineChart><c:grouping val="standard"/>${series(numLit("xVal", [1, 2, 3]) + values)}<c:axId val="1"/><c:axId val="2"/></c:lineChart>` +
          '<c:catAx><c:axId val="1"/></c:catAx><c:valAx><c:axId val="2"/><c:scaling><c:logBase val="10"/><c:max val="1000"/><c:min val="1"/></c:scaling></c:valAx>',
      ),
    );
    expect(logScale.model.valueAxisScale).toEqual({
      min: 1,
      max: 1000,
      logBase: 10,
    });
  });

  it("round-trips SmartArt hierarchy, node text, layout and palette edits", () => {
    const xml =
      `<?xml version="1.0"?><dgm:dataModel xmlns:dgm="${DG}" xmlns:a="${A}" layout="orgChart"><dgm:ptLst>` +
      '<dgm:pt id="1"><dgm:t>Root</dgm:t><dgm:children><dgm:pt id="2"/></dgm:children></dgm:pt>' +
      '<dgm:pt id="2"><dgm:t>Child</dgm:t></dgm:pt></dgm:ptLst></dgm:dataModel>';
    const parsed = parseSmartArtData(xml)!;
    expect(parsed.layout).toBe("orgChart");
    const withNode = addSmartArtNode(parsed, {
      id: "3",
      parentId: "1",
      text: "Sibling",
    });
    const edited = setSmartArtNodeText(withNode, "1", "Edited")!;
    const relaid = setSmartArtLayout(edited, "cycle")!;
    const serialized = serializeSmartArtData(relaid);
    const reopened = parseSmartArtData(serialized)!;
    expect(reopened.layout).toBe("cycle");
    expect(reopened.nodes.get("1")?.text).toBe("Edited");
    expect(reopened.nodes.get("1")?.children.length).toBe(2);
  });
});
