import { createEditorNodeId } from "@/core/editorState.js";
import type {
  EditorBlockNode,
  EditorSdtBlockWrapper,
  EditorState,
  EditorTableNode,
  EditorTableRowNode,
} from "@/core/model.js";
import {
  applyContentControlTransaction,
  applyRepeatingRowTransaction,
} from "./contentControlTransactions.js";
import { traverseContentControlStories } from "./contentControlTraversal.js";
import { mutateCustomXmlSequence } from "@/ooxml/word/customXmlBinding.js";

export type RepeatingRowOperation =
  "insertAfter" | "remove" | "moveUp" | "moveDown";

/** Mutate a one-row-per-item repeating section without changing existing identities. */
export function mutateRepeatingSectionRow(
  state: EditorState,
  sectionId: string,
  itemId: string,
  operation: RepeatingRowOperation,
): EditorState {
  if (state.trackChangesEnabled) return state;
  let table: EditorTableNode | undefined;
  let duplicate = false;
  traverseContentControlStories(state.document, {
    block: (block) => {
      if (
        block.type === "table" &&
        block.rows.some((row) =>
          row.sdtWrappers?.some((wrapper) => wrapper.groupId === sectionId),
        )
      ) {
        if (table) duplicate = true;
        table = block;
      }
      return block;
    },
  });
  if (!table || duplicate) return state;
  const sourceTable: EditorTableNode = table;
  const rows = sourceTable.rows;
  const index = rows.findIndex((row) =>
    row.sdtWrappers?.some(
      (wrapper) =>
        wrapper.groupId === itemId &&
        wrapper.sdtPr.subtype?.kind === "repeatingSectionItem",
    ),
  );
  if (index < 0) return state;
  const section = rows[index]!.sdtWrappers?.find(
    (wrapper) =>
      wrapper.groupId === sectionId &&
      wrapper.sdtPr.subtype?.kind === "repeatingSection",
  );
  if (
    !section ||
    (section.sdtPr.repeatingSectionProperties?.doNotAllowInsertDeleteSection &&
      (operation === "insertAfter" || operation === "remove")) ||
    (section.sdtPr.lock && section.sdtPr.lock !== "unlocked")
  )
    return state;
  const members = rows
    .map((row, rowIndex) => ({ row, rowIndex }))
    .filter(({ row }) =>
      row.sdtWrappers?.some((wrapper) => wrapper.groupId === sectionId),
    );
  if (
    !members.length ||
    members.some(
      ({ row, rowIndex }, memberIndex) =>
        rowIndex !== members[0]!.rowIndex + memberIndex ||
        row.sdtWrappers?.filter(
          (wrapper) => wrapper.sdtPr.subtype?.kind === "repeatingSectionItem",
        ).length !== 1,
    )
  )
    return state;
  const itemIds = members.map(
    ({ row }) =>
      row.sdtWrappers!.find(
        (wrapper) => wrapper.sdtPr.subtype?.kind === "repeatingSectionItem",
      )!.groupId,
  );
  if (new Set(itemIds).size !== itemIds.length) return state;
  const binding = section.sdtPr.dataBinding;
  const nestedBindings = new Set<string>();
  const bindingOwners = new Map<string, number>();
  const wrappersInRow = (row: EditorTableRowNode): EditorSdtBlockWrapper[] => [
    ...(row.sdtWrappers ?? []),
    ...row.cells.flatMap((cell) => [
      ...(cell.sdtWrappers ?? []),
      ...cell.blocks.flatMap((block) => [
        ...(block.sdtWrappers ?? []),
        ...(block.type === "paragraph"
          ? block.runs.flatMap((run) => run.sdtWrappers ?? [])
          : []),
      ]),
    ]),
  ];
  for (const [memberIndex, { row }] of members.entries()) {
    for (const wrapper of wrappersInRow(row)) {
      const child = wrapper.sdtPr.dataBinding;
      if (!child || wrapper.groupId === sectionId) continue;
      if (
        !binding?.xpath ||
        !binding.storeItemID ||
        !child.xpath ||
        child.storeItemID?.replace(/[{}]/g, "").toLowerCase() !==
          binding.storeItemID.replace(/[{}]/g, "").toLowerCase() ||
        (child.prefixMappings ?? "") !== (binding.prefixMappings ?? "")
      )
        return state;
      const prefix = `${binding.xpath}[${memberIndex + 1}]`;
      if (!child.xpath.startsWith(`${prefix}/`)) return state;
      const owner = bindingOwners.get(wrapper.groupId);
      if (owner !== undefined && owner !== memberIndex) return state;
      bindingOwners.set(wrapper.groupId, memberIndex);
      nestedBindings.add(wrapper.groupId);
    }
  }
  const wrappersSafe = (wrappers?: EditorSdtBlockWrapper[]): boolean =>
    (wrappers ?? []).every(
      (wrapper) =>
        (!wrapper.sdtPr.dataBinding ||
          wrapper.groupId === sectionId ||
          nestedBindings.has(wrapper.groupId)) &&
        !wrapper.sdtPr.unknownXml &&
        !wrapper.sdtEndPrXml &&
        (!wrapper.sdtPr.lock || wrapper.sdtPr.lock === "unlocked"),
    );
  if (section.sdtPr.dataBinding) {
    let otherBinding = false;
    const inspect = (wrappers?: EditorSdtBlockWrapper[]): void => {
      if (
        wrappers?.some(
          (wrapper) =>
            wrapper.groupId !== sectionId &&
            !nestedBindings.has(wrapper.groupId) &&
            wrapper.sdtPr.dataBinding,
        )
      )
        otherBinding = true;
    };
    traverseContentControlStories(state.document, {
      block: (block) => {
        inspect(block.sdtWrappers);
        if (block.type === "paragraph")
          block.runs.forEach((run) => inspect(run.sdtWrappers));
        return block;
      },
      row: (row) => inspect(row.sdtWrappers),
      cell: (cell) => inspect(cell.sdtWrappers),
    });
    if (otherBinding) return state;
  }
  const blocksSafe = (blocks: EditorBlockNode[]): boolean =>
    blocks.every(
      (block) =>
        block.type === "paragraph" &&
        wrappersSafe(block.sdtWrappers) &&
        block.runs.every(
          (run) =>
            run.kind === "text" &&
            !run.revision &&
            !run.revisionRangeMarker &&
            wrappersSafe(run.sdtWrappers),
        ),
    );
  const rowSafe = (row: EditorTableRowNode): boolean =>
    wrappersSafe(row.sdtWrappers) &&
    !row.style?.revision &&
    !row.extAttributes &&
    row.cells.every(
      (cell) =>
        !cell.vMerge &&
        !cell.rowSpan &&
        !cell.extAttributes &&
        wrappersSafe(cell.sdtWrappers) &&
        blocksSafe(cell.blocks),
    );
  if (members.some(({ row }) => !rowSafe(row))) return state;
  const nextRows = [...rows];
  const originalIndex = new Map(
    members.map(({ row }, memberIndex) => [row.id, memberIndex + 1]),
  );
  if (operation === "insertAfter") {
    const remapped = new Map<string, string>();
    const cloneWrappers = (
      wrappers?: EditorSdtBlockWrapper[],
    ): EditorSdtBlockWrapper[] | undefined =>
      wrappers?.map((wrapper) => {
        if (wrapper.groupId === sectionId) return wrapper;
        let groupId = remapped.get(wrapper.groupId);
        if (!groupId) {
          groupId = createEditorNodeId("sdt");
          remapped.set(wrapper.groupId, groupId);
        }
        const { id: _id, ...sdtPr } = wrapper.sdtPr;
        return { ...wrapper, groupId, sdtPr };
      });
    const row = rows[index]!;
    const clone: EditorTableRowNode = {
      ...row,
      id: createEditorNodeId("table-row"),
      sdtWrappers: cloneWrappers(row.sdtWrappers),
      cells: row.cells.map((cell) => ({
        ...cell,
        id: createEditorNodeId("table-cell"),
        sdtWrappers: cloneWrappers(cell.sdtWrappers),
        blocks: cell.blocks.map((block) => {
          if (block.type !== "paragraph") return block;
          return {
            ...block,
            id: createEditorNodeId("paragraph"),
            sdtWrappers: cloneWrappers(block.sdtWrappers),
            runs: block.runs.map((run) => ({
              ...run,
              id: createEditorNodeId("run"),
              sdtWrappers: cloneWrappers(run.sdtWrappers),
            })),
          };
        }),
      })),
    };
    originalIndex.set(clone.id, index - members[0]!.rowIndex + 1);
    nextRows.splice(index + 1, 0, clone);
  } else if (operation === "remove") {
    if (
      members.length < 2 ||
      state.document.bookmarks ||
      state.document.comments
    )
      return state;
    const removed = rows[index]!;
    const paragraphIds = new Set(
      removed.cells.flatMap((cell) => cell.blocks.map((block) => block.id)),
    );
    if (
      paragraphIds.has(state.selection.anchor.paragraphId) ||
      paragraphIds.has(state.selection.focus.paragraphId)
    )
      return state;
    nextRows.splice(index, 1);
  } else {
    const neighbor = index + (operation === "moveUp" ? -1 : 1);
    if (!members.some(({ rowIndex }) => rowIndex === neighbor)) return state;
    [nextRows[index], nextRows[neighbor]] = [
      nextRows[neighbor]!,
      nextRows[index]!,
    ];
  }
  const sourcePackage = section.sdtPr.dataBinding
    ? mutateCustomXmlSequence(
        state.document.sourcePackage,
        section.sdtPr.dataBinding,
        members.length,
        index - members[0]!.rowIndex,
        operation,
      )
    : state.document.sourcePackage;
  if (section.sdtPr.dataBinding && !sourcePackage) return state;
  if (binding?.xpath && nestedBindings.size) {
    const base = binding.xpath;
    const rewrite = (
      wrappers: EditorSdtBlockWrapper[] | undefined,
      oldIndex: number,
      newIndex: number,
    ): EditorSdtBlockWrapper[] | undefined =>
      wrappers?.map((wrapper) => {
        const child = wrapper.sdtPr.dataBinding;
        if (!child || wrapper.groupId === sectionId) return wrapper;
        const oldPrefix = `${base}[${oldIndex}]`;
        return {
          ...wrapper,
          sdtPr: {
            ...wrapper.sdtPr,
            dataBinding: {
              ...child,
              xpath: `${base}[${newIndex}]${child.xpath!.slice(oldPrefix.length)}`,
            },
          },
        };
      });
    for (
      let rowIndex = members[0]!.rowIndex;
      rowIndex <
      members[0]!.rowIndex +
        members.length +
        (operation === "insertAfter" ? 1 : operation === "remove" ? -1 : 0);
      rowIndex += 1
    ) {
      const row = nextRows[rowIndex]!;
      const oldIndex = originalIndex.get(row.id)!;
      const newIndex = rowIndex - members[0]!.rowIndex + 1;
      nextRows[rowIndex] = {
        ...row,
        sdtWrappers: rewrite(row.sdtWrappers, oldIndex, newIndex),
        cells: row.cells.map((cell) => ({
          ...cell,
          sdtWrappers: rewrite(cell.sdtWrappers, oldIndex, newIndex),
          blocks: cell.blocks.map((block) =>
            block.type !== "paragraph"
              ? block
              : {
                  ...block,
                  sdtWrappers: rewrite(block.sdtWrappers, oldIndex, newIndex),
                  runs: block.runs.map((run) => ({
                    ...run,
                    sdtWrappers: rewrite(run.sdtWrappers, oldIndex, newIndex),
                  })),
                },
          ),
        })),
      };
    }
  }
  const document = traverseContentControlStories(state.document, {
    block: (block) =>
      block === sourceTable ? { ...sourceTable, rows: nextRows } : block,
  });
  const proposed = {
    ...state,
    document: { ...document, sourcePackage: sourcePackage ?? undefined },
  };
  if (operation === "remove" && nestedBindings.size) {
    const removedBindings = new Set(
      wrappersInRow(rows[index]!)
        .filter((wrapper) => nestedBindings.has(wrapper.groupId))
        .map((wrapper) => wrapper.groupId),
    );
    return applyRepeatingRowTransaction(state, proposed, removedBindings);
  }
  return applyContentControlTransaction(state, proposed, () => {});
}
