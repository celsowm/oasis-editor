import { describe, expect, it } from "vitest";
import {
  formatChartDate,
  isDateFormatCode,
} from "@/ooxml/word/nativeChartNumberFormat.js";
import { parseNativeChart } from "@/ooxml/word/nativeChartModel.js";
import { layoutNativeChart } from "@/ooxml/word/nativeChartLayout.js";

describe("OX-021 V date categories", () => {
  it("detects date codes and rejects numeric ones", () => {
    expect(isDateFormatCode("yyyy-mm-dd")).toBe(true);
    expect(isDateFormatCode("d/m/yy")).toBe(true);
    expect(isDateFormatCode("mmm yyyy")).toBe(true);
    expect(isDateFormatCode("0.00")).toBe(false);
    expect(isDateFormatCode('"day" 0')).toBe(false);
    expect(isDateFormatCode("General")).toBe(false);
    expect(isDateFormatCode(undefined)).toBe(false);
  });

  it("formats Excel serials with the 1900 leap-year quirk", () => {
    expect(formatChartDate(1, "yyyy-mm-dd")).toBe("1900-01-01");
    expect(formatChartDate(59, "yyyy-mm-dd")).toBe("1900-02-28");
    expect(formatChartDate(61, "yyyy-mm-dd")).toBe("1900-03-01");
    expect(formatChartDate(44927, "yyyy-mm-dd")).toBe("2023-01-01");
    expect(formatChartDate(45000, "d mmm yy")).toBe("15 Mar 23");
    expect(formatChartDate(45000, "mmmm yyyy")).toBe("March 2023");
    expect(formatChartDate(45000, 'dd"/"mm')).toBe("15/03");
    expect(formatChartDate(45000.75, "yyyy-mm-dd")).toBe("2023-03-15");
  });

  it("returns undefined for out-of-range serials and time codes", () => {
    expect(formatChartDate(0, "yyyy-mm-dd")).toBeUndefined();
    expect(formatChartDate(-5, "yyyy-mm-dd")).toBeUndefined();
    expect(formatChartDate(3_000_000, "yyyy-mm-dd")).toBeUndefined();
    expect(formatChartDate(45000, "yyyy-mm-dd hh:mm")).toBeUndefined();
    expect(formatChartDate(45000, "0.00")).toBeUndefined();
  });

  it("renders an imported dateAx numRef category cache as dates", () => {
    const xml =
      '<?xml version="1.0"?><c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><c:chart><c:plotArea><c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:ser><c:idx val="0"/><c:order val="0"/>' +
      '<c:cat><c:numRef><c:f>Sheet1!$A$2:$A$3</c:f><c:numCache><c:formatCode>yyyy-mm-dd</c:formatCode><c:ptCount val="2"/><c:pt idx="0"><c:v>44927</c:v></c:pt><c:pt idx="1"><c:v>44958</c:v></c:pt></c:numCache></c:numRef></c:cat>' +
      '<c:val><c:numLit><c:ptCount val="2"/><c:pt idx="0"><c:v>1</c:v></c:pt><c:pt idx="1"><c:v>2</c:v></c:pt></c:numLit></c:val></c:ser><c:axId val="1"/><c:axId val="2"/></c:barChart>' +
      '<c:dateAx><c:axId val="1"/></c:dateAx><c:valAx><c:axId val="2"/></c:valAx></c:plotArea></c:chart></c:chartSpace>';
    const parsed = parseNativeChart(xml);
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    expect(parsed.chart.series[0]?.categories?.formatCode).toBe("yyyy-mm-dd");
    const layout = layoutNativeChart(parsed.chart, 400, 300);
    if (layout.kind !== "scene") throw Error(layout.reason);
    expect(layout.scene.categories.map((c) => c.text)).toEqual([
      "2023-01-01",
      "2023-02-01",
    ]);
  });
});

describe("OX-021 V date axis spacing", () => {
  const build = (axis: "dateAx" | "catAx"): string =>
    '<?xml version="1.0"?><c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><c:chart><c:plotArea><c:lineChart><c:grouping val="standard"/><c:ser><c:idx val="0"/><c:order val="0"/>' +
    '<c:cat><c:numRef><c:f>S!$A$2:$A$4</c:f><c:numCache><c:formatCode>yyyy-mm-dd</c:formatCode><c:ptCount val="3"/><c:pt idx="0"><c:v>44927</c:v></c:pt><c:pt idx="1"><c:v>44928</c:v></c:pt><c:pt idx="2"><c:v>44957</c:v></c:pt></c:numCache></c:numRef></c:cat>' +
    '<c:val><c:numLit><c:ptCount val="3"/><c:pt idx="0"><c:v>1</c:v></c:pt><c:pt idx="1"><c:v>2</c:v></c:pt><c:pt idx="2"><c:v>3</c:v></c:pt></c:numLit></c:val></c:ser><c:axId val="1"/><c:axId val="2"/></c:lineChart>' +
    `<c:${axis}><c:axId val="1"/></c:${axis}><c:valAx><c:axId val="2"/></c:valAx></c:plotArea></c:chart></c:chartSpace>`;
  const positions = (axis: "dateAx" | "catAx"): number[] => {
    const parsed = parseNativeChart(build(axis));
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    const layout = layoutNativeChart(parsed.chart, 400, 300);
    if (layout.kind !== "scene") throw Error(layout.reason);
    return layout.scene.categories.map((c) => c.position);
  };

  it("spaces points by date value on a dateAx", () => {
    const [a, b, c] = positions("dateAx");
    // 1 day then 29 days apart: the gaps keep that 1:29 ratio.
    expect((c! - b!) / (b! - a!)).toBeCloseTo(29, 5);
  });

  it("keeps even slots on a text category axis", () => {
    const [a, b, c] = positions("catAx");
    expect(c! - b!).toBeCloseTo(b! - a!, 5);
  });
});
