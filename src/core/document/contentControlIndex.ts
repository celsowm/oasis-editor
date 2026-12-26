import type {
  EditorDocument,
  EditorBlockNode,
  EditorParagraphNode,
  EditorSdtBlockWrapper,
  EditorTextRun,
} from "@/core/model.js";
import { traverseContentControlStories } from "./contentControlTraversal.js";
type Content = { id?: string };
export interface ControlSpan {
  paragraph: EditorParagraphNode;
  start: number;
  end: number;
  inline: boolean;
}
interface ControlPiece {
  owner: string;
  value: Content | EditorTextRun[];
  span?: ControlSpan;
}
export interface Control {
  wrapper: EditorSdtBlockWrapper;
  pieces: ControlPiece[];
}
const controlCache = new WeakMap<EditorDocument, Map<string, Control>>();

export function collectControls(
  document: EditorDocument,
): Map<string, Control> {
  const cached = controlCache.get(document);
  if (cached) return cached;
  const controls = new Map<string, Control>();
  const add = (wrapper: EditorSdtBlockWrapper, piece: ControlPiece): void => {
    const control = controls.get(wrapper.groupId);
    if (control) control.pieces.push(piece);
    else controls.set(wrapper.groupId, { wrapper, pieces: [piece] });
  };
  const singleParagraph = (
    blocks: EditorBlockNode[],
  ): EditorParagraphNode | undefined =>
    blocks.length === 1 && blocks[0]?.type === "paragraph"
      ? blocks[0]
      : undefined;
  const addStructural = (
    node: Content & { sdtWrappers?: EditorSdtBlockWrapper[] },
    kind: string,
    paragraph?: EditorParagraphNode,
  ): void => {
    for (const wrapper of node.sdtWrappers ?? []) {
      add(wrapper, {
        owner: `${kind}:${node.id}`,
        value: node,
        span: paragraph && {
          paragraph,
          start: 0,
          end: paragraph.runs.length,
          inline: false,
        },
      });
    }
  };
  traverseContentControlStories(document, {
    block: (block) => {
      addStructural(
        block,
        block.type,
        block.type === "paragraph" ? block : undefined,
      );
      if (block.type !== "paragraph") return block;
      const groups = new Map<string, ControlPiece>();
      for (const [index, run] of block.runs.entries()) {
        for (const wrapper of run.sdtWrappers ?? []) {
          const active = groups.get(wrapper.groupId);
          if (active?.span?.end === index) {
            active.span.end += 1;
            (active.value as EditorTextRun[]).push(run);
            continue;
          }
          const piece: ControlPiece = {
            owner: `inline:${block.id}`,
            value: [run],
            span: {
              paragraph: block,
              start: index,
              end: index + 1,
              inline: true,
            },
          };
          groups.set(wrapper.groupId, piece);
          add(wrapper, piece);
        }
      }
      return block;
    },
    row: (row) => {
      addStructural(
        row,
        "row",
        row.cells.length === 1
          ? singleParagraph(row.cells[0]!.blocks)
          : undefined,
      );
    },
    cell: (cell) => addStructural(cell, "cell", singleParagraph(cell.blocks)),
  });
  controlCache.set(document, controls);
  return controls;
}

export function getPlainSpan(
  control: Control | undefined,
): ControlSpan | undefined {
  if (!control || control.pieces.length !== 1) return undefined;
  const { wrapper } = control;
  if (
    !["text", "checkbox", "comboBox", "dropDownList", "date"].includes(
      wrapper.sdtPr.subtype?.kind ?? "",
    ) ||
    (wrapper.sdtPr.showingPlcHdr && wrapper.sdtPr.subtype?.kind === "text")
  )
    return undefined;
  const span = control.pieces[0]!.span;
  if (!span) return undefined;
  if (
    wrapper.sdtPr.subtype?.kind !== "text" &&
    !control.pieces[0]!.owner.startsWith("paragraph:") &&
    !control.pieces[0]!.owner.startsWith("inline:")
  )
    return undefined;
  const runs = span.paragraph.runs.slice(span.start, span.end);
  return runs.length &&
    runs.every(
      (run) =>
        run.kind === "text" &&
        !run.revision &&
        !run.revisionRangeMarker &&
        (span.inline
          ? run.sdtWrappers?.length === 1
          : !run.sdtWrappers?.length),
    )
    ? span
    : undefined;
}

export function spanValue(span: ControlSpan): string {
  return span.paragraph.runs
    .slice(span.start, span.end)
    .map((run) => run.text)
    .join("");
}
