/**
 * Engine 3.1 (§4): editor-scoped interaction ownership. One gesture slot
 * per coordinator; rejection is side-effect free, releases are idempotent
 * and identity-checked, and instances never block each other.
 */
import { describe, expect, it } from "vitest";
import { createInteractionCoordinator } from "@/app/controllers/interactionCoordinator.js";

describe("interaction coordinator", () => {
  it("grants the slot to the first acquirer and reports the mode", () => {
    const coordinator = createInteractionCoordinator();
    expect(coordinator.isActive()).toBe(false);
    expect(coordinator.activeMode()).toBeNull();

    const release = coordinator.acquire("object-resize");
    expect(release).not.toBeNull();
    expect(coordinator.isActive()).toBe(true);
    expect(coordinator.activeMode()).toBe("object-resize");

    release?.();
    expect(coordinator.isActive()).toBe(false);
    expect(coordinator.activeMode()).toBeNull();
  });

  it("rejects every competing acquisition while held", () => {
    const coordinator = createInteractionCoordinator();
    const release = coordinator.acquire("object-drag");
    expect(release).not.toBeNull();

    expect(coordinator.acquire("object-resize")).toBeNull();
    expect(coordinator.acquire("object-rotate")).toBeNull();
    expect(coordinator.acquire("object-crop")).toBeNull();
    expect(coordinator.acquire("object-reanchor")).toBeNull();
    expect(coordinator.acquire("table-resize")).toBeNull();
    expect(coordinator.acquire("text-drag")).toBeNull();
    expect(coordinator.acquire("text-selection")).toBeNull();
    expect(coordinator.activeMode()).toBe("object-drag");

    release?.();
    const next = coordinator.acquire("object-rotate");
    expect(next).not.toBeNull();
    next?.();
  });

  it("release is idempotent and a stale release cannot evict a newer holder", () => {
    const coordinator = createInteractionCoordinator();
    const first = coordinator.acquire("object-drag");
    first?.();
    first?.();
    expect(coordinator.isActive()).toBe(false);

    const second = coordinator.acquire("object-resize");
    expect(second).not.toBeNull();
    // Stale double-release from the first lease must not free the slot.
    first?.();
    expect(coordinator.activeMode()).toBe("object-resize");

    second?.();
    second?.();
    expect(coordinator.isActive()).toBe(false);
  });

  it("instances are independent (two editors never block each other)", () => {
    const editorA = createInteractionCoordinator();
    const editorB = createInteractionCoordinator();
    const releaseA = editorA.acquire("object-resize");
    const releaseB = editorB.acquire("object-resize");
    expect(releaseA).not.toBeNull();
    expect(releaseB).not.toBeNull();
    releaseA?.();
    expect(editorA.isActive()).toBe(false);
    expect(editorB.isActive()).toBe(true);
    releaseB?.();
  });
});
