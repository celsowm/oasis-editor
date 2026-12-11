/**
 * Engine 3.0 gesture infrastructure: centralized cursor ownership, pointer
 * capture helpers, and editor-scoped preview stores.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  acquireInteractionCursor,
  activeInteractionCursor,
} from "@/app/controllers/interactionCursor.js";
import {
  onLostPointerCapture,
  tryReleasePointerCapture,
  trySetPointerCapture,
} from "@/app/controllers/pointerGesture.js";
import { createDragPreviewStore } from "@/ui/canvas/dragPreview.js";

function cursorStyleNode(): HTMLStyleElement | null {
  return document.querySelector<HTMLStyleElement>(
    "style[data-oasis-interaction-cursor]",
  );
}

afterEach((): void => {
  // Defensive: a leaked acquisition must not poison later files sharing the
  // jsdom document (each test file gets its own, but keep this file honest).
  expect(activeInteractionCursor()).toBeNull();
  expect(cursorStyleNode()).toBeNull();
});

describe("interaction cursor manager", () => {
  it("installs one owned style rule and removes it on release", () => {
    const handle = acquireInteractionCursor("nwse-resize");
    expect(activeInteractionCursor()).toBe("nwse-resize");
    expect(cursorStyleNode()?.textContent).toContain("nwse-resize");
    handle.release();
    expect(activeInteractionCursor()).toBeNull();
    expect(cursorStyleNode()).toBeNull();
  });

  it("nests acquisitions: innermost wins, release restores the previous", () => {
    const outer = acquireInteractionCursor("grabbing");
    const inner = acquireInteractionCursor("ew-resize");
    expect(activeInteractionCursor()).toBe("ew-resize");
    inner.release();
    expect(activeInteractionCursor()).toBe("grabbing");
    expect(cursorStyleNode()?.textContent).toContain("grabbing");
    outer.release();
    expect(activeInteractionCursor()).toBeNull();
  });

  it("restores the body's inline cursor after the last release", () => {
    document.body.style.cursor = "crosshair";
    const handle = acquireInteractionCursor("ns-resize");
    expect(document.body.style.cursor).toBe("");
    handle.release();
    expect(document.body.style.cursor).toBe("crosshair");
    document.body.style.cursor = "";
  });

  it("release is idempotent", () => {
    const handle = acquireInteractionCursor("grab");
    handle.release();
    handle.release();
    expect(activeInteractionCursor()).toBeNull();
    expect(cursorStyleNode()).toBeNull();
  });

  it("does not clobber a host cursor set while a claim is active", () => {
    document.body.style.cursor = "crosshair";
    const handle = acquireInteractionCursor("grabbing");
    // The host application changes its mind mid-gesture; that newer intent
    // must survive our teardown instead of being overwritten by the stale
    // value saved at acquisition time.
    document.body.style.cursor = "wait";
    handle.release();
    expect(document.body.style.cursor).toBe("wait");
    document.body.style.cursor = "";
  });

  it("releasing out of order keeps the remaining top claim", () => {
    const first = acquireInteractionCursor("grabbing");
    const second = acquireInteractionCursor("nesw-resize");
    first.release();
    expect(activeInteractionCursor()).toBe("nesw-resize");
    second.release();
    expect(activeInteractionCursor()).toBeNull();
  });
});

describe("pointer capture helpers", () => {
  it("reports false instead of throwing when capture is unavailable", () => {
    const element = document.createElement("div");
    // jsdom may or may not implement setPointerCapture; either way the
    // helper must be total and must not throw.
    expect((): boolean =>
      trySetPointerCapture(element, 1),
    ).not.toThrow();
    expect((): boolean =>
      tryReleasePointerCapture(element, 1),
    ).not.toThrow();
  });

  it("returns false for missing elements and unsubscribes cleanly", () => {
    expect(trySetPointerCapture(null, 1)).toBe(false);
    expect(tryReleasePointerCapture(undefined, 1)).toBe(false);
    const element = document.createElement("div");
    let calls = 0;
    const unsubscribe = onLostPointerCapture(element, (): void => {
      calls += 1;
    });
    element.dispatchEvent(new Event("lostpointercapture"));
    expect(calls).toBe(1);
    unsubscribe();
    element.dispatchEvent(new Event("lostpointercapture"));
    expect(calls).toBe(1);
  });

  it("delegates to the element capture APIs when present", () => {
    const captured: Array<[string, number]> = [];
    const element = {
      setPointerCapture: (id: number): void => {
        captured.push(["set", id]);
      },
      releasePointerCapture: (id: number): void => {
        captured.push(["release", id]);
      },
      hasPointerCapture: (id: number): boolean => id === 7,
      addEventListener: (): void => undefined,
      removeEventListener: (): void => undefined,
    } as unknown as Element;
    expect(trySetPointerCapture(element, 7)).toBe(true);
    expect(tryReleasePointerCapture(element, 7)).toBe(true);
    expect(tryReleasePointerCapture(element, 9)).toBe(false);
    expect(captured).toEqual([
      ["set", 7],
      ["release", 7],
    ]);
  });
});

describe("scoped drag preview stores", () => {
  it("keeps two editor instances' previews fully isolated", () => {
    const editorA = createDragPreviewStore();
    const editorB = createDragPreviewStore();
    const seenByB: unknown[] = [];
    editorB.subscribe((preview): void => {
      seenByB.push(preview);
    });

    editorA.set({ paragraphId: "p1", startOffset: 0, dx: 40, dy: 0 });
    expect(editorA.get()?.dx).toBe(40);
    expect(editorB.get()).toBeNull();
    expect(seenByB).toEqual([]);
    expect(editorA.for("p1", 0)?.dx).toBe(40);
    expect(editorB.for("p1", 0)).toBeNull();

    editorB.set({ paragraphId: "p1", startOffset: 0, dx: -5, dy: 3 });
    expect(editorA.get()?.dx).toBe(40);
    expect(editorB.get()?.dx).toBe(-5);
    expect(seenByB).toHaveLength(1);
    expect(editorA.epoch()).toBe(1);
    expect(editorB.epoch()).toBe(1);
  });
});
