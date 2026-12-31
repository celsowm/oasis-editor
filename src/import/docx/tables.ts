import JSZip from "jszip";
import { type Element as XmlElement, XMLSerializer } from "@xmldom/xmldom";
import type {
  EditorBlockNode,
  EditorNamedStyle,
  EditorParagraphNode,
  EditorParagraphStyle,
  EditorTableCellNode,
  EditorTableNode,
} from "@/core/model.js";
import {
  createEditorParagraphFromRuns,
  createEditorTable,
  createEditorTableCell,
  createEditorTableRow,
} from "@/core/editorState.js";
import { setEditorTableOoxmlSource } from "@/ooxml/word/sourceFragments.js";
import {
  WORD_NS,
  getChildrenByTagNameNS,
  getFirstChildByTagNameNS,
  getAttributeValue,
  collectExtAttributes,
} from "./xmlHelpers.js";
import { twipsToPoints } from "./units.js";
import { type AssetRegistry } from "./assetRegistry.js";
import { type DocxImportTheme } from "./theme.js";
import { type NumberingMaps } from "./numbering.js";
import type { ParseNestedBlocks } from "./runs/types.js";
import {
  parseAutospacingFlags,
  type ParagraphAutospacingFlags,
} from "./paragraphStyle.js";
import { parseTableLook } from "./tableConditionalFormatting.js";
import { collectSdtWrappedWordChildren } from "./structuralContentControls.js";
import {
  parseTableStyle,
  parseTablePropertyExceptionRevision,
  parseTableRowStyle,
  getTableCellColSpan,
  getTableCellHMerge,
  getTableCellVMerge,
  parseTableCellStyle,
  isTableHeaderRow,
  parseTableConditionalFlags,
} from "./tableProperties.js";

function collapseCellAutospacing(
  paragraphs: EditorParagraphNode[],
  flags: ParagraphAutospacingFlags[],
): void {
  const styleOf = (paragraph: EditorParagraphNode): EditorParagraphStyle =>
    (paragraph.style ??= {});

  const lastIndex = paragraphs.length - 1;
  for (let index = 0; index < paragraphs.length; index += 1) {
    const flag = flags[index];
    if (!flag) continue;
    const style = styleOf(paragraphs[index]!);
    if (flag.before) style.beforeAutospacing = true;
    if (flag.after) style.afterAutospacing = true;
    if (index === 0 && flag.before) {
      style.spacingBefore = 0;
      style.beforeAutospacing = false;
    }
    if (index === lastIndex && flag.after) {
      style.spacingAfter = 0;
      style.afterAutospacing = false;
    }
  }

  for (let index = 0; index < lastIndex; index += 1) {
    if (!flags[index]?.after || !flags[index + 1]?.before) continue;
    const previous = styleOf(paragraphs[index]!);
    const next = styleOf(paragraphs[index + 1]!);
    if ((previous.spacingAfter ?? 0) >= (next.spacingBefore ?? 0)) {
      next.spacingBefore = 0;
      next.beforeAutospacing = false;
    } else {
      previous.spacingAfter = 0;
      previous.afterAutospacing = false;
    }
  }
}

function applyCellParagraphAutospacing(
  cellNode: XmlElement,
  blocks: EditorBlockNode[],
): void {
  if (
    !blocks.every(
      (block): block is EditorParagraphNode => block.type === "paragraph",
    )
  ) {
    return;
  }
  const paragraphNodes = getChildrenByTagNameNS(cellNode, WORD_NS, "p");
  if (paragraphNodes.length !== blocks.length) {
    return;
  }
  collapseCellAutospacing(
    blocks,
    paragraphNodes.map((paragraphNode): ParagraphAutospacingFlags =>
      parseAutospacingFlags(
        getFirstChildByTagNameNS(paragraphNode, WORD_NS, "pPr"),
      ),
    ),
  );
}

function captureTrackedCellMergeState(cell: EditorTableCellNode): void {
  const revision = cell.style?.revision;
  const previousVMerge =
    revision?.type === "merge" ? revision.previous?.vMerge : undefined;
  if (!revision || revision.type !== "merge" || !previousVMerge) return;

  const previousStyle = cell.style
    ? { ...cell.style, revision: undefined }
    : undefined;
  const previousCell: EditorTableCellNode = {
    ...cell,
    blocks: previousVMerge === "continue" ? [] : cell.blocks,
    vMerge: previousVMerge,
    rowSpan: undefined,
    style: previousStyle,
    mergeRevisionState: undefined,
  };
  cell.mergeRevisionState = {
    revisionId: revision.id,
    orientation: "vertical",
    currentCellCount: 1,
    previousCells: [previousCell],
  };
}

export async function parseTableNode(
  tableNode: XmlElement,
  numberingMaps: NumberingMaps,
  zip: JSZip,
  relsMap: Map<string, string>,
  assets: AssetRegistry,
  theme: DocxImportTheme,
  parseNestedBlocks: ParseNestedBlocks,
  _styles?: Record<string, EditorNamedStyle>,
): Promise<EditorTableNode> {
  const gridCols: number[] = [];
  const tblGrid = getFirstChildByTagNameNS(tableNode, WORD_NS, "tblGrid");
  if (tblGrid) {
    for (const gridCol of getChildrenByTagNameNS(tblGrid, WORD_NS, "gridCol")) {
      const w = getAttributeValue(gridCol, "w");
      const pt = twipsToPoints(w);
      if (pt !== undefined) {
        gridCols.push(pt);
      }
    }
  }
  const tblGridChangeXml = getFirstChildByTagNameNS(
    tblGrid,
    WORD_NS,
    "tblGridChange",
  );

  const tblPr = getFirstChildByTagNameNS(tableNode, WORD_NS, "tblPr");
  const tableStyleId = getAttributeValue(
    getFirstChildByTagNameNS(tblPr, WORD_NS, "tblStyle"),
    "val",
  );

  const directTableStyle = parseTableStyle(tblPr, tableStyleId ?? undefined);
  const look = parseTableLook(tblPr);

  const rowEntries = collectSdtWrappedWordChildren(tableNode, "tr");

  const rows = [];
  for (let rowIndex = 0; rowIndex < rowEntries.length; rowIndex += 1) {
    const rowEntry = rowEntries[rowIndex]!;
    const rowNode = rowEntry.element;
    const rowProperties = getFirstChildByTagNameNS(rowNode, WORD_NS, "trPr");
    const rowConditionalStyle = parseTableConditionalFlags(rowProperties);

    const cellEntries = collectSdtWrappedWordChildren(rowNode, "tc");
    const cells = [];
    for (let colIndex = 0; colIndex < cellEntries.length; colIndex += 1) {
      const cellEntry = cellEntries[colIndex]!;
      const cellNode = cellEntry.element;
      const cellProperties = getFirstChildByTagNameNS(
        cellNode,
        WORD_NS,
        "tcPr",
      );
      const blocks = await parseNestedBlocks(cellNode);
      applyCellParagraphAutospacing(cellNode, blocks);

      const colSpan = getTableCellColSpan(cellProperties);
      const hMerge = getTableCellHMerge(cellProperties);
      if (hMerge === "continue" && cells.length > 0) {
        const anchor = cells[cells.length - 1]!;
        anchor.colSpan = (anchor.colSpan ?? 1) + colSpan;
        continue;
      }
      const vMerge = getTableCellVMerge(cellProperties);
      const cellStyle = parseTableCellStyle(
        cellProperties,
        undefined,
        theme.colors,
      );

      const cell = createEditorTableCell(
        blocks.length > 0
          ? blocks
          : [createEditorParagraphFromRuns([{ text: "" }])],
        colSpan,
        vMerge === "restart"
          ? { rowSpan: 1, vMerge }
          : vMerge
            ? { vMerge }
            : undefined,
      );

      if (cellStyle) cell.style = cellStyle;
      cell.conditionalStyle = parseTableConditionalFlags(cellProperties);
      if (cellEntry.sdtWrappers?.length) {
        cell.sdtWrappers = [...cellEntry.sdtWrappers];
      }
      const cellExtAttrs = collectExtAttributes(cellNode);
      if (cellExtAttrs) cell.extAttributes = cellExtAttrs;
      captureTrackedCellMergeState(cell);
      if (vMerge === "continue") {
        cell.blocks = [];
      }
      cells.push(cell);
    }
    const row = createEditorTableRow(
      cells,
      isTableHeaderRow(rowNode) ? { isHeader: true } : undefined,
    );
    const rowStyle = parseTableRowStyle(rowProperties);
    if (rowStyle) {
      row.style = rowStyle;
    }
    row.conditionalStyle = rowConditionalStyle;
    if (rowEntry.sdtWrappers?.length) {
      row.sdtWrappers = [...rowEntry.sdtWrappers];
    }
    const rowExtAttrs = collectExtAttributes(rowNode);
    if (rowExtAttrs) row.extAttributes = rowExtAttrs;
    const tblPrEx = getFirstChildByTagNameNS(rowNode, WORD_NS, "tblPrEx");
    if (tblPrEx) {
      const exceptions = parseTableStyle(tblPrEx);
      if (exceptions) {
        row.propertyExceptions = exceptions;
      }
      const changeEl = getFirstChildByTagNameNS(
        tblPrEx,
        WORD_NS,
        "tblPrExChange",
      );
      if (changeEl) {
        const revision = parseTablePropertyExceptionRevision(changeEl);
        if (revision) {
          row.propertyExceptionsRevision = revision;
        }
        row.tblPrExChangeXml = new XMLSerializer().serializeToString(changeEl);
      }
    }
    rows.push(row);
  }

  for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
    const row = rows[rowIndex]!;
    for (let cellIndex = 0; cellIndex < row.cells.length; cellIndex += 1) {
      const cell = row.cells[cellIndex];
      if (cell.vMerge !== "restart") {
        continue;
      }

      let span = 1;
      for (
        let nextRowIndex = rowIndex + 1;
        nextRowIndex < rows.length;
        nextRowIndex += 1
      ) {
        const nextCell = rows[nextRowIndex]!.cells[cellIndex];
        if (!nextCell || nextCell.vMerge !== "continue") {
          break;
        }
        span += 1;
      }
      if (span > 1) {
        cell.rowSpan = span;
      }
    }
  }

  const table = createEditorTable(
    rows,
    gridCols.length > 0 ? gridCols : undefined,
  );
  if (directTableStyle) {
    table.style = directTableStyle;
  }
  if (table.style) {
    table.style.tblLook = look;
  } else if (tableStyleId) {
    table.style = { tblLook: look };
  }
  if (tblGridChangeXml) {
    const previousGrid = getFirstChildByTagNameNS(
      tblGridChangeXml,
      WORD_NS,
      "tblGrid",
    );
    const previous = previousGrid
      ? getChildrenByTagNameNS(previousGrid, WORD_NS, "gridCol")
          .map((gridCol): number | undefined =>
            twipsToPoints(getAttributeValue(gridCol, "w")),
          )
          .filter((width): width is number => width !== undefined)
      : [];
    const rawDate = getAttributeValue(tblGridChangeXml, "date");
    const parsedDate = rawDate ? Date.parse(rawDate) : Number.NaN;
    table.gridRevision = {
      id: getAttributeValue(tblGridChangeXml, "id") ?? "revision:grid",
      author: getAttributeValue(tblGridChangeXml, "author") ?? "Unknown",
      date: Number.isFinite(parsedDate) ? parsedDate : 0,
      type: "grid",
      previous,
    };
  }
  setEditorTableOoxmlSource(
    table,
    new XMLSerializer().serializeToString(tableNode),
  );
  return table;
}
