import type {
  EditorNamedStyle,
  EditorParagraphStyle,
  EditorTableCellStyle,
  EditorTableConditionalFlags,
  EditorTableConditionalFormat,
  EditorTableStyle,
  EditorTextStyle,
} from "./model/types/styles.js";
import type {
  EditorTableNode,
  EditorTableRowStyle,
} from "./model/types/nodes.js";
import {
  resolveDefaultParagraphStyleId,
  resolveNamedParagraphStyle,
} from "./model/styleResolution.js";

export interface ResolvedTableCellFormatting {
  tableStyle: EditorTableStyle;
  rowStyle: EditorTableRowStyle;
  cellStyle: EditorTableCellStyle;
  paragraphStyle?: EditorParagraphStyle;
  textStyle?: EditorTextStyle;
  conditionalKeys: string[];
}

// A layout pass visits every cell, often more than once. Reuse the inherited
// cascade while the immutable style catalog and table properties are shared.
type TableCascade = ReturnType<typeof resolveNamedTableStyle>;
const tableCascades = new WeakMap<
  Record<string, EditorNamedStyle>,
  WeakMap<EditorTableStyle, TableCascade>
>();
const defaultTableStyle: EditorTableStyle = {};

function resolveTableCascade(
  table: EditorTableNode,
  styles?: Record<string, EditorNamedStyle>,
): TableCascade {
  const local = table.style ?? defaultTableStyle;
  let cache = styles && tableCascades.get(styles);
  const cached = cache?.get(local);
  if (cached) return cached;
  const named = resolveNamedTableStyle(local.styleId, styles);
  const cascade = {
    ...named,
    tableStyle: mergeTableStyles(named.tableStyle, local),
  };
  if (styles) {
    if (!cache) {
      cache = new WeakMap();
      tableCascades.set(styles, cache);
    }
    cache.set(local, cascade);
  }
  return cascade;
}

export function resolveEffectiveTableStyle(
  table: EditorTableNode,
  styles?: Record<string, EditorNamedStyle>,
): EditorTableStyle {
  const named = resolveNamedTableStyle(table.style?.styleId, styles);
  return mergeTableStyles(named.tableStyle, table.style);
}

export function resolveTableParagraphInheritance(
  tableStyle: EditorParagraphStyle | undefined,
  paragraphStyleId: string | undefined,
  styles: Record<string, EditorNamedStyle> | undefined,
): EditorParagraphStyle | undefined {
  if (!tableStyle) return undefined;
  const effectiveStyleId =
    paragraphStyleId ?? resolveDefaultParagraphStyleId(styles);
  const named = resolveNamedParagraphStyle(effectiveStyleId, styles);
  // docDefaults are merged into Normal on import, but table styles outrank them.
  const defaults = new Set<keyof EditorParagraphStyle>();
  const seen = new Set<string>();
  let styleId = effectiveStyleId;
  while (styleId && !seen.has(styleId)) {
    seen.add(styleId);
    const style = styles?.[styleId];
    if (!style) break;
    for (const key of style.docDefaultParagraphKeys ?? []) {
      if (!defaults.has(key)) delete named[key];
    }
    for (const key of Object.keys(style.paragraphStyle ?? {})) {
      defaults.add(key as keyof EditorParagraphStyle);
    }
    styleId = style.basedOn;
  }
  const inherited: EditorParagraphStyle = {};
  for (const [key, value] of Object.entries(tableStyle)) {
    if (!(key in named)) {
      (inherited as Record<string, unknown>)[key] = value;
    }
  }
  return Object.keys(inherited).length > 0 ? inherited : undefined;
}

function mergeTableStyles(
  base: EditorTableStyle | undefined,
  next: EditorTableStyle | undefined,
): EditorTableStyle {
  const conditionalFormats: Record<string, EditorTableConditionalFormat> = {
    ...(base?.conditionalFormats ?? {}),
  };
  for (const [key, incoming] of Object.entries(
    next?.conditionalFormats ?? {},
  )) {
    const previous = conditionalFormats[key];
    conditionalFormats[key] = {
      ...(previous ?? {}),
      ...incoming,
      textStyle: { ...previous?.textStyle, ...incoming.textStyle },
      paragraphStyle: {
        ...previous?.paragraphStyle,
        ...incoming.paragraphStyle,
      },
      rowStyle: { ...previous?.rowStyle, ...incoming.rowStyle },
      cellStyle: { ...previous?.cellStyle, ...incoming.cellStyle },
      borders: { ...previous?.borders, ...incoming.borders },
      tableStyle: mergeTableStyles(previous?.tableStyle, incoming.tableStyle),
    };
  }
  return {
    ...(base ?? {}),
    ...(next ?? {}),
    defaultCellMargins: {
      ...(base?.defaultCellMargins ?? {}),
      ...(next?.defaultCellMargins ?? {}),
    },
    borders: { ...(base?.borders ?? {}), ...(next?.borders ?? {}) },
    ...(Object.keys(conditionalFormats).length > 0
      ? { conditionalFormats }
      : {}),
  };
}

export function resolveNamedTableStyle(
  styleId: string | undefined,
  styles: Record<string, EditorNamedStyle> | undefined,
  seen = new Set<string>(),
): {
  tableStyle: EditorTableStyle;
  paragraphStyle?: EditorParagraphStyle;
  textStyle?: EditorTextStyle;
} {
  if (!styles) return { tableStyle: {} };
  const effectiveId =
    styleId ??
    Object.values(styles).find(
      (style): boolean | undefined => style.type === "table" && style.isDefault,
    )?.id;
  if (!effectiveId || seen.has(effectiveId)) return { tableStyle: {} };
  const named = styles[effectiveId];
  if (!named || named.type !== "table") return { tableStyle: {} };
  seen.add(effectiveId);
  const parent = resolveNamedTableStyle(named.basedOn, styles, seen);
  return {
    tableStyle: mergeTableStyles(parent.tableStyle, named.tableStyle),
    paragraphStyle: {
      ...(parent.paragraphStyle ?? {}),
      ...(named.paragraphStyle ?? {}),
    },
    textStyle: {
      ...(parent.textStyle ?? {}),
      ...(named.textStyle ?? {}),
    },
  };
}

function conditionalKeys(options: {
  rowIndex: number;
  columnIndex: number;
  rowCount: number;
  columnCount: number;
  tableStyle: EditorTableStyle;
  rowFlags?: EditorTableConditionalFlags;
  cellFlags?: EditorTableConditionalFlags;
}): string[] {
  const { rowIndex, columnIndex, rowCount, columnCount, tableStyle } = options;
  const look = tableStyle.tblLook ?? {
    firstRow: true,
    lastRow: false,
    firstCol: true,
    lastCol: false,
    noHBand: false,
    noVBand: false,
  };
  const firstRow = look.firstRow && rowIndex === 0;
  const lastRow = look.lastRow && rowIndex === rowCount - 1 && rowIndex !== 0;
  const firstCol = look.firstCol && columnIndex === 0;
  const lastCol =
    look.lastCol && columnIndex === columnCount - 1 && columnIndex !== 0;
  const keys = ["wholeTable"];
  if (!look.noHBand && !firstRow && !lastRow) {
    const body = rowIndex - (look.firstRow ? 1 : 0);
    keys.push(
      Math.floor(body / Math.max(1, tableStyle.rowBandSize ?? 1)) % 2 === 0
        ? "band1Horz"
        : "band2Horz",
    );
  }
  if (!look.noVBand && !firstCol && !lastCol) {
    const body = columnIndex - (look.firstCol ? 1 : 0);
    keys.push(
      Math.floor(body / Math.max(1, tableStyle.colBandSize ?? 1)) % 2 === 0
        ? "band1Vert"
        : "band2Vert",
    );
  }
  if (lastCol) keys.push("lastCol");
  if (firstCol) keys.push("firstCol");
  if (lastRow) keys.push("lastRow");
  if (firstRow) keys.push("firstRow");
  if (firstRow && firstCol) keys.push("nwCell");
  if (firstRow && lastCol) keys.push("neCell");
  if (lastRow && firstCol) keys.push("swCell");
  if (lastRow && lastCol) keys.push("seCell");
  for (const flags of [options.rowFlags, options.cellFlags]) {
    for (const [key, enabled] of Object.entries(flags ?? {})) {
      if (enabled && !keys.includes(key)) keys.push(key);
      if (enabled === false) {
        const index = keys.indexOf(key);
        if (index >= 0) keys.splice(index, 1);
      }
    }
  }
  return keys;
}

function mergeConditionals(
  keys: string[],
  formats: Record<string, EditorTableConditionalFormat> | undefined,
): EditorTableConditionalFormat {
  const merged: EditorTableConditionalFormat = {};
  for (const key of keys) {
    const next = formats?.[key];
    if (!next) continue;
    if (next.shading) merged.shading = next.shading;
    if (next.textStyle)
      merged.textStyle = { ...merged.textStyle, ...next.textStyle };
    if (next.paragraphStyle)
      merged.paragraphStyle = {
        ...merged.paragraphStyle,
        ...next.paragraphStyle,
      };
    if (next.rowStyle)
      merged.rowStyle = { ...merged.rowStyle, ...next.rowStyle };
    if (next.cellStyle)
      merged.cellStyle = { ...merged.cellStyle, ...next.cellStyle };
    if (next.borders) merged.borders = { ...merged.borders, ...next.borders };
    if (next.tableStyle)
      merged.tableStyle = mergeTableStyles(merged.tableStyle, next.tableStyle);
  }
  return merged;
}

export function resolveEffectiveTableCellFormatting(options: {
  table: EditorTableNode;
  rowIndex: number;
  cellIndex: number;
  visualColumnIndex: number;
  columnCount: number;
  styles?: Record<string, EditorNamedStyle>;
}): ResolvedTableCellFormatting {
  const { table, rowIndex, cellIndex, visualColumnIndex, columnCount, styles } =
    options;
  const named = resolveTableCascade(table, styles);
  const row = table.rows[rowIndex];
  const sourceRow = table.segmentRows?.sourceIndices[rowIndex] ?? rowIndex;
  const rowCount =
    table.segmentRows?.sourceTable.rows.length ?? table.rows.length;
  // `w:tblPrEx` row exceptions override the table's own properties for this
  // row's cells (borders, margins, cell spacing, indent, width, layout, jc).
  const baseTableStyle = row?.propertyExceptions
    ? mergeTableStyles(named.tableStyle, row.propertyExceptions)
    : named.tableStyle;
  const cell = row?.cells[cellIndex];
  const cellSpan = Math.max(1, Math.floor(cell?.colSpan ?? 1));
  const rowGridBefore = Math.min(
    columnCount - 1,
    Math.max(0, Math.floor(row?.style?.gridBefore ?? 0)),
  );
  const rowGridAfter = Math.min(
    columnCount,
    Math.max(0, Math.floor(row?.style?.gridAfter ?? 0)),
  );
  const rowFirstColumn = visualColumnIndex === rowGridBefore;
  const rowLastColumn =
    visualColumnIndex + cellSpan >= columnCount - rowGridAfter;
  const logicalColumnIndex =
    table.style?.bidiVisual === true
      ? columnCount - visualColumnIndex - cellSpan
      : visualColumnIndex;
  const keys = conditionalKeys({
    rowIndex: sourceRow,
    columnIndex: logicalColumnIndex,
    rowCount,
    columnCount,
    tableStyle: baseTableStyle,
    rowFlags: row?.conditionalStyle,
    cellFlags: cell?.conditionalStyle,
  });
  const conditional = mergeConditionals(
    keys,
    baseTableStyle.conditionalFormats,
  );
  const conditionalCell = {
    ...(baseTableStyle.defaultCellMargins?.top !== undefined
      ? { paddingTop: baseTableStyle.defaultCellMargins.top }
      : {}),
    ...(baseTableStyle.defaultCellMargins?.right !== undefined
      ? { paddingRight: baseTableStyle.defaultCellMargins.right }
      : {}),
    ...(baseTableStyle.defaultCellMargins?.bottom !== undefined
      ? { paddingBottom: baseTableStyle.defaultCellMargins.bottom }
      : {}),
    ...(baseTableStyle.defaultCellMargins?.left !== undefined
      ? { paddingLeft: baseTableStyle.defaultCellMargins.left }
      : {}),
    ...(baseTableStyle.defaultCellMargins?.start !== undefined
      ? { paddingStart: baseTableStyle.defaultCellMargins.start }
      : {}),
    ...(baseTableStyle.defaultCellMargins?.end !== undefined
      ? { paddingEnd: baseTableStyle.defaultCellMargins.end }
      : {}),
    ...(sourceRow === 0 && baseTableStyle.borders?.borderTop
      ? { borderTop: baseTableStyle.borders.borderTop }
      : sourceRow > 0 && baseTableStyle.borders?.borderInsideH
        ? { borderTop: baseTableStyle.borders.borderInsideH }
        : {}),
    ...(sourceRow === rowCount - 1 && baseTableStyle.borders?.borderBottom
      ? { borderBottom: baseTableStyle.borders.borderBottom }
      : sourceRow < rowCount - 1 && baseTableStyle.borders?.borderInsideH
        ? { borderBottom: baseTableStyle.borders.borderInsideH }
        : {}),
    ...(rowFirstColumn && baseTableStyle.borders?.borderLeft
      ? { borderLeft: baseTableStyle.borders.borderLeft }
      : !rowFirstColumn && baseTableStyle.borders?.borderInsideV
        ? { borderLeft: baseTableStyle.borders.borderInsideV }
        : {}),
    ...(rowLastColumn && baseTableStyle.borders?.borderRight
      ? { borderRight: baseTableStyle.borders.borderRight }
      : !rowLastColumn && baseTableStyle.borders?.borderInsideV
        ? { borderRight: baseTableStyle.borders.borderInsideV }
        : {}),
    ...(conditional.cellStyle ?? {}),
    ...(conditional.borders ?? {}),
    ...(conditional.shading ? { shading: conditional.shading } : {}),
  };
  return {
    tableStyle: mergeTableStyles(baseTableStyle, conditional.tableStyle),
    rowStyle: { ...(conditional.rowStyle ?? {}), ...(row?.style ?? {}) },
    cellStyle: { ...conditionalCell, ...(cell?.style ?? {}) },
    paragraphStyle: {
      ...(named.paragraphStyle ?? {}),
      ...(conditional.paragraphStyle ?? {}),
    },
    textStyle: {
      ...(named.textStyle ?? {}),
      ...(conditional.textStyle ?? {}),
    },
    conditionalKeys: keys,
  };
}
