import { afterEach, describe, expect, it, vi } from "vitest";
import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import {
  ContextMenu,
  type ContextMenuItem,
} from "@/ui/components/ContextMenu/ContextMenu.js";

const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length) cleanups.pop()?.();
  document.body.innerHTML = "";
});

describe("ContextMenu keyboard and portal behavior", () => {
  it("focuses enabled items, supports arrows/Home/End, and restores focus on Escape", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const editorHost = document.createElement("div");
    editorHost.dataset.theme = "dark";
    editorHost.style.setProperty("--oasis-ribbon-panel-bg", "rgb(20, 20, 20)");
    const textarea = document.createElement("textarea");
    editorHost.append(textarea);
    document.body.append(editorHost);
    textarea.focus();

    const [open, setOpen] = createSignal(false);
    const close = vi.fn(() => setOpen(false));
    const items: ContextMenuItem[] = [
      { id: "disabled", label: "Disabled", disabled: true },
      { id: "first", label: "First", testId: "menu-first" },
      { id: "sep", type: "separator" },
      { id: "second", label: "Second", testId: "menu-second" },
    ];
    const dispose = render(
      () =>
        ContextMenu({
          get isOpen() {
            return open();
          },
          x: 30,
          y: 40,
          items,
          onClose: close,
        }),
      host,
    );
    cleanups.push(dispose);
    setOpen(true);
    await Promise.resolve();

    const menu = document.body.querySelector<HTMLElement>(
      "[data-testid='editor-context-menu']",
    )!;
    expect(menu).not.toBeNull();
    expect(menu.parentElement?.classList.contains("oasis-editor-portal-theme")).toBe(
      true,
    );
    expect(menu.parentElement?.getAttribute("data-theme")).toBe("dark");
    expect(document.activeElement).toBe(document.querySelector("[data-testid='menu-first']"));

    menu.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
    );
    expect(document.activeElement).toBe(document.querySelector("[data-testid='menu-second']"));
    menu.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
    );
    expect(document.activeElement).toBe(document.querySelector("[data-testid='menu-first']"));
    menu.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
    expect(document.activeElement).toBe(document.querySelector("[data-testid='menu-second']"));
    menu.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true }));
    expect(document.activeElement).toBe(document.querySelector("[data-testid='menu-first']"));

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(close).toHaveBeenCalledTimes(1);
    expect(open()).toBe(false);
    expect(document.activeElement).toBe(textarea);
  });

  it("keeps outside dismissal non-modal and invokes item actions once", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const [open, setOpen] = createSignal(true);
    const onSelect = vi.fn();
    const close = vi.fn(() => setOpen(false));
    const dispose = render(
      () =>
        ContextMenu({
          get isOpen() {
            return open();
          },
          x: 0,
          y: 0,
          items: [{ id: "act", label: "Act", testId: "menu-act", onSelect }],
          onClose: close,
        }),
      host,
    );
    cleanups.push(dispose);
    await Promise.resolve();

    (document.querySelector("[data-testid='menu-act']") as HTMLButtonElement).click();
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);

    setOpen(true);
    await Promise.resolve();
    const outside = document.createElement("button");
    document.body.append(outside);
    const event = new PointerEvent("pointerdown", { bubbles: true });
    outside.dispatchEvent(event);
    expect(close).toHaveBeenCalledTimes(2);
    expect(event.defaultPrevented).toBe(false);
  });
});
