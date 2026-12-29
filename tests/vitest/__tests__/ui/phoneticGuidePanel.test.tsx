import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "solid-js/web";
import { PhoneticGuidePanel } from "@/ui/components/Toolbar/PhoneticGuidePanel.js";
import type { ToolbarActionApi } from "@/ui/components/Toolbar/schema/items.js";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("phonetic guide panel", () => {
  it("submits the reading with the chosen settings", () => {
    const execute = vi.fn(() => true);
    const focusEditor = vi.fn();
    const target = {
      key: "p:r:0:2",
      base: "漢字",
      align: "center",
      size: 6,
      offset: 0,
    };
    const api = {
      commands: {
        execute,
        state: () => ({ isEnabled: true, isActive: false, value: target }),
        canExecute: () => true,
      },
      focusEditor,
    } as unknown as ToolbarActionApi;
    const host = document.createElement("div");
    document.body.appendChild(host);
    const dispose = render(() => <PhoneticGuidePanel api={api} />, host);
    const reading = host.querySelector<HTMLInputElement>(
      "label:nth-of-type(2) input",
    )!;
    reading.value = "かんじ";
    reading.dispatchEvent(new Event("input", { bubbles: true }));
    host.querySelector<HTMLButtonElement>("button")!.click();
    expect(execute).toHaveBeenCalledWith("setPhoneticGuide", {
      ruby: "かんじ",
      size: 6,
      offset: 0,
      align: "center",
    });
    expect(focusEditor).toHaveBeenCalledOnce();
    dispose();
  });
});
