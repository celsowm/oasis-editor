import type { EditorDocxDiagnostic } from "@/core/model/types/docxSourcePackage.js";
import type {
  EditorDocument,
  EditorSdtBlockWrapper,
  EditorState,
  ContentControlBindingConflictPolicy,
} from "@/core/model.js";
import {
  countCustomXmlSequence,
  resolveCustomXmlBinding,
  writeCustomXmlBinding,
} from "@/ooxml/word/customXmlBinding.js";
import { traverseContentControlStories } from "./contentControlTraversal.js";
import { isDocumentReadOnly } from "./documentProtection.js";
import { guardPermissionRangeEdit } from "./permissionRangeGuard.js";
import {
  contentControlStoredValue,
  contentControlValueFromStore,
} from "./contentControlValues.js";

import {
  collectControls,
  getPlainSpan,
  spanValue,
  type Control,
  type ControlSpan,
} from "./contentControlIndex.js";
import { getDocumentParagraphs } from "@/core/model.js";
import { stylesEqual } from "@/core/textStyle/textStyleMutations.js";
import {
  createEditorRunSemanticSignature,
  getEditorRunOoxmlSource,
} from "@/ooxml/word/sourceFragments.js";
import {
  isFormControlEdit,
  lockedChange,
  validateContentControlLocks,
} from "./contentControlProtection.js";
import {
  applyBindingEdits,
  type BindingEdit,
} from "./contentControlBindingEdits.js";

export { validateContentControlLocks };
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
  const styledRuby = new Map(
    getDocumentParagraphs(previous.document).flatMap((paragraph) =>
      paragraph.runs.flatMap((run) =>
        run.kind === "ruby" && run.ruby.baseRuns
          ? [[run.id, run] as const]
          : [],
      ),
    ),
  );
  // Run IDs can change during formatting. Match the unchanged base within the
  // same paragraph as a fallback, keeping all candidates: two guides can have
  // identical bases but different outer formatting.
  const styledRubyBases = new Map<
    string,
    Array<typeof styledRuby extends Map<string, infer R> ? R : never>
  >();
  for (const paragraph of getDocumentParagraphs(previous.document)) {
    for (const run of paragraph.runs) {
      if (run.kind !== "ruby" || !run.ruby.baseRuns) continue;
      const key = JSON.stringify([paragraph.id, run.text, run.ruby.baseRuns]);
      const candidates = styledRubyBases.get(key) ?? [];
      candidates.push(run);
      styledRubyBases.set(key, candidates);
    }
  }
  for (const paragraph of getDocumentParagraphs(proposed.document)) {
    for (const run of paragraph.runs) {
      const prior = styledRuby.get(run.id);
      const candidates =
        run.kind === "ruby" && run.ruby.baseRuns
          ? styledRubyBases.get(
              JSON.stringify([paragraph.id, run.text, run.ruby.baseRuns]),
            )
          : undefined;
      if (
        run.kind === "ruby" &&
        (prior
          ? !stylesEqual(prior.styles, run.styles)
          : !!candidates?.length &&
            !candidates.some((candidate) =>
              stylesEqual(candidate.styles, run.styles),
            ))
      )
        return previous;
      if (run.kind !== "ruby" || !run.ruby.restricted) continue;
      const source = getEditorRunOoxmlSource(run);
      if (
        !source ||
        source.semanticSignature !== createEditorRunSemanticSignature(run)
      )
        return previous;
    }
  }
  const locked = validateContentControlLocks(previous, proposed);
  if (locked === previous) return locked;
  const guarded = guardPermissionRangeEdit(previous, locked);
  if (guarded !== locked) return guarded;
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

function removeTemporaryWrappers(
  document: EditorDocument,
  ids: ReadonlySet<string>,
  paragraphId?: string,
): EditorDocument {
  const remove = (
    wrappers?: EditorSdtBlockWrapper[],
  ): EditorSdtBlockWrapper[] | undefined => {
    if (!wrappers?.some((wrapper) => ids.has(wrapper.groupId))) return wrappers;
    const remaining = wrappers.filter((wrapper) => !ids.has(wrapper.groupId));
    return remaining.length ? remaining : undefined;
  };
  return traverseContentControlStories(document, {
    block: (block) => {
      if (
        block.type !== "paragraph" ||
        (paragraphId !== undefined && block.id !== paragraphId)
      )
        return block;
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
  const document = removeTemporaryWrappers(
    updated.document,
    new Set([groupId]),
    span.paragraph.id,
  );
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

interface BindingPeer {
  span: ControlSpan;
  value: string | null;
  control: Control;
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
    previous.document.id === proposed.document.id &&
    previous.document !== proposed.document
  ) {
    const protection = previous.document.settings?.documentProtection;
    const protectedAgainstEdit =
      isDocumentReadOnly(previous) ||
      (protection?.enforcement === true && protection.edit === "comments");
    if (
      protectedAgainstEdit &&
      (previous.document.permissionRanges?.order.length
        ? guardPermissionRangeEdit(previous, proposed) !== proposed
        : isDocumentReadOnly(previous))
    ) {
      report({
        level: "warning",
        code: "document-protected",
        message: "The document is protected against editing.",
      });
      return previous;
    }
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
    const document = removeTemporaryWrappers(result.document, ids);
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
