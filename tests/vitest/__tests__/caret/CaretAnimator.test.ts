import { describe, expect, it } from "vitest";
import { CaretAnimator } from "@/ui/caret/CaretAnimator.js";
import type { CaretBar, CaretCause } from "@/ui/caret/caretTiming.js";
import type { CaretPresentationContext } from "@/ui/caret/CaretAnimator.js";

const bar = (x: number, y = 0): CaretBar => ({
  start: { x, y },
  end: { x, y: y + 16 },
});

const ctx = (overrides: Partial<CaretPresentationContext> = {}) => ({
  visible: true,
  onscreen: true,
  viewKey: "view",
  documentId: "doc",
  ...overrides,
});

function animator(overrides = {}) {
  return new CaretAnimator(overrides);
}

function place(
  a: CaretAnimator,
  target: CaretBar,
  cause: CaretCause,
  now: number,
  context = ctx(),
) {
  a.place(target, cause, now, context);
}

describe("CaretAnimator (CARET-05)", () => {
  it("exposes the exact logical target before any animation frame", () => {
    const a = animator();
    place(a, bar(10), "keyboard", 0);
    expect(a.logicalTarget).toEqual(bar(10));
    expect(a.sample(0).bar).toEqual(bar(10));
  });

  it("glides from the previous logical target and lands exactly at 100 ms", () => {
    const a = animator();
    place(a, bar(10), "keyboard", 0);
    place(a, bar(110), "keyboard", 50);
    const mid = a.sample(100);
    expect(mid.moving).toBe(true);
    expect(mid.bar.start.x).toBeCloseTo(10 + 100 * 0.8899, 1);
    const end = a.sample(150);
    expect(a.isGliding).toBe(false);
    expect(end.bar).toEqual(bar(110));
  });

  it("starts a rapid consecutive move from the previous logical target, not mid-flight", () => {
    const a = animator();
    place(a, bar(10), "keyboard", 0);
    place(a, bar(110), "keyboard", 50);
    place(a, bar(210), "typing", 60);
    // Mid-flight painted x is ~99; the new glide must start at logical x=110.
    expect(a.sample(60).bar.start.x).toBe(110);
  });

  it("places immediately for pointer, programmatic, history and composition", () => {
    for (const cause of [
      "pointer",
      "programmatic",
      "history",
      "composition",
    ] as const) {
      const a = animator();
      place(a, bar(10), "keyboard", 0);
      place(a, bar(90), cause, 50);
      const look = a.sample(50);
      expect(look.bar).toEqual(bar(90));
      expect(a.isGliding).toBe(false);
    }
  });

  it("snaps when hidden, offscreen, composing or when geometry is unchanged", () => {
    const scenarios: Array<[CaretPresentationContext, CaretBar]> = [
      [ctx({ visible: false }), bar(90)],
      [ctx({ onscreen: false }), bar(90)],
      [ctx({ composing: true }), bar(90)],
      [ctx(), bar(10)],
    ];
    for (const [context, target] of scenarios) {
      const a = animator();
      place(a, bar(10), "keyboard", 0, ctx());
      place(a, target, "keyboard", 50, context);
      // Offscreen key moves still fade in (Wordcraft), but never glide; the
      // logical bar is always the exact target in every scenario.
      expect(a.sample(50).bar).toEqual(target);
      expect(a.isGliding).toBe(false);
    }
  });

  it("snaps on view, document, reset and animation-disabled changes", () => {
    const scenarios: Array<[CaretCause, Partial<CaretPresentationContext>, {}]> = [
      ["reset", {}, {}],
      ["view", { viewKey: "other" }, {}],
      ["keyboard", { documentId: "other" }, {}],
      ["keyboard", {}, { animation: false }],
      ["keyboard", {}, { respectReducedMotion: true }],
    ];
    for (const [cause, overrides, options] of scenarios) {
      const a = animator(options);
      place(a, bar(10), "keyboard", 0);
      place(a, bar(90), cause, 50, ctx(overrides));
      expect(a.sample(50).bar).toEqual(bar(90));
      expect(a.isGliding).toBe(false);
    }
  });

  it("cancels motion to the logical target and fades to full opacity", () => {
    const a = animator();
    place(a, bar(10), "keyboard", 0);
    place(a, bar(110), "keyboard", 20);
    a.cancel(40, 0.5);
    expect(a.sample(40).bar).toEqual(bar(110));
    expect(a.sample(40).opacity).toBeCloseTo(0.5, 6);
    expect(a.sample(140).opacity).toBe(1);
  });

  it("suppresses presentation without changing the logical target", () => {
    const a = animator();
    place(a, bar(10), "keyboard", 0);
    a.suppress();
    expect(a.logicalTarget).toEqual(bar(10));
    expect(a.sample(10).opacity).toBe(0);
  });

  it("clamps invalid timestamps and always lands exactly", () => {
    const a = animator();
    place(a, bar(10), "keyboard", 0);
    place(a, bar(110), "keyboard", Number.NaN);
    expect(a.sample(Number.NaN).bar).toEqual(bar(110));
    expect(a.sample(Number.POSITIVE_INFINITY).bar).toEqual(bar(110));
  });
});
