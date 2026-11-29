import type { EditorDocxDiagnostic } from "@/core/model/types/docxSourcePackage.js";
import type {
  EditorDocument,
  EditorBlockNode,
  EditorParagraphNode,
  EditorPosition,
  EditorSdtBlockWrapper,
  EditorSdtPr,
  EditorState,
  EditorTextRun,
  ContentControlBindingConflictPolicy,
} from "@/core/model.js";
import {
  paragraphOffsetToPosition,
  positionToParagraphOffset,
} from "@/core/model.js";
import {
  countCustomXmlSequence,
  resolveCustomXmlBinding,
  writeCustomXmlBinding,
} from "@/ooxml/word/customXmlBinding.js";
import { transformBookmarksAcrossParagraphEdit } from "./bookmarkAnchors.js";
import { transformCommentsAcrossParagraphEdit } from "./commentAnchors.js";
import { traverseContentControlStories } from "./contentControlTraversal.js";
import { isDocumentReadOnly } from "./documentProtection.js";
import {
  contentControlStoredValue,
  contentControlValueFromStore,
} from "./contentControlValues.js";

type Content = { id?: string };
interface ControlSpan {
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
interface Control {
  wrapper: EditorSdtBlockWrapper;
  pieces: ControlPiece[];
}

/**
 * OX-012 binding-conflict resolution policy.
 *
 * `fail-closed` is the default: divergent edits reject the whole transaction,
 * so no alias is silently overwritten. `document-order` is an explicit,
 * deterministic opt-in: the first edited value in document order becomes the
 * single authoritative value and is validated for every peer before it is
 * written. Values originating only in the custom-XML store are never chosen
 * over an explicit edit. Both modes must pass the same per-peer value
 * validation below.
 */
export function resolveBindingConflict(
  editedValues: readonly string[],
  policy: ContentControlBindingConflictPolicy | undefined,
): string | undefined {
  if (editedValues.length === 0) return undefined;
  if (policy === "document-order") return editedValues[0];
  return new Set(editedValues).size === 1 ? editedValues[0] : undefined;
}

const controlCache = new WeakMap<EditorDocument, Map<string, Control>>();

function collectControls(document: EditorDocument): Map<string, Control> {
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

function getPlainSpan(control: Control | undefined): ControlSpan | undefined {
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

function spanValue(span: ControlSpan): string {
  return span.paragraph.runs
    .slice(span.start, span.end)
    .map((run) => run.text)
    .join("");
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

function lockedChange(
  previous: Map<string, Control>,
  next: Map<string, Control>,
): Control | undefined {
  for (const [id, control] of previous) {
    const lock = control.wrapper.sdtPr.lock;
    if (!lock || lock === "unlocked") continue;
    const candidate = next.get(id);
    const wrapperSignature = (wrapper: EditorSdtBlockWrapper): string => {
      if (lock !== "sdtLocked") return JSON.stringify(wrapper);
      const { showingPlcHdr: _showing, subtype, ...properties } = wrapper.sdtPr;
      const normalized =
        subtype?.kind === "checkbox"
          ? { ...subtype, checked: undefined }
          : subtype?.kind === "date"
            ? { ...subtype, fullDate: undefined }
            : subtype?.kind === "comboBox" || subtype?.kind === "dropDownList"
              ? { ...subtype, lastSelectedValue: undefined }
              : subtype;
      return JSON.stringify({
        ...wrapper,
        sdtPr: { ...properties, subtype: normalized },
      });
    };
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
function isFormControlEdit(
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
      wrappers?.map((wrapper) => {
        if (!allowed.has(wrapper.groupId)) return wrapper;
        const {
          showingPlcHdr: _showing,
          subtype,
          ...properties
        } = wrapper.sdtPr;
        const normalized =
          subtype?.kind === "checkbox"
            ? { ...subtype, checked: undefined }
            : subtype?.kind === "date"
              ? { ...subtype, fullDate: undefined }
              : subtype?.kind === "comboBox" || subtype?.kind === "dropDownList"
                ? { ...subtype, lastSelectedValue: undefined }
                : subtype;
        return { ...wrapper, sdtPr: { ...properties, subtype: normalized } };
      });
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

const contentControlProjections = new WeakSet<EditorDocument>();
/** Mark a temporary table-edit projection; its enclosing document commits the transaction. */
export function markContentControlProjection(document: EditorDocument): void {
  contentControlProjections.add(document);
}

/** Synchronize direct edits when the full source package is available. */
export function applyCoreContentControlEdit(
  previous: EditorState,
  proposed: EditorState,
): EditorState {
  const locked = validateContentControlLocks(previous, proposed);
  if (locked === previous) return locked;
  if (contentControlProjections.has(previous.document)) return locked;
  if (!previous.document.sourcePackage) {
    if (
      [...collectControls(previous.document).values()].some(
        (control) =>
          control.wrapper.sdtPr.temporary &&
          control.wrapper.sdtPr.subtype?.kind === "text",
      )
    )
      return applyContentControlTransaction(previous, locked, () => {});
    return previous.document.settings?.documentProtection?.enforcement &&
      previous.document.settings.documentProtection.edit === "forms"
      ? isFormControlEdit(previous.document, locked.document)
        ? locked
        : previous
      : locked;
  }
  const before = collectControls(previous.document);
  for (const [id, control] of collectControls(locked.document)) {
    const span = getPlainSpan(control);
    const prior = getPlainSpan(before.get(id));
    if (
      span &&
      prior &&
      spanValue(span) !== spanValue(prior) &&
      control.wrapper.sdtPr.dataBinding &&
      !resolveCustomXmlBinding(
        locked.document.sourcePackage,
        control.wrapper.sdtPr.dataBinding,
      )
    )
      return locked;
  }
  return applyContentControlTransaction(previous, locked, () => {});
}

/** Set the semantic value of a checkbox or list control as one validated edit. */
export function setContentControlValue(
  state: EditorState,
  groupId: string,
  value: string,
  report: (diagnostic: EditorDocxDiagnostic) => void = () => {},
): EditorState {
  const control = collectControls(state.document).get(groupId);
  const span = getPlainSpan(control);
  const kind = control?.wrapper.sdtPr.subtype?.kind;
  if (
    !control ||
    !span ||
    !["checkbox", "comboBox", "dropDownList", "date"].includes(kind ?? "")
  )
    return state;
  const projection = contentControlValueFromStore(control.wrapper.sdtPr, value);
  if (!projection) {
    report(
      controlDiagnostic(
        "sdt-value-invalid",
        control,
        "the value is invalid for this control.",
      ),
    );
    return state;
  }
  if (
    spanValue(span) === projection.display &&
    JSON.stringify(control.wrapper.sdtPr) ===
      JSON.stringify(projection.properties)
  )
    return state;
  const proposed = applyBindingEdits(state, [
    {
      control,
      span,
      value: projection.display,
      properties: projection.properties,
    },
  ]);
  const updated = applyContentControlTransaction(state, proposed, report);
  if (updated === state || !control.wrapper.sdtPr.temporary) return updated;
  const removeWrapper = (
    wrappers: EditorSdtBlockWrapper[] | undefined,
  ): EditorSdtBlockWrapper[] | undefined => {
    if (!wrappers?.some((wrapper) => wrapper.groupId === groupId))
      return wrappers;
    const remaining = wrappers.filter((wrapper) => wrapper.groupId !== groupId);
    return remaining.length ? remaining : undefined;
  };
  const document = traverseContentControlStories(updated.document, {
    block: (block) => {
      if (block.type !== "paragraph" || block.id !== span.paragraph.id)
        return block;
      return {
        ...block,
        sdtWrappers: removeWrapper(block.sdtWrappers),
        runs: block.runs.map((run) => ({
          ...run,
          sdtWrappers: removeWrapper(run.sdtWrappers),
        })),
      };
    },
  });
  const locked = lockedChange(
    collectControls(state.document),
    collectControls(document),
  );
  if (locked) {
    report(
      controlDiagnostic(
        "sdt-locked",
        locked,
        "the edit would remove a locked wrapper.",
      ),
    );
    return state;
  }
  const result = { ...updated, document };
  validatedContentControlTransactions.set(result, state);
  return result;
}

function controlDiagnostic(
  code: string,
  control: Control,
  reason: string,
): EditorDocxDiagnostic {
  const label =
    control.wrapper.sdtPr.alias ??
    control.wrapper.sdtPr.tag ??
    control.wrapper.sdtPr.id ??
    control.wrapper.groupId;
  return {
    level: "warning",
    code,
    message: `Content control ${label}: ${reason}`,
  };
}

export function inspectContentControlBindings(
  document: EditorDocument,
): EditorDocxDiagnostic[] {
  const diagnostics: EditorDocxDiagnostic[] = [];
  for (const control of collectControls(document).values()) {
    const binding = control.wrapper.sdtPr.dataBinding;
    const resolved =
      control.wrapper.sdtPr.subtype?.kind === "repeatingSection"
        ? countCustomXmlSequence(document.sourcePackage, binding) !== null
        : !!resolveCustomXmlBinding(document.sourcePackage, binding);
    if (binding && !resolved) {
      diagnostics.push(
        controlDiagnostic(
          "sdt-binding-unresolved",
          control,
          "the package XML target is missing, malformed, or outside the supported XPath subset.",
        ),
      );
    }
  }
  return diagnostics;
}

interface BindingEdit {
  span: ControlSpan;
  value: string;
  control: Control;
  properties?: EditorSdtPr;
}

interface BindingPeer {
  span: ControlSpan;
  value: string | null;
  control: Control;
}

function applyBindingEdits(
  state: EditorState,
  edits: BindingEdit[],
): EditorState {
  const byParagraph = new Map<string, BindingEdit[]>();
  for (const edit of edits) {
    const list = byParagraph.get(edit.span.paragraph.id);
    if (list) list.push(edit);
    else byParagraph.set(edit.span.paragraph.id, [edit]);
  }
  let { bookmarks, comments } = state.document;
  let { anchor, focus } = state.selection;
  const document = traverseContentControlStories(state.document, {
    block: (block) => {
      if (block.type !== "paragraph") return block;
      const replacements = byParagraph.get(block.id);
      if (!replacements) return block;
      let paragraph = block;
      for (const { span, value, control, properties } of replacements.sort(
        (a, b) => b.span.start - a.span.start,
      )) {
        const old = paragraph;
        const start = old.runs
          .slice(0, span.start)
          .reduce((sum, run) => sum + run.text.length, 0);
        const length = old.runs
          .slice(span.start, span.end)
          .reduce((sum, run) => sum + run.text.length, 0);
        const original = old.runs.slice(span.start, span.end);
        let offset = 0;
        const replaceWrappers = (
          wrappers: EditorSdtBlockWrapper[] | undefined,
        ): EditorSdtBlockWrapper[] | undefined =>
          properties && wrappers
            ? wrappers.map((wrapper) =>
                wrapper.groupId === control.wrapper.groupId
                  ? { ...wrapper, sdtPr: properties }
                  : wrapper,
              )
            : wrappers;
        const replacement = original.map((run, index): EditorTextRun => {
          const text = value.slice(
            offset,
            index === original.length - 1
              ? undefined
              : offset + run.text.length,
          );
          offset += text.length;
          return run.text === text && !properties
            ? run
            : { ...run, text, sdtWrappers: replaceWrappers(run.sdtWrappers) };
        });
        const runs = [
          ...old.runs.slice(0, span.start),
          ...replacement,
          ...old.runs.slice(span.end),
        ];
        paragraph = {
          ...old,
          runs,
          sdtWrappers: replaceWrappers(old.sdtWrappers),
        };
        const remap = (position: EditorPosition): EditorPosition => {
          if (position.paragraphId !== old.id) return position;
          const offset = positionToParagraphOffset(old, position);
          const nextOffset =
            offset <= start
              ? offset
              : offset >= start + length
                ? offset + value.length - length
                : start + Math.min(offset - start, value.length);
          return paragraphOffsetToPosition(paragraph, nextOffset);
        };
        anchor = remap(anchor);
        focus = remap(focus);
        if (bookmarks)
          bookmarks = transformBookmarksAcrossParagraphEdit(
            bookmarks,
            [old],
            [paragraph],
          );
        if (comments)
          comments = transformCommentsAcrossParagraphEdit(
            comments,
            [old],
            [paragraph],
          );
      }
      return paragraph;
    },
  });
  return {
    ...state,
    document: { ...document, bookmarks, comments },
    selection: { ...state.selection, anchor, focus },
  };
}

/** Refresh supported controls from package data when a document is opened. */
export function refreshContentControlsFromStore(
  state: EditorState,
  report: (diagnostic: EditorDocxDiagnostic) => void,
): EditorState {
  const controls = collectControls(state.document);
  const groups = new Map<
    string,
    { edits: BindingEdit[]; unsupported: boolean; control: Control }
  >();
  for (const control of controls.values()) {
    const binding = control.wrapper.sdtPr.dataBinding;
    if (!binding) continue;
    const target = resolveCustomXmlBinding(
      state.document.sourcePackage,
      binding,
    );
    if (!target) continue;
    const group = groups.get(target.targetKey) ?? {
      edits: [],
      unsupported: false,
      control,
    };
    const span = getPlainSpan(control);
    const projection = contentControlValueFromStore(
      control.wrapper.sdtPr,
      target.value,
    );
    if (!span || !projection) group.unsupported = true;
    else if (
      spanValue(span) !== projection.display ||
      JSON.stringify(control.wrapper.sdtPr) !==
        JSON.stringify(projection.properties)
    ) {
      group.edits.push({
        control,
        span,
        value: projection.display,
        properties: projection.properties,
      });
    }
    groups.set(target.targetKey, group);
  }
  let next = state;
  for (const group of groups.values()) {
    if (!group.edits.length) continue;
    if (
      group.unsupported ||
      group.edits.some((a, index) =>
        group.edits.some(
          (b, other) =>
            index !== other &&
            a.span.paragraph === b.span.paragraph &&
            a.span.start < b.span.end &&
            b.span.start < a.span.end,
        ),
      )
    ) {
      report(
        controlDiagnostic(
          "sdt-binding-refresh-unsupported",
          group.control,
          "the bound controls cannot be refreshed safely.",
        ),
      );
      continue;
    }
    const refreshed = applyBindingEdits(next, group.edits);
    const locked = lockedChange(controls, collectControls(refreshed.document));
    if (locked) {
      report(
        controlDiagnostic(
          "sdt-locked",
          locked,
          "the bound value could not refresh locked content.",
        ),
      );
      continue;
    }
    next = refreshed;
  }
  return next;
}

const validatedContentControlTransactions = new WeakMap<
  EditorState,
  EditorState
>();

/** Admit a validated legacy field command into the protected-form transaction path. */
export function applyLegacyFormFieldTransaction(
  previous: EditorState,
  proposed: EditorState,
): EditorState {
  if (isDocumentReadOnly(previous)) return previous;
  const safe = validateContentControlLocks(previous, proposed);
  if (safe === previous) return previous;
  const protection = previous.document.settings?.documentProtection;
  if (protection?.enforcement && protection.edit === "forms") {
    validatedContentControlTransactions.set(safe, previous);
    return safe;
  }
  return applyContentControlTransaction(previous, safe, () => {});
}

/** Validate a repeating-row removal and remember it for the outer history transaction. */
export function applyRepeatingRowTransaction(
  previous: EditorState,
  proposed: EditorState,
  removedBindings: ReadonlySet<string>,
): EditorState {
  const result = validateContentControlTransaction(
    previous,
    proposed,
    () => {},
    removedBindings,
  );
  if (result !== previous)
    validatedContentControlTransactions.set(result, previous);
  return result;
}

/** Validate a proposed editor mutation before it enters history. All peers and
 * the copy-on-write package part land in the same editor state. */
export function applyContentControlTransaction(
  previous: EditorState,
  proposed: EditorState,
  report: (diagnostic: EditorDocxDiagnostic) => void,
): EditorState {
  if (validatedContentControlTransactions.get(proposed) === previous)
    return proposed;
  const result = validateContentControlTransaction(
    previous,
    proposed,
    report,
    new Set(),
  );
  if (
    result !== previous &&
    previous.document.settings?.documentProtection?.enforcement &&
    previous.document.settings.documentProtection.edit === "forms"
  )
    validatedContentControlTransactions.set(result, previous);
  return result;
}

function validateContentControlTransaction(
  previous: EditorState,
  proposed: EditorState,
  report: (diagnostic: EditorDocxDiagnostic) => void,
  removedBindings: ReadonlySet<string>,
): EditorState {
  if (
    isDocumentReadOnly(previous) &&
    previous.document.id === proposed.document.id &&
    previous.document !== proposed.document
  ) {
    report({
      level: "warning",
      code: "document-protected",
      message: "The document is protected against editing.",
    });
    return previous;
  }
  if (
    previous.document.settings?.documentProtection?.enforcement &&
    previous.document.settings.documentProtection.edit === "forms" &&
    previous.document.id === proposed.document.id &&
    previous.document !== proposed.document &&
    !isFormControlEdit(previous.document, proposed.document)
  ) {
    report({
      level: "warning",
      code: "document-protected",
      message:
        "Only content-control values may be edited in this protected form.",
    });
    return previous;
  }
  if (
    previous.document.sections === proposed.document.sections &&
    previous.document.footnotes === proposed.document.footnotes &&
    previous.document.endnotes === proposed.document.endnotes &&
    previous.document.sourcePackage === proposed.document.sourcePackage
  )
    return proposed;
  const before = collectControls(previous.document);
  if (!before.size) return proposed;
  const after = collectControls(proposed.document);
  const reject = (
    code: string,
    control: Control,
    reason: string,
  ): EditorState => {
    report(controlDiagnostic(code, control, reason));
    return previous;
  };
  const locked = lockedChange(before, after);
  if (locked)
    return reject(
      "sdt-locked",
      locked,
      "the edit would change locked content or remove a locked wrapper.",
    );

  for (const [id, control] of before) {
    if (
      control.wrapper.sdtPr.dataBinding &&
      getPlainSpan(control) &&
      !removedBindings.has(id) &&
      !after.get(id)?.wrapper.sdtPr.dataBinding
    ) {
      return reject(
        "sdt-binding-boundary",
        control,
        "the edit would remove a bound plain-text control.",
      );
    }
  }
  const source = proposed.document.sourcePackage;
  const sourceChanged = source !== previous.document.sourcePackage;
  const semanticValue = (
    control: Control | undefined,
    span: ControlSpan | undefined,
  ): string | null =>
    control && span && !control.wrapper.sdtPr.showingPlcHdr
      ? contentControlStoredValue(control.wrapper.sdtPr, spanValue(span))
      : null;
  const changedValue = (id: string, span: ControlSpan | undefined): boolean => {
    const oldControl = before.get(id);
    const old = getPlainSpan(oldControl);
    const current = after.get(id);
    return (
      !!old &&
      (!span ||
        spanValue(old) !== spanValue(span) ||
        semanticValue(oldControl, old) !== semanticValue(current, span))
    );
  };
  const temporaryControls = [...after].filter(
    ([id, control]) =>
      control.wrapper.sdtPr.temporary &&
      control.wrapper.sdtPr.subtype?.kind === "text" &&
      changedValue(id, getPlainSpan(control)),
  );
  const finish = (result: EditorState): EditorState => {
    if (!temporaryControls.length) return result;
    if (
      temporaryControls.some(
        ([, control]) =>
          !control.pieces[0]!.owner.startsWith("paragraph:") &&
          !control.pieces[0]!.owner.startsWith("inline:"),
      )
    )
      return reject(
        "sdt-temporary-unsupported",
        temporaryControls[0]![1],
        "this temporary control cannot be removed safely.",
      );
    const ids = new Set(temporaryControls.map(([id]) => id));
    const remove = (
      wrappers?: EditorSdtBlockWrapper[],
    ): EditorSdtBlockWrapper[] | undefined => {
      if (!wrappers?.some((wrapper) => ids.has(wrapper.groupId)))
        return wrappers;
      const rest = wrappers.filter((wrapper) => !ids.has(wrapper.groupId));
      return rest.length ? rest : undefined;
    };
    const document = traverseContentControlStories(result.document, {
      block: (block) => {
        if (block.type !== "paragraph") return block;
        const wrappers = remove(block.sdtWrappers);
        const runs = block.runs.map((run) => {
          const next = remove(run.sdtWrappers);
          return next === run.sdtWrappers ? run : { ...run, sdtWrappers: next };
        });
        return wrappers === block.sdtWrappers &&
          runs.every((run, index) => run === block.runs[index])
          ? block
          : { ...block, sdtWrappers: wrappers, runs };
      },
    });
    const blocked = lockedChange(before, collectControls(document));
    if (blocked)
      return reject(
        "sdt-locked",
        blocked,
        "the edit would remove a locked wrapper.",
      );
    const complete = { ...result, document };
    validatedContentControlTransactions.set(complete, previous);
    return complete;
  };
  if (
    !sourceChanged &&
    !Array.from(after).some(
      ([id, control]) =>
        control.wrapper.sdtPr.dataBinding &&
        changedValue(id, getPlainSpan(control)),
    )
  )
    return finish(proposed);
  const groups = new Map<
    string,
    {
      peers: BindingPeer[];
      values: Set<string>;
      editedValues: string[];
      part: string;
    }
  >();
  const unsupported = new Set<string>();
  for (const [id, control] of after) {
    const binding = control.wrapper.sdtPr.dataBinding;
    if (!binding) continue;
    const span = getPlainSpan(control);
    const edited = changedValue(id, span);
    const target = resolveCustomXmlBinding(source, binding);
    const oldTarget = sourceChanged
      ? resolveCustomXmlBinding(previous.document.sourcePackage, binding)
      : undefined;
    const storedValue = semanticValue(control, span);
    const placeholder = control.wrapper.sdtPr.showingPlcHdr === true;
    if (
      !span ||
      !target ||
      (storedValue === null && (!placeholder || edited))
    ) {
      if (target) unsupported.add(target.targetKey);
      if (edited || (oldTarget && !target)) {
        return reject(
          "sdt-binding-unresolved",
          control,
          "the edit would change a binding that cannot be synchronized safely.",
        );
      }
      continue;
    }
    const value = storedValue;
    const group = groups.get(target.targetKey) ?? {
      peers: [],
      values: new Set<string>(),
      editedValues: [],
      part: target.itemPartPath,
    };
    group.peers.push({ control, value, span });
    if (edited && value !== null) {
      group.values.add(value);
      group.editedValues.push(value);
    }
    if (oldTarget && oldTarget.value !== target.value)
      group.values.add(target.value);
    groups.set(target.targetKey, group);
  }

  const edits: BindingEdit[] = [];
  const allPeers = Array.from(groups.values()).flatMap(({ peers }) => peers);
  let nextSource = source;
  const conflictPolicy =
    previous.document.settings?.contentControlBindingPolicy ?? "fail-closed";
  for (const [key, { peers, values, editedValues, part }] of groups) {
    if (!values.size) continue;
    const first = peers[0]!;
    if (unsupported.has(key)) {
      return reject(
        "sdt-binding-conflict",
        first.control,
        "the XML target has an unsupported peer control.",
      );
    }
    const value =
      values.size > 1
        ? resolveBindingConflict(editedValues, conflictPolicy)
        : values.values().next().value;
    if (value === undefined) {
      return reject(
        "sdt-binding-conflict",
        first.control,
        "the XML target has divergent edits; enable document-order resolution to adopt the first edited value.",
      );
    }
    if (
      /[\r\t]/.test(value) ||
      (value.includes("\n") &&
        peers.some(
          (peer) =>
            peer.control.wrapper.sdtPr.subtype?.kind !== "text" ||
            !peer.control.wrapper.sdtPr.subtype.multiline,
        ))
    )
      return reject(
        "sdt-binding-value",
        first.control,
        "the value is incompatible with a bound control.",
      );
    if (!source || !nextSource) return previous;
    if (nextSource === source)
      nextSource = { ...source, parts: { ...source.parts } };
    if (nextSource.parts[part] === source.parts[part])
      nextSource.parts[part] = { ...source.parts[part]! };
    if (
      !writeCustomXmlBinding(
        nextSource,
        first.control.wrapper.sdtPr.dataBinding,
        value,
      )
    ) {
      return reject(
        "sdt-binding-unresolved",
        first.control,
        "the package XML target could not be updated.",
      );
    }
    for (const peer of peers) {
      if (peer.value === value) continue;
      const projection = contentControlValueFromStore(
        peer.control.wrapper.sdtPr,
        value,
      );
      if (!projection)
        return reject(
          "sdt-binding-value",
          peer.control,
          "the value is invalid for a bound control.",
        );
      if (
        allPeers.some(
          (other) =>
            other !== peer &&
            other.span.paragraph === peer.span.paragraph &&
            other.span.start < peer.span.end &&
            peer.span.start < other.span.end,
        )
      ) {
        return reject(
          "sdt-binding-conflict",
          peer.control,
          "overlapping bound controls cannot be refreshed independently.",
        );
      }
      edits.push({
        ...peer,
        value: projection.display,
        properties: projection.properties,
      });
    }
  }
  if (nextSource === source && !edits.length) return finish(proposed);
  const updated = edits.length ? applyBindingEdits(proposed, edits) : proposed;
  const lockedPeer =
    edits.length && lockedChange(before, collectControls(updated.document));
  if (lockedPeer)
    return reject(
      "sdt-locked",
      lockedPeer,
      "refresh would change locked content.",
    );
  return finish({
    ...updated,
    document: { ...updated.document, sourcePackage: nextSource },
  });
}
