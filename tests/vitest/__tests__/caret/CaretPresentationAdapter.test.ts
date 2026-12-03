import { describe, expect, it } from "vitest";
import { CaretPresentation } from "@/ui/caret/CaretPresentation.js";
import {
  createCaretPresentationAdapter,
  type CaretScheduler,
} from "@/ui/caret/CaretPresentationAdapter.js";
import type { CaretPresentationLook } from "@/ui/caret/CaretPresentation.js";

function fakeScheduler() {
  let time = 0;
  let next = 1;
  const frames = new Map<number, () => void>();
  const timers = new Map<number, { callback: () => void; at: number }>();
  const scheduler: CaretScheduler = {
    now: () => time,
    requestFrame: (callback): number => {
      const handle = next++;
      frames.set(handle, callback);
      return handle;
    },
    cancelFrame: (handle): void => {
      frames.delete(handle);
    },
    requestTimeout: (callback, delayMs): number => {
      const handle = next++;
      timers.set(handle, { callback, at: time + delayMs });
      return handle;
    },
    cancelTimeout: (handle): void => {
      timers.delete(handle);
    },
  };
  return {
    scheduler,
    advance(toMs: number): void {
      time = toMs;
      const dueFrames = [...frames.values()];
      frames.clear();
      const dueTimers = [...timers.entries()].filter(
        ([, timer]) => timer.at <= toMs,
      );
      for (const [handle] of dueTimers) timers.delete(handle);
      for (const callback of dueFrames) callback();
      for (const [, timer] of dueTimers) timer.callback();
    },
    get pending(): number {
      return frames.size + timers.size;
    },
  };
}

const bar = (x: number) => ({ start: { x, y: 0 }, end: { x, y: 16 } });
const placement = (x: number, cause: "keyboard" | "pointer" | "programmatic") => ({
  bar: bar(x),
  cause,
  visible: true,
  onscreen: true,
  viewKey: "v",
  documentId: "d",
});

describe("caret scheduler adapter (CARET-05/06)", () => {
  it("schedules frames only while the caret is moving", () => {
    const clock = fakeScheduler();
    const adapter = createCaretPresentationAdapter(
      new CaretPresentation({}, false, 0),
      clock.scheduler,
    );
    const looks: CaretPresentationLook[] = [];
    adapter.setListener((look): void => { looks.push(look); });
    adapter.place(placement(10, "programmatic"));
    // At rest only the next blink boundary is scheduled, not a rAF loop.
    expect(clock.pending).toBe(1);
    clock.advance(100);
    adapter.place(placement(110, "keyboard"));
    expect(clock.pending).toBe(1);
    clock.advance(150);
    expect(looks.at(-1)?.moving).toBe(true);
    clock.advance(200);
    expect(clock.pending).toBe(1);
    expect(looks.at(-1)?.bar).toEqual(bar(110));
    adapter.dispose();
  });

  it("advances blink fades and schedules the next boundary at rest", () => {
    const clock = fakeScheduler();
    const adapter = createCaretPresentationAdapter(
      new CaretPresentation({}, false, 0),
      clock.scheduler,
    );
    const looks: CaretPresentationLook[] = [];
    adapter.setListener((look): void => {
      looks.push(look);
    });
    adapter.place(placement(10, "programmatic"));
    expect(looks.at(-1)?.opacity).toBe(1);
    clock.advance(580);
    expect(looks.at(-1)?.opacity).toBeCloseTo(0.5, 2);
    clock.advance(630);
    expect(looks.at(-1)?.opacity).toBe(0);
    clock.advance(1085);
    expect(looks.at(-1)?.opacity).toBeCloseTo(0.25, 2);
    adapter.dispose();
    expect(clock.pending).toBe(0);
  });

  it("cancels pending frames on dispose", () => {
    const clock = fakeScheduler();
    const adapter = createCaretPresentationAdapter(
      new CaretPresentation({}, false, 0),
      clock.scheduler,
    );
    adapter.place(placement(10, "programmatic"));
    adapter.place(placement(20, "keyboard"));
    expect(adapter.isScheduled).toBe(true);
    adapter.dispose();
    expect(adapter.isScheduled).toBe(false);
    expect(clock.pending).toBe(0);
  });

  it("hides immediately and stops scheduling until the next placement", () => {
    const clock = fakeScheduler();
    const adapter = createCaretPresentationAdapter(
      new CaretPresentation({}, false, 0),
      clock.scheduler,
    );
    const looks: CaretPresentationLook[] = [];
    adapter.setListener((look): void => {
      looks.push(look);
    });
    adapter.place(placement(10, "programmatic"));
    adapter.hide();
    expect(looks.at(-1)?.opacity).toBe(0);
    expect(adapter.isScheduled).toBe(false);
    expect(clock.pending).toBe(0);
    adapter.place(placement(10, "programmatic"));
    expect(looks.at(-1)?.opacity).toBe(1);
    adapter.dispose();
  });
});
