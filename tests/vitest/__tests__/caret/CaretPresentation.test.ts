import { describe, expect, it } from "vitest";
import { CaretPresentation } from "@/ui/caret/CaretPresentation.js";
import type { CaretPresentationContext } from "@/ui/caret/CaretAnimator.js";

const bar = (x: number): { start: { x: number; y: number }; end: { x: number; y: number } } => ({
  start: { x, y: 0 },
  end: { x, y: 16 },
});
const ctx: CaretPresentationContext = {
  visible: true,
  onscreen: true,
  viewKey: "v",
  documentId: "d",
};

describe("CaretPresentation (CARET-05/06/09)", () => {
  it("exposes the logical target synchronously while presentation moves", () => {
    const p = new CaretPresentation({}, false, 0);
    p.place(bar(10), "keyboard", 0, ctx);
    // Finish the initial fade so the next key move starts from opacity 1.
    expect(p.look(100).opacity).toBe(1);
    p.place(bar(110), "keyboard", 100, ctx);
    expect(p.logicalTarget).toEqual(bar(110));
    const look = p.look(150);
    expect(look.opacity).toBe(1);
    expect(look.moving).toBe(true);
  });

  it("uses blink opacity at rest", () => {
    const p = new CaretPresentation({}, false, 0);
    p.place(bar(10), "keyboard", 0, ctx);
    expect(p.look(0).opacity).toBe(1);
    expect(p.look(600).opacity).toBeCloseTo(0.3, 2);
  });

  it("restarts the visible phase on real activity only", () => {
    const p = new CaretPresentation({}, false, 0);
    p.place(bar(10), "keyboard", 0, ctx);
    expect(p.look(600).opacity).toBeCloseTo(0.3, 2);
    p.place(bar(20), "keyboard", 600, ctx);
    expect(p.look(600).opacity).toBe(1);
  });

  it("gives deterministic test mode a steady visible caret", () => {
    const p = new CaretPresentation({ testMode: true }, false, 0);
    p.place(bar(10), "keyboard", 0, ctx);
    expect(p.look(600).opacity).toBe(1);
    expect(p.look(600).moving).toBe(false);
  });

  it("hides without mutating the logical target", () => {
    const p = new CaretPresentation({}, false, 0);
    p.place(bar(10), "keyboard", 0, ctx);
    p.hide(10);
    expect(p.look(10).opacity).toBe(0);
    expect(p.look(10).moving).toBe(false);
    expect(p.logicalTarget).toEqual(bar(10));
    // A later placement resumes a visible, scheduled caret.
    p.place(bar(10), "keyboard", 20, ctx);
    expect(p.look(20).opacity).toBe(1);
  });

  it("honours reduced-motion options resolved from the system", () => {
    const p = new CaretPresentation(undefined, true, 0);
    expect(p.resolvedOptions.animation).toBe(false);
    p.place(bar(10), "keyboard", 0, ctx);
    p.place(bar(110), "keyboard", 50, ctx);
    expect(p.look(60).moving).toBe(false);
    expect(p.look(60).bar).toEqual(bar(110));
  });
});
