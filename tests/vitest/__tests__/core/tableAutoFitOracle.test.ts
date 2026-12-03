import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  distributeAutoFitWidths,
  scaleWidthsToAvailable,
} from "@/core/tableAutoFit.js";

type Expected = Record<string, Array<{ grid: number[] }>>;
const expected = JSON.parse(
  readFileSync("scripts/wordcraft-oracle/expected.json", "utf8"),
) as Expected;

const twipsToPt = (twips: number): number => twips / 20;
const oracleGrid = (name: string): number[] =>
  expected[name]![0]!.grid.map(twipsToPt);
// Oracle usable width for the fixtures: three 3120-twip columns (window mode).
const AVAILABLE_PT = twipsToPt(3 * 3120);
const FLOOR_PT = twipsToPt(456);
const within1px = (a: number, b: number): boolean => Math.abs(a - b) <= 0.75;

describe("AutoFit against WordCraft oracle fixtures", () => {
  it.each(["autofit_short", "autofit_one_wide", "autofit_empty"])(
    "%s: content that fits keeps its natural widths (<= 1px)",
    (name) => {
      const natural = oracleGrid(name);
      const result = distributeAutoFitWidths(
        natural.map((width) => ({
          min: Math.min(width, FLOOR_PT),
          max: width,
        })),
        AVAILABLE_PT,
        FLOOR_PT,
      );
      natural.forEach((width, index) => {
        expect(within1px(result[index]!, width)).toBe(true);
      });
    },
  );

  it("autofit_empty: empty columns sit at the 456-twip floor", () => {
    const result = distributeAutoFitWidths(
      [0, 1, 2].map(() => ({ min: 0, max: 0 })),
      AVAILABLE_PT,
      FLOOR_PT,
    );
    result.forEach((width, index) => {
      expect(within1px(width, oracleGrid("autofit_empty")[index]!)).toBe(true);
    });
  });

  it("autofit_window: columns share the available width equally", () => {
    const result = scaleWidthsToAvailable([30, 30, 30], AVAILABLE_PT);
    result.forEach((width, index) => {
      expect(within1px(width, oracleGrid("autofit_window")[index]!)).toBe(true);
    });
  });

  it("autofit_overflow: widths exceed nothing smaller than the minimums", () => {
    const oracle = oracleGrid("autofit_overflow");
    const result = distributeAutoFitWidths(
      oracle.map((width) => ({ min: width, max: width * 2 })),
      AVAILABLE_PT,
      FLOOR_PT,
    );
    result.forEach((width, index) => {
      expect(within1px(width, oracle[index]!)).toBe(true);
    });
  });
});
