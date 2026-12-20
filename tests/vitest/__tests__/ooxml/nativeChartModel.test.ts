import { describe, expect, it } from "vitest";
import { parseNativeChart } from "@/ooxml/word/nativeChartModel.js";

const C = "http://schemas.openxmlformats.org/drawingml/2006/chart";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

function xml(group: string, extra = ""): string {
  return `<q:chartSpace xmlns:q="${C}" xmlns:a="${A}" xmlns:r="${R}"><q:chart><q:title><q:tx><q:rich><a:p><a:r><a:t>Revenue</a:t></a:r></a:p></q:rich></q:tx></q:title><q:plotArea>${group}</q:plotArea><q:legend><q:legendPos val="b"/></q:legend></q:chart>${extra}</q:chartSpace>`;
}

function series(body: string, index = 0, order = 0): string {
  return `<q:ser><q:idx val="${index}"/><q:order val="${order}"/><q:tx><q:v>Sales</q:v></q:tx>${body}</q:ser>`;
}

function values(points: string, count = 3): string {
  return `<q:val><q:numRef><q:f>Sheet1!$B$2:$B$4</q:f><q:numCache><q:ptCount val="${count}"/>${points}</q:numCache></q:numRef></q:val>`;
}

function point(index: number, value: string): string {
  return `<q:pt idx="${index}"><q:v>${value}</q:v></q:pt>`;
}

function bar(body: string): string {
  return `<q:barChart><q:barDir val="col"/><q:grouping val="clustered"/>${body}<q:axId val="10"/><q:axId val="20"/></q:barChart>`;
}

describe("native chart model (OX-021 B core)", () => {
  it("preserves sparse indexed categories and values without shifting blanks", () => {
    const categories = `<q:cat><q:strLit><q:ptCount val="3"/>${point(0, "A")}${point(2, "C")}</q:strLit></q:cat>`;
    const result = parseNativeChart(
      xml(
        bar(series(categories + values(point(2, "12") + point(0, "0") + point(1, "")))),
        '<q:externalData r:id="rIdWorkbook"/>',
      ),
    );
    expect(result).toMatchObject({
      kind: "projected",
      chart: {
        kind: "barChart",
        title: "Revenue",
        direction: "col",
        grouping: "clustered",
        legendPosition: "b",
        axisIds: ["10", "20"],
        externalDataRelationshipId: "rIdWorkbook",
        series: [
          {
            index: 0,
            order: 0,
            name: "Sales",
            categories: {
              count: 3,
              points: [{ index: 0, value: "A" }, { index: 2, value: "C" }],
            },
            values: {
              count: 3,
              formula: "Sheet1!$B$2:$B$4",
              points: [
                { index: 0, value: 0 },
                { index: 1, value: null },
                { index: 2, value: 12 },
              ],
            },
          },
        ],
      },
    });
  });

  it("uses series order rather than XML encounter order", () => {
    const result = parseNativeChart(
      xml(bar(series(values(point(0, "1")), 9, 1) + series(values(point(0, "2")), 7, 0))),
    );
    expect(result).toMatchObject({
      kind: "projected",
      chart: { series: [{ index: 7 }, { index: 9 }] },
    });
  });

  it("keeps independent scatter x and y point indices", () => {
    const x = `<q:xVal><q:numLit><q:ptCount val="3"/>${point(2, "4.5")}</q:numLit></q:xVal>`;
    const y = `<q:yVal><q:numLit><q:ptCount val="3"/>${point(2, "-2e1")}</q:numLit></q:yVal>`;
    expect(parseNativeChart(xml(`<q:scatterChart>${series(x + y)}</q:scatterChart>`))).toMatchObject({
      kind: "projected",
      chart: {
        kind: "scatterChart",
        series: [
          { xValues: { points: [{ index: 2, value: 4.5 }] }, values: { points: [{ index: 2, value: -20 }] } },
        ],
      },
    });
  });

  it("does not turn empty or invalid numbers into zero", () => {
    const result = parseNativeChart(xml(bar(series(values(point(0, " ") + point(1, "0x10") + point(2, "0"))))));
    expect(result).toMatchObject({
      kind: "projected",
      chart: { series: [{ values: { points: [{ index: 0, value: null }, { index: 1, value: null }, { index: 2, value: 0 }] } }] },
    });
  });

  it("fails closed on duplicate and out-of-range cache points", () => {
    for (const points of [point(0, "1") + point(0, "2"), point(3, "1"), point(10000, "1")]) {
      expect(parseNativeChart(xml(bar(series(values(points))))).kind).toBe("opaque");
    }
  });

  it("rejects duplicate series identity and unsupported combinations", () => {
    const s = series(values(point(0, "1")));
    expect(parseNativeChart(xml(bar(s + s))).kind).toBe("opaque");
    expect(parseNativeChart(xml(bar(s) + `<q:lineChart>${s}</q:lineChart>`)).kind).toBe("opaque");
    expect(parseNativeChart(xml(`<q:bubbleChart>${s}</q:bubbleChart>`)).kind).toBe("opaque");
  });

  it("rejects missing caches and oversized counts without expanding arrays", () => {
    expect(parseNativeChart(xml(bar(series('<q:val><q:numRef><q:f>Sheet1!A1</q:f></q:numRef></q:val>')))).kind).toBe("opaque");
    expect(parseNativeChart(xml(bar(series(values("", 10001))))).kind).toBe("opaque");
  });

  it("rejects foreign namespaces and DTDs", () => {
    expect(parseNativeChart('<chartSpace xmlns="urn:foreign"/>').kind).toBe("opaque");
    expect(parseNativeChart('<!DOCTYPE q:chartSpace>' + xml(bar(series(values(point(0, "1")))))).kind).toBe("opaque");
  });

  it("parses number formats, data labels and radial configuration", () => {
    const withAxes = `<q:chartSpace xmlns:q="${C}" xmlns:a="${A}" xmlns:r="${R}"><q:chart><q:plotArea>
      <q:barChart><q:barDir val="col"/><q:grouping val="percentStacked"/><q:varyColors val="0"/>
        <q:dLbls><q:numFmt formatCode="0.0%" sourceLinked="0"/><q:dLblPos val="ctr"/><q:showVal val="1"/></q:dLbls>
        ${series(values(point(0, "1")))}
        <q:axId val="10"/><q:axId val="20"/>
      </q:barChart>
      <q:valAx><q:axId val="20"/><q:numFmt formatCode="#,##0.00" sourceLinked="1"/></q:valAx>
    </q:plotArea><q:legend><q:legendPos val="b"/></q:legend></q:chart></q:chartSpace>`;
    expect(parseNativeChart(withAxes)).toMatchObject({
      kind: "projected",
      chart: {
        grouping: "percentStacked",
        numberFormat: "#,##0.00",
        varyColors: false,
        dataLabels: { showValue: true, position: "ctr", formatCode: "0.0%" },
      },
    });
    const deleted = withAxes.replace('<q:showVal val="1"/>', '<q:delete val="1"/><q:showVal val="1"/>');
    // The projected object omits dataLabels rather than exposing undefined.
    const deletedChart = parseNativeChart(deleted);
    if (deletedChart.kind === "projected") {
      expect(deletedChart.chart.dataLabels).toBeUndefined();
    }
    const linkedLabels = withAxes.replace(
      '<q:numFmt formatCode="0.0%" sourceLinked="0"/>',
      '<q:numFmt formatCode="0.0%" sourceLinked="1"/>',
    );
    expect(parseNativeChart(linkedLabels)).toMatchObject({
      kind: "projected",
      chart: { dataLabels: { formatCode: "0.0%" } },
    });
    const radial = xml(`<q:doughnutChart><q:firstSliceAng val="90"/><q:holeSize val="25"/>${series(values(point(0, "1")))}</q:doughnutChart>`);
    expect(parseNativeChart(radial)).toMatchObject({
      kind: "projected",
      chart: { firstSliceAngle: 90, holeSize: 25 },
    });
  });

  it("uses a series number format when the value axis has none", () => {
    const model = xml(bar(series(`<q:numFmt formatCode="0.0%" sourceLinked="0"/>` + values(point(0, "1")))));
    expect(parseNativeChart(model)).toMatchObject({
      kind: "projected",
      chart: { numberFormat: "0.0%", series: [{ formatCode: "0.0%" }] },
    });
  });

  it("parses scatter style and ignores unknown values", () => {
    const model = xml(`<q:scatterChart><q:scatterStyle val="marker"/>${series('<q:xVal><q:numLit><q:pt idx="0"><q:v>1</q:v></q:pt></q:numLit></q:xVal><q:yVal><q:numLit><q:pt idx="0"><q:v>2</q:v></q:pt></q:numLit></q:yVal>')}</q:scatterChart>`);
    expect(parseNativeChart(model)).toMatchObject({
      kind: "projected",
      chart: { kind: "scatterChart", scatterStyle: "marker" },
    });
    expect(parseNativeChart(model.replace('val="marker"', 'val="d3"'))).toMatchObject({
      kind: "projected",
      chart: { kind: "scatterChart" },
    });
  });
});
