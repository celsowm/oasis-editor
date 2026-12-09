/**
 * OT-03 unified gesture lifecycle: armed/active/committed/canceled with no-op
 * detection, shared by resize and rotate sessions.
 */
import { describe, expect, it } from "vitest";
import {
  createObjectGestureSession,
  DEFAULT_GESTURE_NOOP_TOLERANCE,
} from "@/core/geometry/objectGesture.js";
import type { ObjectFrame } from "@/core/geometry/objectTransform.js";

function frame(overrides: Partial<ObjectFrame> = {}): ObjectFrame {
  return {
    center: { x: 100, y: 100 },
    width: 200,
    height: 100,
    rotationDeg: 0,
    ...overrides,
  };
}

describe("object gesture lifecycle", () => {
  it("starts idle with no captured frames", () => {
    const gesture = createObjectGestureSession();
    expect(gesture.phase()).toBe("idle");
    expect(gesture.initialFrame()).toBeNull();
    expect(gesture.previewFrame()).toBeNull();
    expect(gesture.commit().committed).toBe(false);
  });

  it("arms with the initial frame and exposes it as the preview", () => {
    const gesture = createObjectGestureSession();
    const initial = frame();
    gesture.begin("rotate", initial);
    expect(gesture.phase()).toBe("armed");
    expect(gesture.kind()).toBe("rotate");
    expect(gesture.initialFrame()).toBe(initial);
    expect(gesture.previewFrame()).toBe(initial);
  });

  it("moves to active on update and returns the last preview on commit", () => {
    const gesture = createObjectGestureSession();
    gesture.begin("resize", frame());
    const preview = frame({ width: 240, rotationDeg: 45 });
    gesture.update(preview);
    expect(gesture.phase()).toBe("active");
    const result = gesture.commit();
    expect(result.committed).toBe(true);
    expect(result.kind).toBe("resize");
    expect(result.frame).toBe(preview);
    expect(gesture.phase()).toBe("committed");
  });

  it("reports a click without movement as a no-op", () => {
    const gesture = createObjectGestureSession();
    gesture.begin("move", frame());
    expect(gesture.commit().committed).toBe(false);
  });

  it("reports sub-tolerance movement as a no-op and larger movement as a change", () => {
    const gesture = createObjectGestureSession();
    gesture.begin("resize", frame());
    gesture.update(frame({ width: 200 + DEFAULT_GESTURE_NOOP_TOLERANCE / 2 }));
    expect(gesture.commit().committed).toBe(false);

    const second = createObjectGestureSession();
    second.begin("resize", frame());
    second.update(frame({ width: 201 }));
    expect(second.commit().committed).toBe(true);
  });

  it("detects rotation-only changes", () => {
    const gesture = createObjectGestureSession();
    gesture.begin("rotate", frame());
    gesture.update(frame({ rotationDeg: 0.5 }));
    expect(gesture.commit().committed).toBe(true);
  });

  it("treats 359.9° and 0.1° as different angles", () => {
    const gesture = createObjectGestureSession();
    gesture.begin("rotate", frame({ rotationDeg: 359.9 }));
    gesture.update(frame({ rotationDeg: 0.1 }));
    expect(gesture.commit().committed).toBe(true);
  });

  it("cancels without committing and drops the preview", () => {
    const gesture = createObjectGestureSession();
    gesture.begin("rotate", frame());
    gesture.update(frame({ rotationDeg: 90 }));
    gesture.cancel();
    expect(gesture.phase()).toBe("canceled");
    expect(gesture.previewFrame()).toBeNull();
    expect(gesture.commit().committed).toBe(false);
    expect(gesture.phase()).toBe("canceled");
  });

  it("ignores a second begin while a gesture is armed or active", () => {
    const gesture = createObjectGestureSession();
    const initial = frame();
    gesture.begin("resize", initial);
    gesture.begin("rotate", frame({ rotationDeg: 90 }));
    expect(gesture.kind()).toBe("resize");
    expect(gesture.initialFrame()).toBe(initial);
  });

  it("ignores updates and cancels outside a gesture", () => {
    const gesture = createObjectGestureSession();
    gesture.update(frame({ width: 300 }));
    gesture.cancel();
    expect(gesture.phase()).toBe("idle");
    expect(gesture.previewFrame()).toBeNull();
  });

  it("resets back to idle and clears captured frames", () => {
    const gesture = createObjectGestureSession();
    gesture.begin("move", frame());
    gesture.update(frame({ center: { x: 150, y: 100 } }));
    gesture.reset();
    expect(gesture.phase()).toBe("idle");
    expect(gesture.kind()).toBeNull();
    expect(gesture.initialFrame()).toBeNull();
    expect(gesture.previewFrame()).toBeNull();
  });

  it("accepts a new gesture after commit or cancel", () => {
    const gesture = createObjectGestureSession();
    gesture.begin("resize", frame());
    gesture.commit();
    gesture.begin("rotate", frame({ rotationDeg: 10 }));
    expect(gesture.phase()).toBe("armed");
    expect(gesture.kind()).toBe("rotate");
  });
});
