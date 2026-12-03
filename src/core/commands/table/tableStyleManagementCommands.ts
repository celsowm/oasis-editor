import type {
  EditorBorderStyle,
  EditorBlockNode,
  EditorNamedStyle,
  EditorState,
  EditorTableConditionalFormat,
  EditorTableConditionalType,
  EditorTableNode,
  EditorTableStyle,
  EditorTextStyle,
} from "@/core/model.js";
import { DEFAULT_TABLE_STYLES } from "@/core/editorState/defaultStyles.js";
import {
  getBlocksForZone,
  readInnermostTableAtPath,
  resolveActiveTableLocation,
  updateNestedTablesInBlocks,
  updateStateSections,
} from "./tableCommandUtils.js";
import { setTableStyleValue } from "./tableStyleCommands.js";

/** One formatted region of a table style (Word's "Apply formatting to"). */
export interface TableStyleRegion {
  /** true: single lines, false: no borders, null: inherit. */
  borders?: boolean | null;
  borderColor?: string;
  /** Border width in pt. */
  borderWidth?: number;
  /** Fill color (`RRGGBB` or `#RRGGBB`), null clears it. */
  fill?: string | null;
  bold?: boolean;
  italic?: boolean;
  color?: string | null;
  /** Font size in pt. */
  size?: number;
  font?: string;
}

export interface TableStyleSpec {
  name?: string;
  basedOn?: string;
  wholeTable?: TableStyleRegion;
  headerRow?: TableStyleRegion;
  /** Total row. */
  lastRow?: TableStyleRegion;
  firstColumn?: TableStyleRegion;
  lastColumn?: TableStyleRegion;
  bandedRows?: TableStyleRegion;
  bandedColumns?: TableStyleRegion;
  /** Rows per horizontal band. */
  bandSize?: number;
  /** Apply the style to the active table afterwards. */
  apply?: boolean;
}

const REGION_TO_CONDITIONAL: Record<
  Exclude<keyof TableStyleSpec, "name" | "basedOn" | "bandSize" | "apply">,
  EditorTableConditionalType
> = {
  wholeTable: "wholeTable",
  headerRow: "firstRow",
  lastRow: "lastRow",
  firstColumn: "firstCol",
  lastColumn: "lastCol",
  bandedRows: "band1Horz",
  bandedColumns: "band1Vert",
};

const DEFAULT_BASE_STYLE = "TableNormal";

function hex(color: string): string {
  return color.startsWith("#") ? color : `#${color}`;
}

function regionToFormat(
  region: TableStyleRegion,
  previous: EditorTableConditionalFormat | undefined,
): EditorTableConditionalFormat | undefined {
  const next: EditorTableConditionalFormat = { ...(previous ?? {}) };

  if (region.fill !== undefined) {
    if (region.fill === null) delete next.shading;
    else next.shading = hex(region.fill);
  }

  const text: EditorTextStyle = { ...(next.textStyle ?? {}) };
  if (region.bold !== undefined) text.bold = region.bold;
  if (region.italic !== undefined) text.italic = region.italic;
  if (region.color !== undefined) {
    if (region.color === null) delete text.color;
    else text.color = hex(region.color);
  }
  if (region.size !== undefined && Number.isFinite(region.size)) {
    text.fontSize = region.size;
  }
  if (region.font !== undefined) text.fontFamily = region.font;
  if (Object.keys(text).length > 0) next.textStyle = text;
  else delete next.textStyle;

  if (region.borders !== undefined) {
    if (region.borders === null) {
      delete next.borders;
    } else {
      const line: EditorBorderStyle = region.borders
        ? {
            type: "solid",
            width: region.borderWidth ?? 0.5,
            color: hex(region.borderColor ?? "000000"),
          }
        : { type: "none", width: 0, color: "#000000" };
      next.borders = {
        borderTop: line,
        borderRight: line,
        borderBottom: line,
        borderLeft: line,
      };
    }
  } else if (
    next.borders &&
    (region.borderColor !== undefined || region.borderWidth !== undefined)
  ) {
    const restyle = (
      line?: EditorBorderStyle,
    ): EditorBorderStyle | undefined =>
      line && line.type !== "none"
        ? {
            ...line,
            width: region.borderWidth ?? line.width,
            color:
              region.borderColor !== undefined
                ? hex(region.borderColor)
                : line.color,
          }
        : line;
    next.borders = {
      borderTop: restyle(next.borders.borderTop),
      borderRight: restyle(next.borders.borderRight),
      borderBottom: restyle(next.borders.borderBottom),
      borderLeft: restyle(next.borders.borderLeft),
    };
  }

  return Object.keys(next).length > 0 ? next : undefined;
}

function applySpecToTableStyle(
  base: EditorTableStyle | undefined,
  spec: TableStyleSpec,
): EditorTableStyle {
  const style: EditorTableStyle = { ...(base ?? {}) };
  const formats: Record<string, EditorTableConditionalFormat> = {
    ...(style.conditionalFormats ?? {}),
  };
  for (const [region, conditional] of Object.entries(REGION_TO_CONDITIONAL)) {
    const value = spec[region as keyof typeof REGION_TO_CONDITIONAL];
    if (!value) continue;
    const next = regionToFormat(value, formats[conditional]);
    if (next) formats[conditional] = next;
    else delete formats[conditional];
  }
  if (Object.keys(formats).length > 0) style.conditionalFormats = formats;
  else delete style.conditionalFormats;
  if (spec.bandSize !== undefined) {
    style.rowBandSize = Math.max(1, Math.floor(spec.bandSize));
  }
  return style;
}

function styleKey(name: string, taken: ReadonlySet<string>): string {
  const slug =
    name
      .trim()
      .replace(/[^A-Za-z0-9]+/g, " ")
      .split(" ")
      .filter(Boolean)
      .map((word): string => word[0]!.toUpperCase() + word.slice(1))
      .join("") || "TableStyle";
  let candidate = slug;
  for (let suffix = 2; taken.has(candidate); suffix += 1) {
    candidate = `${slug}${suffix}`;
  }
  return candidate;
}

function withStyles(
  state: EditorState,
  styles: Record<string, EditorNamedStyle>,
): EditorState {
  return { ...state, document: { ...state.document, styles } };
}

function activeTableStyleId(state: EditorState): string | undefined {
  const target = resolveActiveTableLocation(state);
  if (!target) return undefined;
  const blocks = getBlocksForZone(
    state.document,
    target.activeSectionIndex,
    target.loc.zone,
  );
  return readInnermostTableAtPath(blocks, target.loc.tablePath)?.style?.styleId;
}

/** Built-in table styles ship with the app and cannot be edited or deleted. */
export function isBuiltinTableStyle(
  styles: Record<string, EditorNamedStyle> | undefined,
  styleId: string,
): boolean {
  const style = styles?.[styleId];
  if (!style || style.type !== "table") return true;
  return style.customStyle !== true && styleId in DEFAULT_TABLE_STYLES;
}

/** Creates a custom table style; returns the state and the new style id. */
export function createTableStyle(
  state: EditorState,
  spec: TableStyleSpec & { name: string },
): { state: EditorState; styleId: string | null } {
  const name = spec.name.trim();
  if (!name) return { state, styleId: null };
  const styles = { ...(state.document.styles ?? {}) };
  const id = styleKey(name, new Set(Object.keys(styles)));
  const basedOn =
    spec.basedOn && styles[spec.basedOn]?.type === "table"
      ? spec.basedOn
      : DEFAULT_BASE_STYLE;
  styles[id] = {
    id,
    name,
    type: "table",
    customStyle: true,
    basedOn,
    qFormat: true,
    uiPriority: 99,
    tableStyle: applySpecToTableStyle(undefined, spec),
  };
  let next = withStyles(state, styles);
  if (spec.apply) next = setTableStyleValue(next, "styleId", id);
  return { state: next, styleId: id };
}

/** True when a custom table style exists that the command can change. */
export function canModifyTableStyle(
  state: EditorState,
  styleId?: string,
): boolean {
  const id = styleId ?? activeTableStyleId(state);
  return !!id && !isBuiltinTableStyle(state.document.styles, id);
}

/** Edits a custom table style in place. Built-in styles are left untouched. */
export function modifyTableStyle(
  state: EditorState,
  spec: TableStyleSpec,
  styleId?: string,
): EditorState {
  const id = styleId ?? activeTableStyleId(state);
  if (!id || !canModifyTableStyle(state, id)) return state;
  const styles = { ...(state.document.styles ?? {}) };
  const current = styles[id]!;
  const name = spec.name?.trim();
  const basedOn =
    spec.basedOn &&
    spec.basedOn !== id &&
    styles[spec.basedOn]?.type === "table"
      ? spec.basedOn
      : current.basedOn;
  styles[id] = {
    ...current,
    ...(name ? { name } : {}),
    ...(basedOn ? { basedOn } : {}),
    tableStyle: applySpecToTableStyle(current.tableStyle, spec),
  };
  let next = withStyles(state, styles);
  if (spec.apply) next = setTableStyleValue(next, "styleId", id);
  return next;
}

/** True when a custom table style can be deleted. */
export function canDeleteTableStyle(
  state: EditorState,
  styleId?: string,
): boolean {
  return canModifyTableStyle(state, styleId);
}

/**
 * Deletes a custom table style. Tables that used it fall back to the default
 * table style; styles based on it are re-parented to its own base.
 */
export function deleteTableStyle(
  state: EditorState,
  styleId?: string,
): EditorState {
  const id = styleId ?? activeTableStyleId(state);
  if (!id || !canDeleteTableStyle(state, id)) return state;
  const styles = { ...(state.document.styles ?? {}) };
  const removed = styles[id]!;
  delete styles[id];
  for (const [key, style] of Object.entries(styles)) {
    if (style.basedOn === id) {
      styles[key] = {
        ...style,
        basedOn: removed.basedOn ?? DEFAULT_BASE_STYLE,
      };
    }
  }
  const next = withStyles(state, styles);
  return updateStateSections(
    next,
    (blocks: EditorBlockNode[]): EditorBlockNode[] =>
      updateNestedTablesInBlocks(
        blocks,
        (table: EditorTableNode): EditorTableNode => {
          if (table.style?.styleId !== id) return table;
          const { styleId: _removed, ...rest } = table.style;
          return {
            ...table,
            style: Object.keys(rest).length > 0 ? rest : undefined,
          };
        },
      ),
  );
}
