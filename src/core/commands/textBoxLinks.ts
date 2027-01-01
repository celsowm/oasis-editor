import { createEditorParagraph } from "@/core/editorState.js";
import { cloneStateWithParagraphs } from "@/core/document/blockReplacement.js";
import {
  getDocumentParagraphs,
  getParagraphs,
  type EditorState,
  type EditorTextBoxData,
  type EditorTextRun,
} from "@/core/model.js";
import { getSelectedTextBoxRun } from "./textBox.js";

type BoxRun = Extract<EditorTextRun, { kind: "textBox" }>;

export interface TextBoxLinkOptions {
  targets: { runId: string; name?: string; ordinal: number }[];
  canBreak: boolean;
}

function isTextFrame(box: EditorTextBoxData): boolean {
  return (
    !box.hidden &&
    !box.group &&
    !box.shape?.connector &&
    !box.shape?.freeform?.ink &&
    (box.blocks.length > 0 || !!box.link)
  );
}

function isEmpty(box: EditorTextBoxData): boolean {
  if (box.link || box.blocks.length !== 1) return false;
  const block = box.blocks[0]!;
  return (
    block.type === "paragraph" &&
    !block.list &&
    !block.sdtWrappers?.length &&
    !block.customXmlWrappers?.length &&
    !block.mark?.revision &&
    block.runs.every(
      (run) =>
        run.kind === "text" &&
        !run.text &&
        !run.revision &&
        !run.sdtWrappers?.length &&
        !run.customXmlWrappers?.length,
    )
  );
}

function linkContext(state: EditorState):
  | {
      source: BoxRun;
      chain: BoxRun[];
      targets: TextBoxLinkOptions["targets"];
      boxes: BoxRun[];
      used: Set<number>;
    }
  | undefined {
  const source = getSelectedTextBoxRun(state)?.run;
  if (source?.kind !== "textBox" || !isTextFrame(source.textBox)) return;
  const boxes = getParagraphs(state).flatMap((p) =>
    p.runs.filter((run): run is BoxRun => run.kind === "textBox"),
  );
  if (new Set(boxes.map((run) => run.id)).size !== boxes.length) return;
  const used = new Set<number>();
  const chain: BoxRun[] = [];
  const sourceLink = source.textBox.link;
  const active = new Set(boxes);
  for (const paragraph of getDocumentParagraphs(state.document)) {
    for (const run of paragraph.runs) {
      if (run.kind !== "textBox" || !run.textBox.link) continue;
      const { id, sequence } = run.textBox.link;
      used.add(id);
      if (sourceLink?.id !== id) continue;
      if (
        !active.has(run) ||
        chain[sequence] ||
        (sequence > 0 && run.textBox.blocks.length)
      )
        return;
      chain[sequence] = run;
    }
  }
  if (
    sourceLink &&
    (chain[sourceLink.sequence] !== source ||
      !chain[0] ||
      chain.filter(Boolean).length !== chain.length)
  )
    return;
  const targets: TextBoxLinkOptions["targets"] = [];
  if (!sourceLink || sourceLink.sequence === chain.length - 1) {
    for (const [index, run] of boxes.entries()) {
      if (run !== source && isTextFrame(run.textBox) && isEmpty(run.textBox)) {
        targets.push({
          runId: run.id,
          name: run.textBox.name,
          ordinal: index + 1,
        });
      }
    }
  }
  return { source, chain, targets, used, boxes };
}

export function getTextBoxLinkOptions(state: EditorState): TextBoxLinkOptions {
  const context = linkContext(state);
  return {
    targets: context?.targets ?? [],
    canBreak:
      !!context &&
      (context.source.textBox.link?.sequence ?? 0) < context.chain.length - 1,
  };
}

function replaceBoxes(
  state: EditorState,
  updates: Map<string, EditorTextBoxData>,
): EditorState {
  const paragraphs = getParagraphs(state).map((paragraph) => {
    if (!paragraph.runs.some((run) => updates.has(run.id))) return paragraph;
    return {
      ...paragraph,
      runs: paragraph.runs.map((run): EditorTextRun => {
        const textBox = updates.get(run.id);
        return run.kind === "textBox" && textBox ? { ...run, textBox } : run;
      }),
    };
  });
  return cloneStateWithParagraphs(state, paragraphs, state.selection);
}

export function linkSelectedTextBox(
  state: EditorState,
  targetRunId: string,
): EditorState {
  const context = linkContext(state);
  if (!context?.targets.some((target) => target.runId === targetRunId))
    return state;
  const { source, chain, used } = context;
  const target = context.boxes.find((run) => run.id === targetRunId);
  if (target?.kind !== "textBox" || chain.length > 0xffff) return state;
  const updates = new Map<string, EditorTextBoxData>();
  let id = source.textBox.link?.id;
  if (id === undefined) {
    id = 1;
    while (used.has(id)) id++;
    updates.set(source.id, { ...source.textBox, link: { id, sequence: 0 } });
  }
  updates.set(target.id, {
    ...target.textBox,
    blocks: [],
    link: { id, sequence: chain.length || 1 },
  });
  return replaceBoxes(state, updates);
}

/** The head retains the complete story. Detached frames become independent empty boxes. */
export function breakSelectedTextBoxLink(state: EditorState): EditorState {
  const context = linkContext(state);
  const sequence = context?.source.textBox.link?.sequence;
  if (
    !context ||
    sequence === undefined ||
    sequence >= context.chain.length - 1
  )
    return state;
  const updates = new Map<string, EditorTextBoxData>();
  for (const run of context.chain.slice(sequence === 0 ? 0 : sequence + 1)) {
    updates.set(run.id, {
      ...run.textBox,
      link: undefined,
      blocks: run.textBox.blocks.length
        ? run.textBox.blocks
        : [createEditorParagraph("")],
    });
  }
  return replaceBoxes(state, updates);
}
