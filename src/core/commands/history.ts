import { isTrackChangesEnforced } from "@/core/document/documentProtection.js";
import type {
  EditorBlockNode,
  EditorState,
  EditorTableCellNode,
  EditorTableRowNode,
  EditorParagraphNode,
  EditorTextRun,
  EditorTextStyle,
} from "@/core/model.js";
import {
  getDocumentSections,
  getParagraphLength,
  getParagraphs,
} from "@/core/model.js";
import { normalizeSelection } from "@/core/selection.js";
import { collectSectionRevisions } from "@/core/commands/cellRevisions.js";
import {
  buildParagraphFromRuns,
  sliceRuns,
} from "@/core/document/paragraphRuns.js";
import { cloneStateWithParagraphs } from "@/core/document/blockReplacement.js";
import {
  resolveAllTrackedRevisions,
  resolveTrackedRevision,
} from "@/core/document/trackedRevisions.js";
import { preserveSelectionByParagraphOffsets } from "@/core/selection/rangeEditing.js";

export function toggleRevisionMarkup(state: EditorState): EditorState {
  return {
    ...state,
    showRevisionMarkup: !(state.showRevisionMarkup ?? true),
  };
}

/**
 * Drop a run-level `w:rPrChange` marker from a text style. Accepting a
 * formatting change keeps the new formatting; rejecting it restores the
 * `previous` style. Mirrors `resolveTextStyle` in trackedRevisions.ts so the
 * selection-scoped and whole-document accept/reject paths agree.
 */
function stripRunPropertyRevision(
  style: EditorTextStyle | undefined,
): EditorTextStyle | undefined {
  if (!style) return undefined;
  const { propertyRevision: _drop, ...rest } = style;
  void _drop;
  return Object.keys(rest).length > 0 ? rest : undefined;
}

export function setReviewDisplayMode(
  state: EditorState,
  mode: EditorState["reviewDisplayMode"],
): EditorState {
  if ((state.reviewDisplayMode ?? "all") === (mode ?? "all")) return state;
  return {
    ...state,
    reviewDisplayMode: mode,
  };
}

export function toggleTrackChanges(state: EditorState): EditorState {
  if (isTrackChangesEnforced(state)) return state;
  const enabled = !state.trackChangesEnabled;
  return {
    ...state,
    trackChangesEnabled: enabled,
    document: {
      ...state.document,
      settings: { ...state.document.settings, trackRevisions: enabled },
    },
  };
}

function transformTableRevisionBlocks(
  blocks: EditorBlockNode[],
  revisionId: string,
  accept: boolean,
): EditorBlockNode[] {
  return blocks.flatMap((block): EditorBlockNode[] => {
    if (block.type === "paragraph") return [block];

    let style = block.style;
    if (style?.revision?.id === revisionId) {
      if (accept) {
        const { revision: _revision, ...current } = style;
        style = current;
      } else {
        style = { ...style.revision.previous };
      }
    }

    let gridCols = block.gridCols;
    let gridRevision = block.gridRevision;
    if (gridRevision?.id === revisionId) {
      gridCols = accept ? gridCols : [...gridRevision.previous];
      gridRevision = undefined;
    }

    const sourceRows = block.rows.map((row) => ({
      ...row,
      cells: [...row.cells],
    }));
    for (let rowIndex = 0; rowIndex < sourceRows.length; rowIndex += 1) {
      const row = sourceRows[rowIndex]!;
      for (let cellIndex = 0; cellIndex < row.cells.length; cellIndex += 1) {
        const cell = row.cells[cellIndex]!;
        const mergeState = cell.mergeRevisionState;
        if (!mergeState || mergeState.revisionId !== revisionId) continue;

        if (accept) {
          const { mergeRevisionState: _state, ...acceptedCell } = cell;
          row.cells[cellIndex] = acceptedCell;
          continue;
        }

        if (mergeState.orientation === "horizontal") {
          row.cells.splice(
            cellIndex,
            mergeState.currentCellCount,
            ...mergeState.previousCells,
          );
        } else {
          mergeState.previousCells.forEach((previousCell, offset): void => {
            const targetRow = sourceRows[rowIndex + offset];
            if (targetRow) targetRow.cells[cellIndex] = previousCell;
          });
        }
      }
    }

    const rows = sourceRows.flatMap((row): EditorTableRowNode[] => {
      if (row.style?.revision?.id === revisionId) {
        const remove =
          (accept && row.style.revision.type === "delete") ||
          (!accept && row.style.revision.type === "insert");
        if (remove) return [];
      }

      let rowStyle = row.style;
      if (rowStyle?.propertyRevision?.id === revisionId) {
        if (accept) {
          const { propertyRevision: _revision, ...current } = rowStyle;
          rowStyle = current;
        } else {
          rowStyle = {
            ...rowStyle.propertyRevision.previous,
            revision: rowStyle.revision,
          };
        }
      }
      if (rowStyle?.revision?.id === revisionId) {
        const { revision: _revision, ...current } = rowStyle;
        rowStyle = current;
      }

      const cells = row.cells.flatMap((cell): EditorTableCellNode[] => {
        if (cell.style?.revision?.id === revisionId) {
          const remove =
            (accept && cell.style.revision.type === "delete") ||
            (!accept && cell.style.revision.type === "insert");
          if (remove) return [];
        }

        let cellStyle = cell.style;
        if (cellStyle?.propertyRevision?.id === revisionId) {
          if (accept) {
            const { propertyRevision: _revision, ...current } = cellStyle;
            cellStyle = current;
          } else {
            cellStyle = {
              ...cellStyle.propertyRevision.previous,
              revision: cellStyle.revision,
            };
          }
        }

        let nextCell = {
          ...cell,
          style: cellStyle,
          blocks: transformTableRevisionBlocks(
            cell.blocks,
            revisionId,
            accept,
          ) as typeof cell.blocks,
        };
        if (
          cellStyle?.revision?.id === revisionId &&
          cell.mergeRevisionState?.revisionId !== revisionId
        ) {
          const revision = cellStyle.revision;
          const { revision: _revision, ...current } = cellStyle;
          nextCell = {
            ...nextCell,
            ...(accept || revision.type !== "merge" ? {} : revision.previous),
            style: current,
          };
        }
        return [nextCell];
      });

      return [
        {
          ...row,
          isHeader:
            rowStyle && "isHeader" in rowStyle
              ? rowStyle.isHeader
              : row.isHeader,
          style: rowStyle,
          cells,
        },
      ];
    });

    if (rows.length === 0) return [];
    return [{ ...block, style, gridCols, gridRevision, rows }];
  });
}

function transformTableRevision(
  state: EditorState,
  revisionId: string,
  accept: boolean,
): EditorState {
  const sections = getDocumentSections(state.document).map((section) => ({
    ...section,
    blocks: transformTableRevisionBlocks(section.blocks, revisionId, accept),
    header: section.header
      ? transformTableRevisionBlocks(section.header, revisionId, accept)
      : undefined,
    firstPageHeader: section.firstPageHeader
      ? transformTableRevisionBlocks(
          section.firstPageHeader,
          revisionId,
          accept,
        )
      : undefined,
    evenPageHeader: section.evenPageHeader
      ? transformTableRevisionBlocks(section.evenPageHeader, revisionId, accept)
      : undefined,
    footer: section.footer
      ? transformTableRevisionBlocks(section.footer, revisionId, accept)
      : undefined,
    firstPageFooter: section.firstPageFooter
      ? transformTableRevisionBlocks(
          section.firstPageFooter,
          revisionId,
          accept,
        )
      : undefined,
    evenPageFooter: section.evenPageFooter
      ? transformTableRevisionBlocks(section.evenPageFooter, revisionId, accept)
      : undefined,
  }));
  return { ...state, document: { ...state.document, sections } };
}

/**
 * Resolve a single section-level `w:sectPrChange` revision, mirroring
 * `applySectionPropertyRevisions` in trackedRevisions.ts so the
 * selection-scoped (Reviewing Pane) and whole-document (Accept All / Final /
 * Original) paths agree. Reject is cross-section: it restores the previous
 * section properties *and* the following section's breakType. Without this,
 * per-row Accept/Reject in the pane silently no-ops for section revisions even
 * though `collectAllRevisionIds` counts them.
 */
function transformSectionRevision(
  state: EditorState,
  revisionId: string,
  accept: boolean,
): EditorState {
  const sections = getDocumentSections(state.document);
  const index = sections.findIndex(
    (section) => section.propertyRevision?.id === revisionId,
  );
  if (index === -1) return state;
  const section = sections[index]!;
  const revision = section.propertyRevision!;
  const next = [...sections];
  if (accept) {
    next[index] = { ...section, propertyRevision: undefined };
  } else {
    const previous = structuredClone(revision.previous);
    next[index] = {
      ...section,
      breakType: previous.breakType,
      pageSettings: previous.pageSettings,
      pageBorder: previous.pageBorder,
      pageNumbering: previous.pageNumbering,
      verticalAlignment: previous.verticalAlignment,
      textDirection: previous.textDirection,
      bidi: previous.bidi,
      propertyRevision: undefined,
    };
  }
  return { ...state, document: { ...state.document, sections: next } };
}

function resolveParagraphMarkRevision(
  state: EditorState,
  revisionId: string,
  accept: boolean,
): EditorState {
  const result = resolveTrackedRevision(
    state.document,
    revisionId,
    accept ? "accept" : "reject",
  );
  if (!result.changed) return state;
  const nextState: EditorState = { ...state, document: result.document };
  const paragraphs = getParagraphs(nextState);
  if (paragraphs.length === 0) return nextState;
  return {
    ...nextState,
    selection: preserveSelectionByParagraphOffsets(
      paragraphs,
      normalizeSelection(state),
    ),
  };
}

export function acceptRevision(
  state: EditorState,
  revisionId: string,
): EditorState {
  const paragraphs = getParagraphs(state);
  const nextParagraphs = paragraphs.map((paragraph): EditorParagraphNode => {
    const nextRuns = paragraph.runs
      .filter(
        (run): boolean =>
          !(run.revision?.id === revisionId && run.revision.type === "delete"),
      )
      .map((run): EditorTextRun => {
        if (run.revision?.id === revisionId && run.revision.type === "insert") {
          const nextRun = { ...run };
          delete nextRun.revision;
          return nextRun;
        }
        if (run.styles?.propertyRevision?.id === revisionId) {
          return { ...run, styles: stripRunPropertyRevision(run.styles) };
        }
        return run;
      });

    if (
      nextRuns.length === paragraph.runs.length &&
      nextRuns.every((run, i): boolean => run === paragraph.runs[i])
    ) {
      return paragraph;
    }

    return buildParagraphFromRuns(paragraph, nextRuns);
  });

  const textState = cloneStateWithParagraphs(
    state,
    nextParagraphs,
    preserveSelectionByParagraphOffsets(
      nextParagraphs,
      normalizeSelection(state),
    ),
  );
  return resolveParagraphMarkRevision(
    transformSectionRevision(
      transformTableRevision(textState, revisionId, true),
      revisionId,
      true,
    ),
    revisionId,
    true,
  );
}

export function rejectRevision(
  state: EditorState,
  revisionId: string,
): EditorState {
  const paragraphs = getParagraphs(state);
  const nextParagraphs = paragraphs.map((paragraph): EditorParagraphNode => {
    const nextRuns = paragraph.runs
      .filter(
        (run): boolean =>
          !(run.revision?.id === revisionId && run.revision.type === "insert"),
      )
      .map((run): EditorTextRun => {
        if (run.revision?.id === revisionId && run.revision.type === "delete") {
          const nextRun = { ...run };
          delete nextRun.revision;
          return nextRun;
        }
        const property = run.styles?.propertyRevision;
        if (property?.id === revisionId) {
          return {
            ...run,
            styles: stripRunPropertyRevision(property.previous),
          };
        }
        return run;
      });

    if (
      nextRuns.length === paragraph.runs.length &&
      nextRuns.every((run, i): boolean => run === paragraph.runs[i])
    ) {
      return paragraph;
    }

    return buildParagraphFromRuns(paragraph, nextRuns);
  });

  const textState = cloneStateWithParagraphs(
    state,
    nextParagraphs,
    preserveSelectionByParagraphOffsets(
      nextParagraphs,
      normalizeSelection(state),
    ),
  );
  return resolveParagraphMarkRevision(
    transformSectionRevision(
      transformTableRevision(textState, revisionId, false),
      revisionId,
      false,
    ),
    revisionId,
    false,
  );
}

function blockContainsSelectedParagraph(
  block: EditorBlockNode,
  selectedParagraphIds: ReadonlySet<string>,
): boolean {
  if (block.type === "paragraph") {
    return selectedParagraphIds.has(block.id);
  }
  return block.rows.some((row): boolean =>
    row.cells.some((cell): boolean =>
      cell.blocks.some((child): boolean =>
        blockContainsSelectedParagraph(child, selectedParagraphIds),
      ),
    ),
  );
}

function collectTableRevisionIds(
  blocks: EditorBlockNode[],
  selectedParagraphIds: Set<string>,
  revisionIds: Set<string>,
): void {
  for (const block of blocks) {
    if (block.type === "paragraph") continue;
    const tableSelected = blockContainsSelectedParagraph(
      block,
      selectedParagraphIds,
    );
    if (tableSelected) {
      if (block.style?.revision) revisionIds.add(block.style.revision.id);
      if (block.gridRevision) revisionIds.add(block.gridRevision.id);
    }
    for (const row of block.rows) {
      const selectedCells = row.cells.filter((cell): boolean =>
        cell.blocks.some((child): boolean =>
          blockContainsSelectedParagraph(child, selectedParagraphIds),
        ),
      );
      if (selectedCells.length > 0) {
        if (row.style?.revision) revisionIds.add(row.style.revision.id);
        if (row.style?.propertyRevision) {
          revisionIds.add(row.style.propertyRevision.id);
        }
      }
      for (const cell of selectedCells) {
        if (cell.style?.revision) revisionIds.add(cell.style.revision.id);
        if (cell.style?.propertyRevision) {
          revisionIds.add(cell.style.propertyRevision.id);
        }
        collectTableRevisionIds(cell.blocks, selectedParagraphIds, revisionIds);
      }
    }
  }
}

export function collectSelectedRevisionIds(state: EditorState): Set<string> {
  const normalized = normalizeSelection(state);
  const paragraphs = getParagraphs(state);
  const revisionIds = new Set<string>();

  for (let i = normalized.startIndex; i <= normalized.endIndex; i += 1) {
    const paragraph = paragraphs[i];
    const startOffset =
      i === normalized.startIndex ? normalized.startParagraphOffset : 0;
    const endOffset =
      i === normalized.endIndex
        ? normalized.endParagraphOffset
        : getParagraphLength(paragraph);
    const runs = sliceRuns(paragraph, startOffset, endOffset);
    for (const run of runs) {
      if (run.revision?.id) {
        revisionIds.add(run.revision.id);
      }
      if (run.styles?.propertyRevision?.id) {
        revisionIds.add(run.styles.propertyRevision.id);
      }
    }
    if (paragraph.mark?.revision?.id) {
      revisionIds.add(paragraph.mark.revision.id);
    }
    if (paragraph.mark?.style?.propertyRevision?.id) {
      revisionIds.add(paragraph.mark.style.propertyRevision.id);
    }
  }

  const selectedParagraphIds = new Set(
    paragraphs
      .slice(normalized.startIndex, normalized.endIndex + 1)
      .map((paragraph): string => paragraph.id),
  );
  for (const section of getDocumentSections(state.document)) {
    for (const blocks of [
      section.blocks,
      section.header,
      section.firstPageHeader,
      section.evenPageHeader,
      section.footer,
      section.firstPageFooter,
      section.evenPageFooter,
    ]) {
      if (blocks) {
        collectTableRevisionIds(blocks, selectedParagraphIds, revisionIds);
      }
    }
  }

  // A section-level `w:sectPrChange` is selected when the selection touches
  // any of that section's body paragraphs. Without this, the pane's per-row
  // Accept/Reject would never offer the id to `acceptRevisionsInSelection`.
  for (const revision of collectSectionRevisions(state)) {
    if (revision.paragraphIds.some((id) => selectedParagraphIds.has(id))) {
      revisionIds.add(revision.id);
    }
  }

  return revisionIds;
}

/** Only count revision kinds that Accept/Reject currently handle in the selection. */
export function hasRevisionsInSelection(state: EditorState): boolean {
  return collectSelectedRevisionIds(state).size > 0;
}

export function acceptRevisionsInSelection(state: EditorState): EditorState {
  let nextState = state;
  for (const revisionId of collectSelectedRevisionIds(state)) {
    nextState = acceptRevision(nextState, revisionId);
  }
  return nextState;
}

export function rejectRevisionsInSelection(state: EditorState): EditorState {
  let nextState = state;
  for (const revisionId of collectSelectedRevisionIds(state)) {
    nextState = rejectRevision(nextState, revisionId);
  }
  return nextState;
}

/**
 * Collect every tracked-revision id in the whole document: across all sections,
 * header/footer stories, table/row/cell property revisions, section property
 * revisions, and footnote/endnote stories. Unlike the selection-scoped variant
 * there is no active zone: Accept All / Reject All operate on the full model.
 */
export function collectAllRevisionIds(state: EditorState): Set<string> {
  const revisionIds = new Set<string>();

  const collectRuns = (runs: EditorTextRun[]): void => {
    for (const run of runs) {
      if (run.revision?.id) revisionIds.add(run.revision.id);
      if (run.revisionRangeMarker?.id)
        revisionIds.add(run.revisionRangeMarker.id);
      if (run.styles?.propertyRevision?.id)
        revisionIds.add(run.styles.propertyRevision.id);
    }
  };

  const collectBlocks = (blocks: EditorBlockNode[] | undefined): void => {
    if (!blocks) return;
    for (const block of blocks) {
      if (block.type === "paragraph") {
        collectRuns(block.runs);
        if (block.mark?.revision?.id) {
          revisionIds.add(block.mark.revision.id);
        }
        if (block.mark?.style?.propertyRevision?.id) {
          revisionIds.add(block.mark.style.propertyRevision.id);
        }
        continue;
      }
      if (block.style?.revision) revisionIds.add(block.style.revision.id);
      if (block.gridRevision) revisionIds.add(block.gridRevision.id);
      for (const row of block.rows) {
        if (row.style?.revision) revisionIds.add(row.style.revision.id);
        if (row.style?.propertyRevision) {
          revisionIds.add(row.style.propertyRevision.id);
        }
        for (const cell of row.cells) {
          if (cell.style?.revision) revisionIds.add(cell.style.revision.id);
          if (cell.style?.propertyRevision) {
            revisionIds.add(cell.style.propertyRevision.id);
          }
          if (cell.mergeRevisionState?.revisionId) {
            revisionIds.add(cell.mergeRevisionState.revisionId);
          }
          collectBlocks(cell.blocks);
        }
      }
    }
  };

  for (const section of getDocumentSections(state.document)) {
    if (section.propertyRevision) revisionIds.add(section.propertyRevision.id);
    collectBlocks(section.blocks);
    collectBlocks(section.header);
    collectBlocks(section.firstPageHeader);
    collectBlocks(section.evenPageHeader);
    collectBlocks(section.footer);
    collectBlocks(section.firstPageFooter);
    collectBlocks(section.evenPageFooter);
  }

  const footnotes = state.document.footnotes?.items ?? {};
  for (const footnote of Object.values(footnotes)) {
    collectBlocks(footnote.blocks);
  }
  const endnotes = state.document.endnotes?.items ?? {};
  for (const endnote of Object.values(endnotes)) {
    collectBlocks(endnote.blocks);
  }

  return revisionIds;
}

/** Whether the whole document contains any resolvable tracked revision. */
export function hasRevisionsInDocument(state: EditorState): boolean {
  return collectAllRevisionIds(state).size > 0;
}

function resolveAllInDocument(
  state: EditorState,
  action: "accept" | "reject",
): EditorState {
  if (!hasRevisionsInDocument(state)) {
    return state;
  }
  const result = resolveAllTrackedRevisions(state.document, action);
  if (!result.changed) {
    return state;
  }

  // Paragraph ids survive the whole-document resolve (cloneSection/cloneBlock
  // preserve them), so remap the selection by paragraph offsets onto the
  // resolved paragraphs. If the caret's paragraph was structurally removed,
  // paragraphOffsetToPosition clamps to the resolved paragraph stream.
  const paragraphs = getParagraphs({
    ...state,
    document: result.document,
  });
  const selection = preserveSelectionByParagraphOffsets(
    paragraphs,
    normalizeSelection(state),
  );
  return {
    ...state,
    document: result.document,
    selection,
  };
}

/** Accept every tracked revision in the whole document. */
export function acceptAllRevisions(state: EditorState): EditorState {
  return resolveAllInDocument(state, "accept");
}

/** Reject every tracked revision in the whole document. */
export function rejectAllRevisions(state: EditorState): EditorState {
  return resolveAllInDocument(state, "reject");
}
