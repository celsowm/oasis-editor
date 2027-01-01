import { render } from "solid-js/web";
import { describe, expect, it } from "vitest";
import { createTranslator } from "@/i18n/index.js";
import { SectionGroup } from "@/ui/components/Toolbar/groups/SectionGroup.js";
import type { ToolbarActionApi } from "@/ui/components/Toolbar/schema/items.js";

function createApi(): ToolbarActionApi {
  return {
    commands: {
      canExecute: () => true,
      execute: () => undefined,
      state: () => ({
        isEnabled: true,
        isActive: false,
        value: undefined,
      }),
    },
    t: createTranslator(() => "pt-BR"),
    focusEditor: () => undefined,
  };
}

describe("SectionGroup", () => {
  it("renders identifiable orientation and section-break options", () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const dispose = render(() => <SectionGroup api={createApi()} />, container);

    const panel = container.querySelector(".oasis-editor-section-panel");
    expect(panel).not.toBeNull();
    expect(
      panel?.querySelectorAll(".oasis-editor-section-action"),
    ).toHaveLength(4);
    expect(
      panel?.querySelectorAll(".oasis-editor-section-line-number"),
    ).toHaveLength(4);
    expect(panel?.textContent).toContain("Retrato");
    expect(panel?.textContent).toContain("Paisagem");
    expect(panel?.textContent).toContain("Próxima Página");
    expect(panel?.textContent).toContain("Contínua");
    expect(panel?.textContent).toContain("Quebras de seção");
    expect(panel?.textContent).toContain("Direção do texto");
    expect(
      panel
        ?.querySelector('[data-testid="editor-toolbar-section-direction-lrTb"]')
        ?.getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      panel?.querySelectorAll(".oasis-editor-section-action > svg"),
    ).toHaveLength(4);
    expect(
      panel
        ?.querySelector('[data-testid="editor-toolbar-orientation-portrait"]')
        ?.getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      panel
        ?.querySelector('[data-testid="editor-toolbar-orientation-landscape"]')
        ?.getAttribute("aria-pressed"),
    ).toBe("false");

    expect(panel?.textContent).toContain("Números de linha");
    for (const mode of [
      "none",
      "continuous",
      "restartPage",
      "restartSection",
    ]) {
      const option = panel?.querySelector(
        `[data-testid="editor-toolbar-line-numbers-${mode}"]`,
      );
      expect(option, mode).not.toBeNull();
      expect(option?.getAttribute("aria-pressed")).toBe("false");
    }

    dispose();
  });

  it("marks the active line-numbering mode as pressed and runs the command", () => {
    const executed: unknown[] = [];
    const api = createApi();
    api.commands.state = (name: string) => ({
      isEnabled: true,
      isActive: false,
      value: name === "setSectionLineNumbering" ? "restartPage" : undefined,
    });
    api.commands.execute = ((command: unknown) => {
      executed.push(command);
    }) as never;
    const container = document.createElement("div");
    document.body.appendChild(container);
    const dispose = render(() => <SectionGroup api={api} />, container);

    const active = container.querySelector(
      '[data-testid="editor-toolbar-line-numbers-restartPage"]',
    ) as HTMLButtonElement;
    expect(active.getAttribute("aria-pressed")).toBe("true");
    (
      container.querySelector(
        '[data-testid="editor-toolbar-line-numbers-continuous"]',
      ) as HTMLButtonElement
    ).click();
    expect(executed).toEqual([
      { name: "setSectionLineNumbering", payload: "continuous" },
    ]);
    container
      .querySelector<HTMLButtonElement>(
        '[data-testid="editor-toolbar-section-direction-tbRl"]',
      )!
      .click();
    expect(executed[1]).toEqual({
      name: "setSectionTextDirection",
      payload: "tbRl",
    });

    dispose();
  });
});
