import { describe, expect, it, vi } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import { createDefaultSmartArtData } from "@/core/commands/nativeSmartArt.js";
import {
  getParagraphs,
  paragraphOffsetToPosition,
  type EditorState,
} from "@/core/model.js";
import { buildEssentialsDocument } from "@/ui/app/essentials/document.js";
import { buildEssentialsGate } from "@/ui/app/essentials/gate.js";
import { buildDocumentAndBrowserCommands } from "@/plugins/internal/essentialsCommandGroups/documentAndBrowser.js";
import { createActionCommandBuilder } from "@/plugins/internal/essentialsCommandBuilders.js";
import type { CreateEditorEssentialsPluginOptions } from "@/ui/app/essentials/types.js";
import { createDefaultToolbarPreset } from "@/ui/components/Toolbar/presets/defaultToolbar.js";
import {
  buildRibbonTabDefinitions,
  visibleRibbonItems,
} from "@/ui/components/Toolbar/ribbon/ribbonModel.js";
import type { ToolbarActionApi } from "@/ui/components/Toolbar/schema/items.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { attachDocxSourcePackage } from "@/import/docx/opc/sourcePackage.js";

function authored(): EditorState {
  const p = createEditorParagraphFromRuns([
    { text: "\uFFFC", nativeSmartArt: createDefaultSmartArtData() },
    { text: "Neighbor" },
  ]);
  return selectDiagram(
    createEditorStateFromDocument(createEditorDocument([p])),
  );
}

function selectDiagram(state: EditorState): EditorState {
  const p = getParagraphs(state)[0]!;
  return {
    ...state,
    selection: {
      anchor: paragraphOffsetToPosition(p, 0),
      focus: paragraphOffsetToPosition(p, 1),
    },
  };
}

function setup(initial: EditorState) {
  let current = initial;
  let readOnly = false;
  const applyTransactionalState = vi.fn(
    (producer: (state: EditorState) => EditorState) => {
      current = producer(current);
    },
  );
  const options = {
    state: () => current,
    isReadOnly: () => readOnly,
    applyTransactionalState,
  } as unknown as CreateEditorEssentialsPluginOptions;
  const gate = buildEssentialsGate(options);
  const document = buildEssentialsDocument(options);
  const commands = buildDocumentAndBrowserCommands({
    gate,
    style: { state: () => ({}) },
    document,
    link: {},
    image: { isSelected: () => false },
    browser: {},
    actionCommand: createActionCommandBuilder(gate.isCommandEnabled),
  } as unknown as Parameters<typeof buildDocumentAndBrowserCommands>[0]);
  const state = (name: string) =>
    commands[name]?.refresh?.(undefined, undefined) ?? { isEnabled: false };
  const t: ToolbarActionApi["t"] = (key) => key;
  const api = { commands: { state }, t } as unknown as ToolbarActionApi;
  const items = createDefaultToolbarPreset(t);
  return {
    commands,
    state,
    applyTransactionalState,
    current: () => current,
    set: (value: EditorState) => {
      current = value;
    },
    readOnly: (value: boolean) => {
      readOnly = value;
    },
    tab: () =>
      buildRibbonTabDefinitions(t, api, items).find(
        (d) => d.id === "smartArtDesign",
      ),
    controls: () =>
      visibleRibbonItems(
        items.filter((i) => i.tab === "smartArtDesign"),
        api,
      ).map((i) => i.id.split("-").at(-1)),
  };
}

describe("SmartArt contextual ribbon wiring", () => {
  it("exposes only authored selection actions, no mutation on context refresh or execute", () => {
    const state = authored();
    const h = setup(state);
    expect(h.tab()?.contextual).toBe(true);
    expect(h.controls()).toEqual(["nodes", "layout", "colors", "size"]);
    h.commands.smartArtContext!.execute();
    expect(h.current()).toBe(state);
    expect(h.applyTransactionalState).not.toHaveBeenCalled();
    const p = getParagraphs(state)[0]!;
    const point = paragraphOffsetToPosition(p, 1);
    h.set({ ...state, selection: { anchor: point, focus: point } });
    expect(h.tab()).toBeUndefined();
    expect(h.controls()).toEqual([]);
    h.set(state);
    h.readOnly(true);
    expect(h.tab()).toBeUndefined();
    expect(h.controls()).toEqual([]);
  });
  it("enables reset only for an editable diagram with custom colors", () => {
    const h = setup(authored());
    expect(h.state("resetSmartArtFormatting").isEnabled).toBe(false);
    h.commands.setSmartArtPalette!.execute({ palette: "teal" });
    expect(h.state("resetSmartArtFormatting").isEnabled).toBe(true);
    h.readOnly(true);
    expect(h.state("resetSmartArtFormatting").isEnabled).toBe(false);
    h.readOnly(false);
    h.commands.resetSmartArtFormatting!.execute();
    expect(h.state("resetSmartArtFormatting").isEnabled).toBe(false);
    expect(h.applyTransactionalState).toHaveBeenCalledTimes(2);
  });
  it("exposes source text/explicit conversion only on imported diagram", async () => {
    const input = await exportEditorDocumentToDocx(authored().document);
    const doc = await attachDocxSourcePackage(
      await importDocxToEditorDocument(input),
      input,
    );
    const h = setup(selectDiagram(createEditorStateFromDocument(doc)));
    expect(h.tab()?.contextual).toBe(true);
    expect(h.controls()).toEqual(["nodes"]);
    expect(h.state("setSmartArtNodeText").isEnabled).toBe(true);
    expect(h.state("convertImportedSmartArt").isEnabled).toBe(true);
    expect(h.state("setSmartArtPalette").isEnabled).toBe(false);
    expect(h.state("resetSmartArtFormatting").isEnabled).toBe(false);
    expect(h.state("resizeNativeSmartArt").isEnabled).toBe(false);
    expect(h.state("moveSmartArtNode").isEnabled).toBe(false);
    h.commands.convertImportedSmartArt!.execute();
    expect(h.controls()).toEqual(["nodes", "layout", "colors", "size"]);
    expect(h.applyTransactionalState).toHaveBeenCalledTimes(1);
    expect(h.state("moveSmartArtNode").isEnabled).toBe(true);
    h.commands.moveSmartArtNode!.execute({ nodeId: "3", direction: "up" });
    const moved = getParagraphs(h.current())[0]!.runs.find(
      (r) => r.kind === "nativeSmartArt",
    );
    if (moved?.kind !== "nativeSmartArt")
      throw Error("Missing converted model");
    expect(moved.nativeSmartArt.model.nodes.get("1")?.children).toEqual([
      "3",
      "2",
      "4",
    ]);
  });
});
