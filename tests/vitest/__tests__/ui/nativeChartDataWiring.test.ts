import { describe, expect, it, vi } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import { createDefaultNativeChartData } from "@/core/commands/nativeChart.js";
import {
  createNativeChartDataDraft,
  parseNativeChartDataDraft,
  setNativeChartDataValue,
  type NativeChartDataDraft,
} from "@/core/commands/nativeChartData.js";
import {
  getParagraphs,
  paragraphOffsetToPosition,
  type EditorOpaqueRunData,
  type EditorParagraphNode,
  type EditorState,
} from "@/core/model.js";
import { buildEssentialsDocument } from "@/ui/app/essentials/document.js";
import { buildEssentialsGate } from "@/ui/app/essentials/gate.js";
import { buildDocumentAndBrowserCommands } from "@/plugins/internal/essentialsCommandGroups/documentAndBrowser.js";
import { createActionCommandBuilder } from "@/plugins/internal/essentialsCommandBuilders.js";
import type { CreateEditorEssentialsPluginOptions } from "@/ui/app/essentials/types.js";
import type { OasisCommand } from "@/core/plugin.js";

function stateWithSelection(
  runs: Parameters<typeof createEditorParagraphFromRuns>[0],
  start: number,
  end: number,
): EditorState {
  const paragraph = createEditorParagraphFromRuns(runs);
  const base = createEditorStateFromDocument(createEditorDocument([paragraph]));
  return {
    ...base,
    selection: {
      anchor: paragraphOffsetToPosition(paragraph, start),
      focus: paragraphOffsetToPosition(paragraph, end),
    },
  };
}

const authoredChartState = (): EditorState =>
  stateWithSelection(
    [
      {
        text: "\uFFFC",
        nativeChart: createDefaultNativeChartData({ kind: "barChart" }),
      },
      { text: "after" },
    ],
    0,
    1,
  );

const textState = (): EditorState =>
  stateWithSelection([{ text: "before" }, { text: "after" }], 0, 3);

const sourceChartState = (): EditorState => {
  const opaque: EditorOpaqueRunData = {
    objectKind: "chart",
    signature: "chart-signature",
    fragmentXml: "<w:drawing/>",
    relationshipIds: ["rId1"],
    placement: "inline",
    width: 400,
    height: 300,
  };
  const paragraph: EditorParagraphNode = {
    ...createEditorParagraphFromRuns([{ text: "\uFFFC" }]),
    runs: [
      {
        id: "opaque-run",
        text: "\uFFFC",
        kind: "opaque",
        opaque,
      },
    ],
  };
  const base = createEditorStateFromDocument(createEditorDocument([paragraph]));
  return {
    ...base,
    selection: {
      anchor: paragraphOffsetToPosition(paragraph, 0),
      focus: paragraphOffsetToPosition(paragraph, 1),
    },
  };
};

function setup(initial: EditorState, readOnly = false) {
  let state = initial;
  let readOnlyFlag = readOnly;
  const openNativeChartData = vi.fn();
  const applyTransactionalState = vi.fn(
    (producer: (current: EditorState) => EditorState): void => {
      const next = producer(state);
      if (next !== state) state = next;
    },
  );
  const options = {
    state: (): EditorState => state,
    isReadOnly: (): boolean => readOnlyFlag,
    openNativeChartData,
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
    openNativeChartData,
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

const commandNamed = (
  commands: ReturnType<typeof buildDocumentAndBrowserCommands>,
  name: "openNativeChartData" | "updateNativeChartData",
): OasisCommand => {
  const command = commands[name];
  if (!command) throw new Error(`Missing ${name}`);
  return command;
};

const isEnabled = (command: OasisCommand): boolean =>
  command.refresh?.(undefined, undefined)?.isEnabled === true;

describe("native chart data command wiring (OX-021 G)", () => {
  it("enables open/update only for an editable authored chart selection", () => {
    const h = setup(authoredChartState());
    const open = commandNamed(h.commands, "openNativeChartData");
    const update = commandNamed(h.commands, "updateNativeChartData");

    expect(isEnabled(open)).toBe(true);
    expect(isEnabled(update)).toBe(true);

    h.setState(textState());
    expect(isEnabled(open)).toBe(false);
    expect(isEnabled(update)).toBe(false);

    h.setState(sourceChartState());
    expect(isEnabled(open)).toBe(false);
    expect(isEnabled(update)).toBe(false);

    h.setState(authoredChartState());
    h.setReadOnly(true);
    expect(isEnabled(open)).toBe(false);
    expect(isEnabled(update)).toBe(false);
  });

  it("opens the dialog and applies a changed draft through one transaction", () => {
    const initial = authoredChartState();
    const h = setup(initial);
    const open = commandNamed(h.commands, "openNativeChartData");
    const update = commandNamed(h.commands, "updateNativeChartData");

    open.execute(undefined, undefined);
    expect(h.openNativeChartData).toHaveBeenCalledOnce();

    const chart = getParagraphs(initial)[0]!.runs[0]!;
    if (chart.kind !== "nativeChart") {
      throw new Error("Expected authored chart run");
    }
    const draft = setNativeChartDataValue(
      createNativeChartDataDraft(chart.nativeChart.model),
      0,
      0,
      "99.5",
    );
    update.execute(draft, undefined);
    expect(h.applyTransactionalState).toHaveBeenCalledOnce();
    const next = h.state();
    expect(next).not.toBe(initial);
    const nextBlock = getParagraphs(next)[0]!;
    if (nextBlock.runs[0]!.kind !== "nativeChart") {
      throw new Error("Expected authored chart run after update");
    }
    const parsed = parseNativeChartDataDraft(chart.nativeChart.model, draft);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(nextBlock.runs[0]!.nativeChart.model).toEqual(parsed.model);
    }
    // Selection still wraps the authored chart after the update.
    expect(isEnabled(commandNamed(h.commands, "openNativeChartData"))).toBe(
      true,
    );
  });

  it("ignores unchanged, invalid, and malformed update payloads", () => {
    const initial = authoredChartState();
    const h = setup(initial);
    const update = commandNamed(h.commands, "updateNativeChartData");
    const block = getParagraphs(initial)[0]!;
    if (block.runs[0]!.kind !== "nativeChart") {
      throw new Error("Expected authored chart run");
    }
    const unchanged: NativeChartDataDraft = createNativeChartDataDraft(
      block.runs[0]!.nativeChart.model,
    );
    const invalid: NativeChartDataDraft = setNativeChartDataValue(
      unchanged,
      0,
      0,
      "not-a-number",
    );

    update.execute(unchanged, undefined);
    update.execute(invalid, undefined);
    update.execute(null, undefined);
    expect(h.state()).toBe(initial);
    expect(h.applyTransactionalState).toHaveBeenCalledTimes(2);
  });
});
