import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "solid-js/web";
import { I18nProvider } from "@/i18n/I18nContext.js";
import { createTranslator } from "@/i18n/index.js";
import { createDefaultNativeChartData } from "@/core/commands/nativeChart.js";
import {
  createNativeChartDataDraft,
  parseNativeChartDataDraft,
  type NativeChartDataDraft,
} from "@/core/commands/nativeChartData.js";
import { NativeChartDataDialog } from "@/ui/components/Dialogs/NativeChartDataDialog.js";
import type {
  ChartKind,
  NativeChartModel,
} from "@/ooxml/word/nativeChartModel.js";

const enTranslator = createTranslator(() => "en");

function inputAt(host: HTMLElement, testId: string): HTMLInputElement {
  const element = host.querySelector<HTMLInputElement>(
    `[data-testid="${testId}"]`,
  );
  expect(element, testId).not.toBeNull();
  return element!;
}

function typeInto(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function mountDialog(
  kind: ChartKind = "barChart",
  overrides: Partial<{
    model: NativeChartModel;
    initialDraft: NativeChartDataDraft;
    onApply: (draft: NativeChartDataDraft) => void;
    onClose: () => void;
    sourceBacked: boolean;
  }> = {},
) {
  const model = overrides.model ?? createDefaultNativeChartData({ kind }).model;
  const initialDraft =
    overrides.initialDraft ?? createNativeChartDataDraft(model);
  const onApply = vi.fn((draft: NativeChartDataDraft): void => {
    overrides.onApply?.(draft);
  });
  const onClose = vi.fn((): void => {
    overrides.onClose?.();
  });
  const host = document.createElement("div");
  document.body.appendChild(host);
  const dispose = render(
    () => (
      <I18nProvider translator={enTranslator}>
        <NativeChartDataDialog
          isOpen
          model={model}
          initialDraft={initialDraft}
          sourceBacked={overrides.sourceBacked}
          onClose={onClose}
          onApply={onApply}
        />
      </I18nProvider>
    ),
    host,
  );
  return { host, model, initialDraft, onApply, onClose, dispose };
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("NativeChartDataDialog", () => {
  it("renders the initial data grid and disables Apply until something changes", () => {
    const { host, onApply, dispose } = mountDialog("barChart");

    expect(host.textContent).toContain("Chart Data");
    expect(inputAt(host, "editor-native-chart-data-category-0").value).toBe(
      "Q1",
    );
    expect(inputAt(host, "editor-native-chart-data-series-name-0").value).toBe(
      "Series 1",
    );
    expect(inputAt(host, "editor-native-chart-data-value-0-0").value).toBe(
      "12",
    );
    expect(inputAt(host, "editor-native-chart-data-value-1-3").value).toBe(
      "17",
    );

    const apply = host.querySelector<HTMLButtonElement>(
      "[data-testid='editor-native-chart-data-apply']",
    )!;
    expect(apply.disabled).toBe(true);
    apply.click();
    expect(onApply).not.toHaveBeenCalled();

    // Reverting to the original value keeps Apply disabled.
    const value = inputAt(host, "editor-native-chart-data-value-0-0");
    typeInto(value, "99");
    expect(apply.disabled).toBe(false);
    typeInto(value, "12");
    expect(apply.disabled).toBe(true);
    expect(onApply).not.toHaveBeenCalled();
    dispose();
  });

  it("validates cells inline and only applies a valid changed draft", () => {
    const { host, model, onApply, dispose } = mountDialog("barChart");
    const apply = host.querySelector<HTMLButtonElement>(
      "[data-testid='editor-native-chart-data-apply']",
    )!;
    const value = inputAt(host, "editor-native-chart-data-value-0-1");

    typeInto(value, "not-a-number");
    expect(apply.disabled).toBe(true);
    expect(value.getAttribute("aria-invalid")).toBe("true");
    expect(
      host.querySelector(".oasis-editor-native-chart-data-errors")?.textContent,
    ).toContain("Enter a valid number or leave the cell blank.");
    apply.click();
    expect(onApply).not.toHaveBeenCalled();

    typeInto(value, "42.5");
    expect(apply.disabled).toBe(false);
    expect(value.getAttribute("aria-invalid")).toBeNull();
    expect(
      host.querySelector(".oasis-editor-native-chart-data-errors"),
    ).toBeNull();
    apply.click();

    expect(onApply).toHaveBeenCalledOnce();
    const draft = (
      onApply.mock.calls[0] as unknown as [NativeChartDataDraft]
    )[0];
    expect(draft.series[0]!.values[1]).toBe("42.5");
    const parsed = parseNativeChartDataDraft(model, draft);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.model.series[0]!.values.points).toContainEqual({
        index: 1,
        value: 42.5,
      });
    }
    dispose();
  });

  it("edits names, adds and removes series and points while keeping identities", () => {
    const { host, onApply, dispose } = mountDialog("barChart");

    typeInto(inputAt(host, "editor-native-chart-data-series-name-0"), "East");
    typeInto(
      inputAt(host, "editor-native-chart-data-category-2"),
      "Q3-updated",
    );

    host
      .querySelector<HTMLButtonElement>(
        "[data-testid='editor-native-chart-data-add-series']",
      )!
      .click();
    expect(inputAt(host, "editor-native-chart-data-series-name-2").value).toBe(
      "Series 3",
    );
    expect(inputAt(host, "editor-native-chart-data-value-2-0").value).toBe("");

    host
      .querySelector<HTMLButtonElement>(
        "[data-testid='editor-native-chart-data-add-point']",
      )!
      .click();
    expect(inputAt(host, "editor-native-chart-data-category-4").value).toBe(
      "Category 5",
    );
    expect(
      host.querySelector("[data-testid='editor-native-chart-data-value-2-4']"),
    ).not.toBeNull();

    host
      .querySelector<HTMLButtonElement>(
        "[data-testid='editor-native-chart-data-remove-point-4']",
      )!
      .click();
    expect(
      host.querySelector("[data-testid='editor-native-chart-data-value-2-4']"),
    ).toBeNull();

    // Removing the original first series keeps the second series' identity.
    host
      .querySelector<HTMLButtonElement>(
        "[data-testid='editor-native-chart-data-remove-series-0']",
      )!
      .click();
    expect(inputAt(host, "editor-native-chart-data-series-name-0").value).toBe(
      "Series 2",
    );
    expect(
      host.querySelector(
        "[data-testid='editor-native-chart-data-series-name-2']",
      ),
    ).toBeNull();

    host
      .querySelector<HTMLButtonElement>(
        "[data-testid='editor-native-chart-data-apply']",
      )!
      .click();
    expect(onApply).toHaveBeenCalledOnce();
    const draft = (
      onApply.mock.calls[0] as unknown as [NativeChartDataDraft]
    )[0];
    expect(draft.series).toHaveLength(2);
    expect(draft.series[0]!.index).toBe(1);
    expect(draft.series[0]!.order).toBe(1);
    expect(draft.series[0]!.name).toBe("Series 2");
    expect(draft.series[1]!.index).toBe(2);
    expect(draft.series[1]!.order).toBe(2);
    expect(draft.pointCount).toBe(4);
    expect(draft.series[0]!.categories?.[2]).toBe("Q3-updated");
    dispose();
  });

  it("supports grid keyboard navigation and Escape close", () => {
    const { host, onClose, dispose } = mountDialog("barChart");
    const category = inputAt(host, "editor-native-chart-data-category-0");
    category.focus();

    const press = (key: string): KeyboardEvent => {
      const event = new KeyboardEvent("keydown", {
        key,
        bubbles: true,
        cancelable: true,
      });
      document.activeElement!.dispatchEvent(event);
      return event;
    };

    const right = press("ArrowRight");
    expect(right.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(
      inputAt(host, "editor-native-chart-data-value-0-0"),
    );
    press("ArrowDown");
    expect(document.activeElement).toBe(
      inputAt(host, "editor-native-chart-data-value-0-1"),
    );
    press("ArrowLeft");
    expect(document.activeElement).toBe(
      inputAt(host, "editor-native-chart-data-category-1"),
    );
    press("ArrowUp");
    expect(document.activeElement).toBe(category);
    press("Enter");
    expect(document.activeElement).toBe(
      inputAt(host, "editor-native-chart-data-category-1"),
    );

    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    expect(onClose).toHaveBeenCalledOnce();
    dispose();
  });

  it("shows per-series X/Y columns for scatter charts and navigates them", () => {
    const { host, onApply, dispose } = mountDialog("scatterChart");
    expect(
      host.querySelector("[data-testid='editor-native-chart-data-category-0']"),
    ).toBeNull();
    expect(inputAt(host, "editor-native-chart-data-x-0-0").value).toBe("1");
    expect(inputAt(host, "editor-native-chart-data-y-0-0").value).toBe("2");
    expect(inputAt(host, "editor-native-chart-data-x-1-4").value).toBe("5");

    const x00 = inputAt(host, "editor-native-chart-data-x-0-0");
    x00.focus();
    const press = (key: string): void => {
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", {
          key,
          bubbles: true,
          cancelable: true,
        }),
      );
    };
    press("ArrowRight");
    expect(document.activeElement).toBe(
      inputAt(host, "editor-native-chart-data-y-0-0"),
    );
    press("ArrowUp");
    expect(document.activeElement).toBe(
      inputAt(host, "editor-native-chart-data-series-name-0"),
    );
    press("ArrowRight");
    expect(document.activeElement).toBe(
      inputAt(host, "editor-native-chart-data-series-name-1"),
    );
    press("ArrowDown");
    expect(document.activeElement).toBe(
      inputAt(host, "editor-native-chart-data-x-1-0"),
    );

    typeInto(inputAt(host, "editor-native-chart-data-x-0-1"), "22");
    typeInto(inputAt(host, "editor-native-chart-data-y-0-1"), "bad");
    expect(
      host.querySelector<HTMLButtonElement>(
        "[data-testid='editor-native-chart-data-apply']",
      )!.disabled,
    ).toBe(true);
    typeInto(inputAt(host, "editor-native-chart-data-y-0-1"), "4.5");
    host
      .querySelector<HTMLButtonElement>(
        "[data-testid='editor-native-chart-data-apply']",
      )!
      .click();
    expect(onApply).toHaveBeenCalledOnce();
    const draft = (
      onApply.mock.calls[0] as unknown as [NativeChartDataDraft]
    )[0];
    expect(draft.series[0]!.xValues?.[1]).toBe("22");
    expect(draft.series[0]!.values[1]).toBe("4.5");
    expect(host.textContent).toContain("X Value");
    expect(host.textContent).toContain("Y Value");
    dispose();
  });

  it("locks source-backed charts to their series and point shape", () => {
    const { host, onApply, dispose } = mountDialog("barChart", {
      sourceBacked: true,
    });
    expect(host.textContent).toContain(
      "This chart is connected to an embedded workbook.",
    );
    for (const testId of [
      "editor-native-chart-data-add-series",
      "editor-native-chart-data-add-point",
      "editor-native-chart-data-remove-series-0",
      "editor-native-chart-data-remove-point-0",
    ]) {
      const button = host.querySelector<HTMLButtonElement>(
        `[data-testid='${testId}']`,
      )!;
      expect(button.disabled, testId).toBe(true);
    }
    const apply = host.querySelector<HTMLButtonElement>(
      "[data-testid='editor-native-chart-data-apply']",
    )!;
    typeInto(inputAt(host, "editor-native-chart-data-value-0-0"), "31");
    expect(apply.disabled).toBe(false);
    apply.click();
    expect(onApply).toHaveBeenCalledOnce();
    const draft = (
      onApply.mock.calls[0] as unknown as [NativeChartDataDraft]
    )[0];
    expect(draft.series[0]!.values[0]).toBe("31");
    expect(draft.series).toHaveLength(2);
    dispose();
  });
});
