import type {
  EditorBlockNode,
  EditorParagraphListStyle,
  EditorParagraphNode,
  EditorRunBase,
  EditorShapeCanvasStyle,
  EditorShapeFill,
  EditorTextBoxData,
  EditorTextRun,
  EditorMathExpression,
  EditorNativeChartData,
  EditorNativeSmartArtData,
} from "@/core/model.js";
import type {
  ChartCache,
  NativeChartModel,
} from "@/ooxml/word/nativeChartModel.js";
import type { SmartArtModel } from "@/ooxml/word/smartArtModel.js";
import { visitRun } from "@/core/model.js";
import { cloneRubyData } from "./cloneRuby.js";
import {
  cloneParagraphStyle,
  cloneStyle,
} from "@/core/textStyle/textStyleMutations.js";
import { assertNever } from "@/core/assertNever.js";
import { copyEditorRunOoxmlSource } from "@/ooxml/word/sourceFragments.js";

export function cloneTextBox(textBox: EditorTextBoxData): EditorTextBoxData {
  return {
    ...textBox,
    link: textBox.link ? { ...textBox.link } : undefined,
    floating: textBox.floating
      ? {
          ...textBox.floating,
          positionH: textBox.floating.positionH
            ? { ...textBox.floating.positionH }
            : undefined,
          positionV: textBox.floating.positionV
            ? { ...textBox.floating.positionV }
            : undefined,
        }
      : undefined,
    shape: textBox.shape
      ? {
          ...textBox.shape,
          adjustments: textBox.shape.adjustments
            ? { ...textBox.shape.adjustments }
            : undefined,
        }
      : undefined,
    body: textBox.body ? { ...textBox.body } : undefined,
    relativeWidth: textBox.relativeWidth
      ? { ...textBox.relativeWidth }
      : undefined,
    relativeHeight: textBox.relativeHeight
      ? { ...textBox.relativeHeight }
      : undefined,
    textWarp: textBox.textWarp
      ? {
          ...textBox.textWarp,
          adjustments: textBox.textWarp.adjustments
            ? { ...textBox.textWarp.adjustments }
            : undefined,
        }
      : undefined,
    blocks: cloneBlocks(textBox.blocks),
    group: textBox.group
      ? {
          ...textBox.group,
          ...(textBox.group.canvas
            ? {
                canvas: cloneCanvasStyle(textBox.group.canvas),
              }
            : {}),
          children: textBox.group.children.map((child) => ({
            ...child,
            data: cloneTextBox(child.data),
          })),
        }
      : undefined,
  };
}

function cloneCanvasStyle(
  canvas: EditorShapeCanvasStyle,
): EditorShapeCanvasStyle {
  return {
    ...canvas,
    ...(canvas.fillStyle
      ? { fillStyle: cloneShapeFill(canvas.fillStyle) }
      : {}),
  };
}

function cloneShapeFill(fill: EditorShapeFill): EditorShapeFill {
  if (fill.type === "gradient") {
    return {
      type: "gradient",
      stops: fill.stops.map((stop) => ({
        position: stop.position,
        color: stop.color,
        ...(stop.alpha !== undefined ? { alpha: stop.alpha } : {}),
      })),
      ...(fill.angle !== undefined ? { angle: fill.angle } : {}),
      ...(fill.scaled !== undefined ? { scaled: fill.scaled } : {}),
    };
  }
  if (fill.type === "pattern") {
    return {
      type: "pattern",
      preset: fill.preset,
      fgColor: fill.fgColor,
      ...(fill.bgColor !== undefined ? { bgColor: fill.bgColor } : {}),
    };
  }
  return {
    type: "picture",
    src: fill.src,
    ...(fill.linkedSrc !== undefined ? { linkedSrc: fill.linkedSrc } : {}),
    ...(fill.fillMode !== undefined ? { fillMode: fill.fillMode } : {}),
    ...(fill.fillRect ? { fillRect: { ...fill.fillRect } } : {}),
    ...(fill.tile ? { tile: { ...fill.tile } } : {}),
  };
}

function cloneMathValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(cloneMathValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [key, cloneMathValue(child)]),
    );
  }
  return value;
}

export function cloneMathExpression(
  expression: EditorMathExpression,
): EditorMathExpression {
  return cloneMathValue(expression) as EditorMathExpression;
}

function cloneChartCache<T>(cache: ChartCache<T>): ChartCache<T> {
  return {
    ...(cache.count === undefined ? {} : { count: cache.count }),
    ...(cache.formula === undefined ? {} : { formula: cache.formula }),
    points: cache.points.map((point) => ({ ...point })),
  };
}

export function cloneNativeChartModel(
  model: NativeChartModel,
): NativeChartModel {
  return {
    ...model,
    axisIds: [...model.axisIds],
    series: model.series.map((series) => ({
      ...series,
      ...(series.categories
        ? { categories: cloneChartCache(series.categories) }
        : {}),
      ...(series.xValues ? { xValues: cloneChartCache(series.xValues) } : {}),
      values: cloneChartCache(series.values),
    })),
    ...(model.dataLabels ? { dataLabels: { ...model.dataLabels } } : {}),
  };
}

export function cloneNativeChartData(
  chart: EditorNativeChartData,
): EditorNativeChartData {
  return {
    ...chart,
    model: cloneNativeChartModel(chart.model),
    ...(chart.floating
      ? {
          floating: {
            ...chart.floating,
            positionH: chart.floating.positionH
              ? { ...chart.floating.positionH }
              : undefined,
            positionV: chart.floating.positionV
              ? { ...chart.floating.positionV }
              : undefined,
          },
        }
      : {}),
  };
}

export function cloneNativeSmartArtData(
  smartArt: EditorNativeSmartArtData,
): EditorNativeSmartArtData {
  return { ...smartArt, model: cloneSmartArtModel(smartArt.model) };
}

function cloneSmartArtModel(model: SmartArtModel): SmartArtModel {
  return {
    layout: model.layout,
    ...(model.palette ? { palette: model.palette } : {}),
    nodes: new Map(
      Array.from(model.nodes, ([id, node]) => [
        id,
        { ...node, children: [...node.children] },
      ]),
    ),
    roots: [...model.roots],
    ...(model.relationshipId ? { relationshipId: model.relationshipId } : {}),
  };
}

export function cloneRun(run: EditorTextRun): EditorTextRun {
  const base: EditorRunBase = {
    id: run.id,
    text: run.text,
    styles: cloneStyle(run.styles),
    revision: run.revision ? { ...run.revision } : undefined,
    revisionRangeMarker: run.revisionRangeMarker
      ? { ...run.revisionRangeMarker }
      : undefined,
    directionWrapper: run.directionWrapper
      ? { ...run.directionWrapper }
      : undefined,
    sdtWrappers: run.sdtWrappers ? [...run.sdtWrappers] : undefined,
  };
  const cloned = visitRun<EditorTextRun>(run, {
    text: () => ({ ...base, kind: "text" }),
    opaque: (r) => ({
      ...base,
      kind: "opaque",
      opaque: { ...r.opaque, relationshipIds: [...r.opaque.relationshipIds] },
    }),
    horizontalRule: (r) => ({
      ...base,
      kind: "horizontalRule",
      horizontalRule: { ...r.horizontalRule },
    }),
    signatureLine: (r) => ({
      ...base,
      kind: "signatureLine",
      signatureLine: {
        ...r.signatureLine,
        preview: r.signatureLine.preview
          ? { ...r.signatureLine.preview }
          : undefined,
        floating: r.signatureLine.floating
          ? {
              ...r.signatureLine.floating,
              positionH: r.signatureLine.floating.positionH
                ? { ...r.signatureLine.floating.positionH }
                : undefined,
              positionV: r.signatureLine.floating.positionV
                ? { ...r.signatureLine.floating.positionV }
                : undefined,
            }
          : undefined,
      },
    }),
    image: (r) => ({
      ...base,
      kind: "image",
      image: {
        ...r.image,
        relativeWidth: r.image.relativeWidth
          ? { ...r.image.relativeWidth }
          : undefined,
        relativeHeight: r.image.relativeHeight
          ? { ...r.image.relativeHeight }
          : undefined,
      },
    }),
    textBox: (r) => ({
      ...base,
      kind: "textBox",
      textBox: cloneTextBox(r.textBox),
    }),
    nativeChart: (r) => ({
      ...base,
      kind: "nativeChart",
      nativeChart: cloneNativeChartData(r.nativeChart),
    }),
    nativeSmartArt: (r) => ({
      ...base,
      kind: "nativeSmartArt",
      nativeSmartArt: cloneNativeSmartArtData(r.nativeSmartArt),
    }),
    field: (r) => ({ ...base, kind: "field", field: { ...r.field } }),
    fieldChar: (r) => ({
      ...base,
      kind: "fieldChar",
      fieldChar: { ...r.fieldChar },
    }),
    fieldInstruction: (r) => ({
      ...base,
      kind: "fieldInstruction",
      fieldInstruction: r.fieldInstruction,
    }),
    footnoteReference: (r) => ({
      ...base,
      kind: "footnoteReference",
      footnoteReference: { ...r.footnoteReference },
    }),
    endnoteReference: (r) => ({
      ...base,
      kind: "endnoteReference",
      endnoteReference: { ...r.endnoteReference },
    }),
    sym: (r) => ({ ...base, kind: "sym", sym: { ...r.sym } }),
    ruby: (r) => ({ ...base, kind: "ruby", ruby: cloneRubyData(r.ruby) }),
    math: (r) => ({
      ...base,
      kind: "math",
      math: cloneMathExpression(r.math),
    }),
  });
  return copyEditorRunOoxmlSource(run, cloned);
}

export function cloneParagraph(
  paragraph: EditorParagraphNode,
): EditorParagraphNode {
  return {
    ...paragraph,
    runs: paragraph.runs.map(cloneRun),
    style: cloneParagraphStyle(paragraph.style),
    list: paragraph.list ? { ...paragraph.list } : undefined,
    numberingRevision: paragraph.numberingRevision
      ? { ...paragraph.numberingRevision }
      : undefined,
  };
}

export function cloneParagraphList(
  list?: EditorParagraphListStyle,
): EditorParagraphListStyle | undefined {
  return list ? { ...list } : undefined;
}

export function cloneParagraphs(
  paragraphs: EditorParagraphNode[],
): EditorParagraphNode[] {
  return paragraphs.map(cloneParagraph);
}

export function cloneBlocks(blocks: EditorBlockNode[]): EditorBlockNode[] {
  return blocks.map((block) => {
    switch (block.type) {
      case "paragraph":
        return cloneParagraph(block);
      case "table":
        return {
          ...block,
          style: block.style
            ? {
                ...block.style,
                defaultCellMargins: block.style.defaultCellMargins
                  ? { ...block.style.defaultCellMargins }
                  : undefined,
                floating: block.style.floating
                  ? { ...block.style.floating }
                  : undefined,
                revision: block.style.revision
                  ? {
                      ...block.style.revision,
                      previous: { ...block.style.revision.previous },
                    }
                  : undefined,
              }
            : undefined,
          gridRevision: block.gridRevision
            ? {
                ...block.gridRevision,
                previous: [...block.gridRevision.previous],
              }
            : undefined,
          rows: block.rows.map((row) => ({
            ...row,
            conditionalStyle: row.conditionalStyle
              ? { ...row.conditionalStyle }
              : undefined,
            style: row.style
              ? {
                  ...row.style,
                  revision: row.style.revision
                    ? { ...row.style.revision }
                    : undefined,
                  propertyRevision: row.style.propertyRevision
                    ? {
                        ...row.style.propertyRevision,
                        previous: { ...row.style.propertyRevision.previous },
                      }
                    : undefined,
                }
              : undefined,
            cells: row.cells.map((cell) => ({
              ...cell,
              conditionalStyle: cell.conditionalStyle
                ? { ...cell.conditionalStyle }
                : undefined,
              mergeRevisionState: cell.mergeRevisionState
                ? {
                    ...cell.mergeRevisionState,
                    previousCells: cell.mergeRevisionState.previousCells.map(
                      (previousCell) => ({
                        ...previousCell,
                        mergeRevisionState: undefined,
                        style: previousCell.style
                          ? { ...previousCell.style }
                          : undefined,
                        blocks: cloneBlocks(previousCell.blocks),
                      }),
                    ),
                  }
                : undefined,
              style: cell.style
                ? {
                    ...cell.style,
                    revision: cell.style.revision
                      ? { ...cell.style.revision }
                      : undefined,
                    propertyRevision: cell.style.propertyRevision
                      ? {
                          ...cell.style.propertyRevision,
                          previous: {
                            ...cell.style.propertyRevision.previous,
                          },
                        }
                      : undefined,
                  }
                : undefined,
              blocks: cloneBlocks(cell.blocks),
            })),
          })),
        };
      default:
        return assertNever(block, "block");
    }
  });
}
