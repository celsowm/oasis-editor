import { describe, expect, it } from "vitest";
import { render } from "solid-js/web";
import { CaretOverlay } from "@/ui/components/CaretOverlay.js";

describe("CaretOverlay presentation mode (CARET-05/06)", () => {
  it("keeps the legacy CSS-blink overlay by default", () => {
    const host = document.createElement("div");
    const dispose = render(
      () => CaretOverlay({ active: true, left: 10, top: 20, height: 16 }),
      host,
    );
    const caret = host.firstElementChild as HTMLElement;
    expect(caret.getAttribute("aria-hidden")).toBe("true");
    expect(caret.classList.contains("oasis-editor-caret-active")).toBe(true);
    expect(caret.style.opacity).toBe("");
    dispose();
  });

  it("uses controller opacity and disables the CSS blink in presentation mode", () => {
    const host = document.createElement("div");
    const dispose = render(
      () =>
        CaretOverlay({
          active: true,
          left: 10,
          top: 20,
          height: 16,
          presentation: true,
          opacity: 0.25,
        }),
      host,
    );
    const caret = host.firstElementChild as HTMLElement;
    expect(caret.classList.contains("oasis-editor-caret-painted")).toBe(true);
    expect(caret.classList.contains("oasis-editor-caret-active")).toBe(false);
    expect(caret.style.opacity).toBe("0.25");
    dispose();
  });

  it("clamps hostile opacity values", () => {
    const host = document.createElement("div");
    const dispose = render(
      () =>
        CaretOverlay({
          active: true,
          left: 0,
          top: 0,
          height: 16,
          presentation: true,
          opacity: Number.NaN,
        }),
      host,
    );
    expect((host.firstElementChild as HTMLElement).style.opacity).toBe("");
    dispose();
  });
});
