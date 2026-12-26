import type {
  EditorDocument,
  EditorSdtBlockWrapper,
  EditorState,
} from "@/core/model.js";
import { traverseContentControlStories } from "./contentControlTraversal.js";
import {
  collectControls,
  getPlainSpan,
  type Control,
  type ControlSpan,
} from "./contentControlIndex.js";

/** Ignore only the value-dependent properties of a control's wrapper. */
function withoutControlValue(
  wrapper: EditorSdtBlockWrapper,
): EditorSdtBlockWrapper {
  const { showingPlcHdr: _showing, subtype, ...properties } = wrapper.sdtPr;
  const normalized =
    subtype?.kind === "checkbox"
      ? { ...subtype, checked: undefined }
      : subtype?.kind === "date"
        ? { ...subtype, fullDate: undefined }
        : subtype?.kind === "comboBox" || subtype?.kind === "dropDownList"
          ? { ...subtype, lastSelectedValue: undefined }
          : subtype;
  return { ...wrapper, sdtPr: { ...properties, subtype: normalized } };
}
function contentSignature(control: Control): string {
  return JSON.stringify(
    control.pieces.map(({ value }) => value),
    (key, value: unknown) => {
      if (
        key !== "id" ||
        typeof value !== "string" ||
        !value.startsWith("run:")
      )
        return value;
      return undefined;
    },
  );
}

export function lockedChange(
  previous: Map<string, Control>,
  next: Map<string, Control>,
): Control | undefined {
  for (const [id, control] of previous) {
    const lock = control.wrapper.sdtPr.lock;
    if (!lock || lock === "unlocked") continue;
    const candidate = next.get(id);
    const wrapperSignature = (wrapper: EditorSdtBlockWrapper): string =>
      JSON.stringify(
        lock === "sdtLocked" ? withoutControlValue(wrapper) : wrapper,
      );
    if (
      !candidate ||
      wrapperSignature(control.wrapper) !== wrapperSignature(candidate.wrapper)
    )
      return control;
    if (
      control.pieces.length !== candidate.pieces.length ||
      control.pieces.some(
        (piece, index) => piece.owner !== candidate.pieces[index]!.owner,
      )
    )
      return control;
    if (
      lock !== "sdtLocked" &&
      contentSignature(control) !== contentSignature(candidate)
    )
      return control;
  }
  return undefined;
}

/** Compare documents after masking only the contents of matching simple controls. */
export function isFormControlEdit(
  previous: EditorDocument,
  proposed: EditorDocument,
): boolean {
  if (previous.sourcePackage !== proposed.sourcePackage) return false;
  const before = collectControls(previous);
  const after = collectControls(proposed);
  const allowed = new Set<string>();
  for (const [id, control] of before) {
    const candidate = after.get(id);
    if (
      getPlainSpan(control) &&
      getPlainSpan(candidate) &&
      control.pieces[0]!.owner === candidate!.pieces[0]!.owner
    )
      allowed.add(id);
  }
  const normalize = (
    document: EditorDocument,
    controls: Map<string, Control>,
  ): string | null => {
    const spans = new Map<string, Array<{ id: string; span: ControlSpan }>>();
    for (const id of allowed) {
      const span = getPlainSpan(controls.get(id))!;
      const list = spans.get(span.paragraph.id) ?? [];
      if (
        list.some(
          (item) => item.span.start < span.end && span.start < item.span.end,
        )
      )
        return null;
      list.push({ id, span });
      spans.set(span.paragraph.id, list);
    }
    const normalizeWrappers = (
      wrappers?: EditorSdtBlockWrapper[],
    ): EditorSdtBlockWrapper[] | undefined =>
      wrappers?.map((wrapper) =>
        allowed.has(wrapper.groupId) ? withoutControlValue(wrapper) : wrapper,
      );
    const masked = traverseContentControlStories(document, {
      block: (block) => {
        if (block.type !== "paragraph") return block;
        const replacements = spans.get(block.id);
        if (!replacements) return block;
        const runs = [...block.runs];
        for (const { id, span } of replacements.sort(
          (a, b) => b.span.start - a.span.start,
        )) {
          runs.splice(span.start, span.end - span.start, {
            id: `form:${id}`,
            kind: "text",
            text: "",
            sdtWrappers: normalizeWrappers(block.runs[span.start]?.sdtWrappers),
          });
        }
        return {
          ...block,
          sdtWrappers: normalizeWrappers(block.sdtWrappers),
          runs,
        };
      },
    });
    const { sourcePackage: _source, ...rest } = masked;
    return JSON.stringify(rest);
  };
  const left = normalize(previous, before);
  return left !== null && left === normalize(proposed, after);
}

/** Reject direct core mutations that alter locked wrappers or their contents. */
export function validateContentControlLocks(
  previous: EditorState,
  proposed: EditorState,
): EditorState {
  if (previous === proposed || previous.document === proposed.document)
    return proposed;
  const before = collectControls(previous.document);
  if (
    ![...before.values()].some(
      (control) =>
        control.wrapper.sdtPr.lock && control.wrapper.sdtPr.lock !== "unlocked",
    )
  )
    return proposed;
  return lockedChange(before, collectControls(proposed.document))
    ? previous
    : proposed;
}
