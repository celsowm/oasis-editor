import { describe, expect, it, vi } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import { createDefaultNativeChartData } from "@/core/commands/nativeChart.js";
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
import type { OasisCommand } from "@/core/plugin.js";

function authoredChartState(): EditorState {
  const paragraph = createEditorParagraphFromRuns([
    {
      text: "\uFFFC",
      nativeChart: createDefaultNativeChartData({ kind: "barChart" }),
    },
    { text: "after" },
  ]);
  const base = createEditorStateFromDocument(createEditorDocument([paragraph]));
  return {
    ...base,
    selection: {
      anchor: paragraphOffsetToPosition(paragraph, 0),
      focus: paragraphOffsetToPosition(paragraph, 1),
    },
  };
}

function textState(): EditorState {
  const paragraph = createEditorParagraphFromRuns([{ text: "plain text" }]);
  const base = createEditorStateFromDocument(createEditorDocument([paragraph]));
  return {
    ...base,
    selection: {
      anchor: paragraphOffsetToPosition(paragraph, 0),
      focus: paragraphOffsetToPosition(paragraph, 3),
    },
  };
}

function setup(initial: EditorState, readOnly = false) {
  let state = initial;
  let readOnlyFlag = readOnly;
  const applyTransactionalState = vi.fn(
    (producer: (current: EditorState) => EditorState): void => {
      const next = producer(state);
      if (next !== state) state = next;
    },
  );
  const options = {
    state: (): EditorState => state,
    isReadOnly: (): boolean => readOnlyFlag,
    openNativeChartData: vi.fn(),
    applyTransactionalState,
  } as unknown as CreateEditorEssentialsPluginOptions;
  const gate = buildEssentialsGate(options);
  const document = buildEssentialsDocument(options);
  const commands = buildDocumentAndBrowserCommands({
    gate,
    style: { state: () => ({}) },
    document,
    link: {},
    image: {},
    browser: {},
    actionCommand: createActionCommandBuilder(gate.isCommandEnabled),
  } as unknown as Parameters<typeof buildDocumentAndBrowserCommands>[0]);
  return {
    commands,
    applyTransactionalState,
    state: (): EditorState => state,
    setState: (next: EditorState): void => {
      state = next;
    },
    setReadOnly: (value: boolean): void => {
      readOnlyFlag = value;
    },
  };
}

const resizeCommand = (
  commands: ReturnType<typeof buildDocumentAndBrowserCommands>,
): OasisCommand => {
  const command = commands.resizeNativeChart;
  if (!command) throw new Error("Missing resizeNativeChart");
  return command;
};

const isEnabled = (command: OasisCommand): boolean =>
  command.refresh?.(undefined, undefined)?.isEnabled === true;

describe("native chart numeric resize command wiring (OX-021 P)", () => {
  it("enables only for an editable resizable chart and follows read-only", () => {
    const h = setup(authoredChartState());
    expect(isEnabled(resizeCommand(h.commands))).toBe(true);
    h.setState(textState());
    expect(isEnabled(resizeCommand(h.commands))).toBe(false);
    h.setState(authoredChartState());
    h.setReadOnly(true);
    expect(isEnabled(resizeCommand(h.commands))).toBe(false);
  });

  it("commits numeric dimensions through the shared transaction path", () => {
    const initial = authoredChartState();
    const h = setup(initial);
    const command = resizeCommand(h.commands);
    command.execute({ width: 640, height: 360 }, undefined);
    expect(h.applyTransactionalState).toHaveBeenCalledOnce();
    const run = getParagraphs(h.state())[0]!.runs.find(
      (candidate) => candidate.kind === "nativeChart",
    );
    expect(run?.kind === "nativeChart" && run.nativeChart.width).toBe(640);
    expect(run?.kind === "nativeChart" && run.nativeChart.height).toBe(360);
    // Invalid and malformed payloads stay no-ops.
    command.execute({ width: 0 }, undefined);
    command.execute(null, undefined);
    expect(h.state().document.sections![0]!.blocks[0]).toBe(
      getParagraphs(h.state())[0],
    );
    const current = getParagraphs(h.state())[0]!.runs.find(
      (candidate) => candidate.kind === "nativeChart",
    );
    expect(current?.kind === "nativeChart" && current.nativeChart.width).toBe(640);
  });
});
