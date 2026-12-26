import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "solid-js/web";
import { SmartArtGallery } from "@/ui/components/Toolbar/SmartArtGallery.js";
import { I18nProvider } from "@/i18n/I18nContext.js";
import { createTranslator } from "@/i18n/index.js";
import { createDefaultSmartArtModel } from "@/core/commands/nativeSmartArt.js";
import type { ToolbarActionApi } from "@/ui/components/Toolbar/schema/items.js";
import type { SmartArtModel } from "@/ooxml/word/smartArtModel.js";

function mount(
  model: SmartArtModel | null = null,
  convertible = false,
  selectedNodeId?: string,
  sourceNodes: { id: string; text: string }[] = [],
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
        <SmartArtGallery api={api} />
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
