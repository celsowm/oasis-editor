import { describe, expect, it } from "vitest";
import { CaretBlink } from "@/ui/caret/CaretBlink.js";

describe("CaretBlink (CARET-06, Wordcraft caret_glide reference)", () => {
  it("holds fully on for the first half-period and fades at boundaries", () => {
    const blink = new CaretBlink({ fadeMs: 100 });
    expect(blink.opacity(0)).toBe(1);
    expect(blink.opacity(300)).toBe(1);
    expect(blink.opacity(529)).toBe(1);
    expect(blink.opacity(530)).toBe(1);
    expect(blink.opacity(580)).toBeCloseTo(0.5, 2);
    expect(blink.opacity(640)).toBe(0);
    expect(blink.opacity(1000)).toBe(0);
    expect(blink.opacity(1060)).toBe(0);
    expect(blink.opacity(1085)).toBeCloseTo(0.25, 2);
    expect(blink.opacity(1300)).toBe(1);
    expect(blink.opacity(1665)).toBeCloseTo(0.25, 2);
  });

  it("hard-blinks when fades are disabled", () => {
    const blink = new CaretBlink({ fadeMs: 0 });
    expect(blink.opacity(520)).toBe(1);
    expect(blink.opacity(540)).toBe(0);
    expect(blink.opacity(1050)).toBe(0);
    expect(blink.opacity(1070)).toBe(1);
  });

  it("restarts the visible phase on real activity", () => {
    const blink = new CaretBlink({}, 0);
    expect(blink.opacity(600)).toBeCloseTo(0.3, 6);
    blink.restart(600);
    expect(blink.startMs).toBe(600);
    expect(blink.opacity(600)).toBe(1);
    expect(blink.opacity(1130)).toBe(1);
    expect(blink.opacity(1180)).toBeCloseTo(0.5, 2);
    expect(blink.opacity(1230)).toBe(0);
  });

  it("supports steady visibility for tests and a distinct nonblinking mode", () => {
    expect(new CaretBlink({ enabled: false }).opacity(580)).toBe(1);
    expect(new CaretBlink({ nonBlinking: true }).opacity(580)).toBe(1);
  });

  it("keeps blinking but drops fades under reduced motion", () => {
    const blink = new CaretBlink({ reducedMotion: true });
    expect(blink.opacity(0)).toBe(1);
    expect(blink.opacity(529)).toBe(1);
    expect(blink.opacity(530)).toBe(0);
    expect(blink.opacity(600)).toBe(0);
    expect(blink.opacity(1059)).toBe(0);
    expect(blink.opacity(1060)).toBe(1);
  });

  it("returns full opacity for non-finite clocks and clamps custom durations", () => {
    const blink = new CaretBlink();
    expect(blink.opacity(Number.NaN)).toBe(1);
    expect(blink.opacity(Number.POSITIVE_INFINITY)).toBe(1);
    const custom = new CaretBlink({ halfPeriodMs: 200, fadeMs: 50 });
    expect(custom.opacity(199)).toBe(1);
    expect(custom.opacity(225)).toBeCloseTo(0.5, 6);
    expect(custom.opacity(250)).toBe(0);
  });
});
