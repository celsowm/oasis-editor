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
  const queue = new Map<number, () => void>();
  const scheduler: CaretScheduler = {
    now: () => time,
    requestFrame: (callback): number => {
      const handle = next++;
      queue.set(handle, callback);
      return handle;
    },
    cancelFrame: (handle): void => {
      queue.delete(handle);
    },
  };
  return {
    scheduler,
    advance(toMs: number): void {
      time = toMs;
      const due = [...queue.entries()];
      queue.clear();
      for (const [, callback] of due) callback();
    },
    get pending(): number {
      return queue.size;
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
    expect(clock.pending).toBe(0);
    clock.advance(100);
    adapter.place(placement(110, "keyboard"));
    expect(clock.pending).toBe(1);
    clock.advance(150);
    expect(looks.at(-1)?.moving).toBe(true);
    clock.advance(200);
    expect(clock.pending).toBe(0);
    expect(looks.at(-1)?.bar).toEqual(bar(110));
    adapter.dispose();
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
});
