import { describe, expect, it } from "vitest";
import { formatChartNumber } from "@/ooxml/word/nativeChartNumberFormat.js";

describe("native chart number formats (OX-021 C3)", () => {
  it("supports common decimal, grouping, currency and percent codes", () => {
    expect(formatChartNumber(1234.5, "#,##0")).toBe("1,235");
    expect(formatChartNumber(1234.5, "#,##0.00")).toBe("1,234.50");
    expect(formatChartNumber(-12.345, "0.00")).toBe("-12.35");
    expect(formatChartNumber(0.125, "0.0%")).toBe("12.5%");
    expect(formatChartNumber(12.5, "$#,##0.00")).toBe("$12.50");
    expect(formatChartNumber(5, '"kg "0.0')).toBe("kg 5.0");
  });

  it("uses explicit negative and zero sections", () => {
    expect(formatChartNumber(-5, "0.00;(0.00);-")).toBe("(5.00)");
    expect(formatChartNumber(0, "0.00;(0.00);-")).toBe("-");
    expect(formatChartNumber(0, "0.00")).toBe("0.00");
  });

  it("supports scientific codes and falls back safely", () => {
    expect(formatChartNumber(1234.5, "0.00E+00")).toBe("1.23E+03");
    expect(formatChartNumber(0.0025, "0.0E-00")).toBe("2.5E-03");
    expect(formatChartNumber(12.3456)).toBe("12.35");
    expect(formatChartNumber(12.3456, "General")).toBe("12.35");
    expect(formatChartNumber(1, '0.00"broken')).toBe("1");
    expect(formatChartNumber(NaN, "0.00")).toBe("");
    expect(formatChartNumber(1, "0.0000000000000000000000000")).toBe("1");
  });
});
