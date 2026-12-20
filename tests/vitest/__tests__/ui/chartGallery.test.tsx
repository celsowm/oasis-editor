import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "solid-js/web";
import { ChartGallery } from "@/ui/components/Toolbar/ChartGallery.js";
import { I18nProvider } from "@/i18n/I18nContext.js";
import { createTranslator } from "@/i18n/index.js";
import type { ToolbarActionApi } from "@/ui/components/Toolbar/schema/items.js";

function createApi(canExecute = true) {
  const execute = vi.fn();
  const focusEditor = vi.fn();
  const api = {
    commands: {
      canExecute: () => canExecute,
      execute,
      state: () => ({ isEnabled: canExecute, isActive: false }),
    },
    t: createTranslator(() => "en"),
    focusEditor,
  } as unknown as ToolbarActionApi;
  return { api, execute, focusEditor };
}

function mount(api: ToolbarActionApi): {
  host: HTMLElement;
  dispose: () => void;
} {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const dispose = render(
    () => (
      <I18nProvider translator={createTranslator(() => "en")}>
        <ChartGallery api={api} />
      </I18nProvider>
    ),
    host,
  );
  return { host, dispose };
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("ChartGallery", () => {
  it("renders the supported chart families and dispatches insertNativeChart", () => {
    const { api, execute, focusEditor } = createApi();
    const { host, dispose } = mount(api);
    const t = createTranslator(() => "en");
    const expected: readonly [string, string][] = [
      ["barChart", t("toolbar.chart.barChart")],
      ["lineChart", t("toolbar.chart.lineChart")],
      ["areaChart", t("toolbar.chart.areaChart")],
      ["pieChart", t("toolbar.chart.pieChart")],
      ["doughnutChart", t("toolbar.chart.doughnutChart")],
      ["scatterChart", t("toolbar.chart.scatterChart")],
    ];
    for (const [kind, label] of expected) {
      const button = host.querySelector<HTMLButtonElement>(
        `[data-testid="editor-toolbar-chart-${kind}"]`,
      );
      expect(button, kind).not.toBeNull();
      expect(button?.getAttribute("aria-label")).toContain(label);
      expect(button?.disabled).toBe(false);
      button!.click();
      expect(execute).toHaveBeenLastCalledWith("insertNativeChart", kind);
    }
    expect(execute).toHaveBeenCalledTimes(expected.length);
    expect(focusEditor).toHaveBeenCalledTimes(expected.length);
    dispose();
  });

  it("disables tiles and does not execute when the command is gated", () => {
    const { api, execute, focusEditor } = createApi(false);
    const { host, dispose } = mount(api);
    const buttons = host.querySelectorAll<HTMLButtonElement>(
      ".oasis-editor-chart-gallery-tile",
    );
    expect(buttons.length).toBe(6);
    for (const button of buttons) {
      expect(button.disabled).toBe(true);
      button.click();
    }
    expect(execute).not.toHaveBeenCalled();
    expect(focusEditor).not.toHaveBeenCalled();
    dispose();
  });

  it("localizes labels in en and pt-BR", () => {
    for (const locale of ["en", "pt-BR"] as const) {
      const t = createTranslator(() => locale);
      expect(t("toolbar.charts")).not.toBe("toolbar.charts");
      expect(t("toolbar.chart.barChart")).not.toBe("toolbar.chart.barChart");
      expect(t("toolbar.chart.doughnutChart")).not.toBe(
        "toolbar.chart.doughnutChart",
      );
    }
  });
});
