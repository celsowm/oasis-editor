import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "solid-js/web";
import {
  SmartArtGallery,
  type SmartArtGallerySection,
} from "@/ui/components/Toolbar/SmartArtGallery.js";
import { I18nProvider } from "@/i18n/I18nContext.js";
import { createTranslator } from "@/i18n/index.js";
import {
  moveSmartArtNode,
  promoteSmartArtNode,
} from "@/ooxml/word/smartArtHierarchy.js";
import { createDefaultSmartArtModel } from "@/core/commands/nativeSmartArt.js";
import type { ToolbarActionApi } from "@/ui/components/Toolbar/schema/items.js";
import type { SmartArtModel } from "@/ooxml/word/smartArtModel.js";

function mount(
  model: SmartArtModel | null = null,
  convertible = false,
  selectedNodeId?: string,
  sourceNodes: { id: string; text: string }[] = [],
  section?: SmartArtGallerySection,
) {
  const execute = vi.fn();
  const focusEditor = vi.fn();
  const api = {
    commands: {
      canExecute: () => true,
      execute,
      state: (command: string) => ({
        isEnabled: command === "convertImportedSmartArt" ? convertible : true,
        isActive: false,
        value:
          command === "setSmartArtNodeText"
            ? sourceNodes
            : command === "selectSmartArtNode"
              ? selectedNodeId
              : command === "resizeNativeSmartArt"
                ? model
                  ? { width: 480, height: 288 }
                  : null
                : model,
      }),
    },
    t: createTranslator(() => "pt-BR"),
    focusEditor,
  } as unknown as ToolbarActionApi;
  const host = document.createElement("div");
  document.body.appendChild(host);
  const dispose = render(
    () => (
      <I18nProvider translator={createTranslator(() => "pt-BR")}>
        <SmartArtGallery api={api} section={section} />
      </I18nProvider>
    ),
    host,
  );
  return { host, execute, focusEditor, dispose };
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("SmartArt toolbar", () => {
  it.each([
    ["nodes", "editor-smartart-node-text"],
    ["layout", "editor-smartart-layout"],
    ["colors", "editor-smartart-palette-teal"],
    ["size", "editor-smartart-width"],
  ] as const)(
    "renders only its contextual %s controls",
    (section, expected) => {
      const { host, dispose } = mount(
        createDefaultSmartArtModel("orgChart"),
        false,
        "1",
        [],
        section,
      );
      for (const id of [
        "editor-smartart-node-text",
        "editor-smartart-layout",
        "editor-smartart-palette-teal",
        "editor-smartart-width",
      ])
        expect(!!host.querySelector(`[data-testid="${id}"]`)).toBe(
          id === expected,
        );
      dispose();
    },
  );
  it("changes a layout through its contextual selector", () => {
    const { host, execute, dispose } = mount(
      createDefaultSmartArtModel("orgChart"),
      false,
      "1",
      [],
      "layout",
    );
    const select = host.querySelector<HTMLSelectElement>(
      '[data-testid="editor-smartart-layout"]',
    )!;
    expect(select.value).toBe("orgChart");
    select.value = "cycle";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    expect(execute).toHaveBeenCalledWith("setSmartArtLayout", {
      layout: "cycle",
    });
    dispose();
  });
  it("disables impossible hierarchy operations", () => {
    const { host, dispose } = mount(
      createDefaultSmartArtModel("orgChart"),
      false,
      "1",
      [],
      "nodes",
    );
    expect(
      host.querySelector<HTMLButtonElement>(
        '[data-testid="editor-smartart-promote"]',
      )?.disabled,
    ).toBe(true);
    expect(
      host.querySelector<HTMLButtonElement>(
        '[data-testid="editor-smartart-demote"]',
      )?.disabled,
    ).toBe(true);
    dispose();
    const child = mount(
      createDefaultSmartArtModel("orgChart"),
      false,
      "3",
      [],
      "nodes",
    );
    expect(
      child.host.querySelector<HTMLButtonElement>(
        '[data-testid="editor-smartart-promote"]',
      )?.disabled,
    ).toBe(false);
    expect(
      child.host.querySelector<HTMLButtonElement>(
        '[data-testid="editor-smartart-demote"]',
      )?.disabled,
    ).toBe(false);
    child.dispose();
  });
  it("lists nodes in hierarchy order, and enables valid root and sibling moves", () => {
    const model = moveSmartArtNode(
      promoteSmartArtNode(createDefaultSmartArtModel("orgChart"), "2"),
      "2",
      "up",
    );
    const { host, execute, dispose } = mount(model, false, "2", [], "nodes");
    const select = host.querySelector<HTMLSelectElement>(
      '[data-testid="editor-smartart-node-select"]',
    )!;
    expect(Array.from(select.options).map((o) => o.value)).toEqual([
      "2",
      "1",
      "3",
      "4",
    ]);
    expect(select.options[2]!.text).toContain("↳");
    expect(
      host.querySelector<HTMLButtonElement>(
        '[data-testid="editor-smartart-move-up"]',
      )?.disabled,
    ).toBe(true);
    const down = host.querySelector<HTMLButtonElement>(
      '[data-testid="editor-smartart-move-down"]',
    )!;
    expect(down.disabled).toBe(false);
    down.click();
    expect(execute).toHaveBeenCalledWith("moveSmartArtNode", {
      nodeId: "2",
      direction: "down",
    });
    dispose();
  });
  it("does not offer insertion or foreign styling in a contextual section", () => {
    const { host, dispose } = mount(
      null,
      false,
      undefined,
      [{ id: "1", text: "Source" }],
      "colors",
    );
    expect(
      host.querySelector('[data-testid^="editor-toolbar-smartart-"]'),
    ).toBeNull();
    expect(
      host.querySelector('[data-testid^="editor-smartart-palette-"]'),
    ).toBeNull();
    expect(
      host.querySelector('[data-testid="editor-smartart-source-node-editor"]'),
    ).toBeNull();
    dispose();
  });

  it("offers all eight localized layout families and dispatches insertion", () => {
    const { host, execute, focusEditor, dispose } = mount();
    expect(
      host.querySelectorAll(".oasis-editor-chart-gallery-tile"),
    ).toHaveLength(8);
    const org = host.querySelector<HTMLButtonElement>(
      '[data-testid="editor-toolbar-smartart-orgChart"]',
    )!;
    expect(org.getAttribute("aria-label")).toBe("Organograma");
    org.click();
    expect(execute).toHaveBeenCalledWith("insertNativeSmartArt", "orgChart");
    expect(focusEditor).toHaveBeenCalled();
    dispose();
  });
  it("edits the selected node through the command bus", () => {
    const { host, execute, dispose } = mount(
      createDefaultSmartArtModel("orgChart"),
    );
    const input = host.querySelector<HTMLInputElement>(
      '[data-testid="editor-smartart-node-text"]',
    )!;
    expect(input.value).toBe("Headings");
    input.value = "Diretoria";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    host
      .querySelector<HTMLButtonElement>(
        '[data-testid="editor-smartart-apply-text"]',
      )!
      .click();
    expect(execute).toHaveBeenCalledWith("setSmartArtNodeText", {
      nodeId: "1",
      text: "Diretoria",
    });
    dispose();
  });
  it("shows six localized swatches, active palette, and dispatches a palette change", () => {
    const { host, execute, dispose } = mount({
      ...createDefaultSmartArtModel("orgChart"),
      palette: "teal",
    });
    expect(
      host.querySelectorAll('[data-testid^="editor-smartart-palette-"]'),
    ).toHaveLength(6);
    const teal = host.querySelector(
      '[data-testid="editor-smartart-palette-teal"]',
    )!;
    expect(teal.getAttribute("aria-label")).toBe("Verde-petróleo");
    expect(teal.getAttribute("aria-pressed")).toBe("true");
    const blue = host.querySelector<HTMLButtonElement>(
      '[data-testid="editor-smartart-palette-blue"]',
    )!;
    expect(blue.getAttribute("aria-pressed")).toBe("false");
    blue.click();
    expect(execute).toHaveBeenCalledWith("setSmartArtPalette", {
      palette: "blue",
    });
    dispose();
  });
  it("offers explicit conversion only for an eligible selected source", () => {
    const { host, execute, dispose } = mount(null, true);
    host
      .querySelector<HTMLButtonElement>(
        '[data-testid="editor-smartart-convert"]',
      )!
      .click();
    expect(execute).toHaveBeenCalledWith("convertImportedSmartArt");
    dispose();
  });
  it("offers only a source text editor for verified imported nodes", () => {
    const { host, execute, dispose } = mount(null, false, undefined, [
      { id: "source-1", text: "Importado" },
      { id: "source-2", text: "Segundo" },
    ]);
    expect(
      host.querySelector('[data-testid="editor-smartart-source-node-editor"]'),
    ).not.toBeNull();
    expect(
      host.querySelector('[data-testid="editor-smartart-node-editor"]'),
    ).toBeNull();
    expect(
      host.querySelector('[data-testid="editor-smartart-resize"]'),
    ).toBeNull();
    expect(
      host.querySelector('[data-testid^="editor-smartart-palette-"]'),
    ).toBeNull();
    expect(
      host.querySelector('[data-testid="editor-toolbar-smartart-orgChart"]'),
    ).toBeNull();
    const input = host.querySelector<HTMLInputElement>(
      '[data-testid="editor-smartart-source-node-text"]',
    )!;
    expect(input.value).toBe("Importado");
    input.value = "Novo texto";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    host
      .querySelector<HTMLButtonElement>(
        '[data-testid="editor-smartart-source-apply-text"]',
      )!
      .click();
    expect(execute).toHaveBeenCalledWith("setSmartArtNodeText", {
      nodeId: "source-1",
      text: "Novo texto",
    });
    dispose();
  });

  it("opens the imported text panel on the directly selected logical node", () => {
    const { host, execute, dispose } = mount(null, false, "source-2", [
      { id: "source-1", text: "Importado" },
      { id: "source-2", text: "Segundo" },
    ]);
    const input = host.querySelector<HTMLInputElement>(
      '[data-testid="editor-smartart-source-node-text"]',
    )!;
    expect(input.value).toBe("Segundo");
    input.value = "Diretoria";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    host
      .querySelector<HTMLButtonElement>(
        '[data-testid="editor-smartart-source-apply-text"]',
      )!
      .click();
    expect(execute).toHaveBeenCalledWith("setSmartArtNodeText", {
      nodeId: "source-2",
      text: "Diretoria",
    });
    dispose();
  });

  it("dispatches new dimensions without mutating the model", () => {
    const { host, execute, dispose } = mount(
      createDefaultSmartArtModel("orgChart"),
    );
    const input = host.querySelector<HTMLInputElement>(
      '[data-testid="editor-smartart-width"]',
    )!;
    expect(input.value).toBe("480");
    input.value = "600";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    host
      .querySelector<HTMLButtonElement>(
        '[data-testid="editor-smartart-resize"]',
      )!
      .click();
    expect(execute).toHaveBeenCalledWith("resizeNativeSmartArt", {
      width: 600,
      height: 288,
    });
    dispose();
  });
  it("edits the node selected directly on the canvas", () => {
    const { host, execute, dispose } = mount(
      createDefaultSmartArtModel("orgChart"),
      false,
      "3",
    );
    const input = host.querySelector<HTMLInputElement>(
      '[data-testid="editor-smartart-node-text"]',
    )!;
    expect(input.value).toBe("Second");
    input.value = "Gerência";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    host
      .querySelector<HTMLButtonElement>(
        '[data-testid="editor-smartart-apply-text"]',
      )!
      .click();
    expect(execute).toHaveBeenCalledWith("setSmartArtNodeText", {
      nodeId: "3",
      text: "Gerência",
    });
    dispose();
  });
});
