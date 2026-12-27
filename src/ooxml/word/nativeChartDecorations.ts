import type { NativeChartModel } from "@/ooxml/word/nativeChartModel.js";
import {
  boxWhiskerSeriesStyle,
  layoutNativeChart,
  type ChartBox,
  type ChartScene,
  type ChartXY,
} from "./nativeChartLayout.js";
import { formatChartNumber } from "./nativeChartNumberFormat.js";

export type ChartTextRole =
  "title" | "tick" | "category" | "legend" | "dataLabel";

export interface ChartTextMetrics {
  width: number;
  ascent: number;
  descent: number;
}

export interface ChartTextRun {
  role: ChartTextRole;
  text: string;
  fullText: string;
  box: ChartBox;
  baseline: number;
  series?: number;
  point?: number;
  /** Data label placed over a filled mark, drawn in contrast colour. */
  inside?: boolean;
}

export interface ChartRule {
  kind: "axis" | "grid";
  from: ChartXY;
  to: ChartXY;
}

export interface ChartLegendKey {
  box: ChartBox;
  series: number;
  point?: number;
  fillColor?: string | null;
  strokeColor?: string | null;
  strokeShade?: number;
  strokeWidth?: number;
}

/** Resolved chart style: colours and fonts for one render pass. */
export interface ResolvedChartStyle {
  /** Series colours, indexed by series position. */
  seriesColors: string[];
  /** Primary text colour (title, axis labels, ticks). */
  textColor: string;
  /** Gridline colour. */
  gridColor: string;
  /** Axis line colour. */
  axisColor: string;
  /** Paper/background colour. */
  paperColor: string;
  /** Inside data-label contrast colour. */
  insideLabelColor: string;
  /** Font family for a given text role. */
  fontFor: (role: ChartTextRole) => string;
  /** Whether title uses the theme major font. */
  useThemeFonts: boolean;
}

export interface DecoratedChartScene extends ChartScene {
  textRuns: ChartTextRun[];
  rules: ChartRule[];
  legendKeys: ChartLegendKey[];
  /** Resolved theme-aware style for this scene (canvas/PDF painters consume it). */
  style?: ResolvedChartStyle;
}

export type DecoratedChartResult =
  | { kind: "scene"; scene: DecoratedChartScene }
  | { kind: "unsupported"; reason: string };

export interface ChartDecorationOptions {
  measure: (text: string, role: ChartTextRole) => ChartTextMetrics;
  formatTick?: (value: number) => string;
  /** Resolved theme-aware style; fixed fallbacks when absent. */
  style?: ResolvedChartStyle;
}

const PAD = 8;
const GAP = 4;
const KEY = 10;

function unsupported(reason: string): DecoratedChartResult {
  return { kind: "unsupported", reason };
}

function tickFormat(model: NativeChartModel): string | undefined {
  return (
    model.numberFormat ??
    (model.grouping === "percentStacked" ? "0%" : undefined)
  );
}

function metrics(
  options: ChartDecorationOptions,
  text: string,
  role: ChartTextRole,
): ChartTextMetrics {
  const m = options.measure(text, role);
  if (
    ![m.width, m.ascent, m.descent].every(Number.isFinite) ||
    m.width < 0 ||
    m.ascent < 0 ||
    m.descent < 0 ||
    m.ascent + m.descent <= 0
  ) {
    throw new Error("invalid-chart-text-metrics");
  }
  return m;
}

function lineHeight(
  options: ChartDecorationOptions,
  role: ChartTextRole,
  texts: string[],
): number {
  return Math.max(
    ...["Mg", ...texts].map((text) => {
      const m = metrics(options, text, role);
      return m.ascent + m.descent;
    }),
  );
}

function maxWidth(
  options: ChartDecorationOptions,
  role: ChartTextRole,
  texts: string[],
): number {
  return Math.max(
    0,
    ...texts.map((text) => metrics(options, text, role).width),
  );
}

/** Fit a measured run in its reserved cell; preserve the original label. */
function run(
  options: ChartDecorationOptions,
  role: ChartTextRole,
  fullText: string,
  cell: ChartBox,
  align: "left" | "center" | "right",
): ChartTextRun | undefined {
  if (cell.width <= 0 || cell.height <= 0) return undefined;
  let text = fullText;
  let m = metrics(options, text, role);
  if (m.width > cell.width) {
    const chars = Array.from(fullText);
    const ellipsis = "…";
    if (metrics(options, ellipsis, role).width > cell.width) return undefined;
    // Bound work even for very long strings. The final measured candidate
    // is checked rather than relying on a character-count approximation.
    let low = 0;
    let high = Math.min(chars.length, 4096);
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      const candidate = chars.slice(0, mid).join("") + ellipsis;
      if (metrics(options, candidate, role).width <= cell.width) low = mid;
      else high = mid - 1;
    }
    text = chars.slice(0, low).join("") + ellipsis;
    m = metrics(options, text, role);
  }
  const height = m.ascent + m.descent;
  if (height > cell.height || m.width > cell.width) return undefined;
  const x =
    cell.x +
    (align === "right"
      ? cell.width - m.width
      : align === "center"
        ? (cell.width - m.width) / 2
        : 0);
  const y = cell.y + (cell.height - height) / 2;
  return {
    role,
    text,
    fullText,
    box: { x, y, width: m.width, height },
    baseline: y + m.ascent,
  };
}

function append(
  scene: DecoratedChartScene,
  text: ChartTextRun | undefined,
): void {
  if (text) scene.textRuns.push(text);
}

function appendDataLabels(
  scene: DecoratedChartScene,
  model: NativeChartModel,
  options: ChartDecorationOptions,
  code: string | undefined,
): void {
  const modelEnabled = Boolean(model.dataLabels?.showValue);
  const hasIndependent = scene.dataLabels.some((label) => label.independent);
  if (!modelEnabled && !hasIndependent) return;
  const modelCode = model.dataLabels?.formatCode ?? code;
  for (const label of scene.dataLabels) {
    if (!label.independent && !modelEnabled) continue;
    const labelCode = label.independent
      ? (label.formatCode ?? modelCode)
      : modelCode;
    const text = formatChartNumber(label.value, labelCode);
    if (!text) continue;
    let m: ChartTextMetrics;
    try {
      m = metrics(options, text, "dataLabel");
    } catch {
      return;
    }
    const height = m.ascent + m.descent;
    const gap = label.gap ?? 2;
    let x: number;
    let y: number;
    switch (label.position) {
      case "t":
        x = label.x - m.width / 2;
        y = label.y - gap - height;
        break;
      case "b":
        x = label.x - m.width / 2;
        y = label.y + gap;
        break;
      case "l":
        x = label.x - gap - m.width;
        y = label.y - height / 2;
        break;
      case "r":
        x = label.x + gap;
        y = label.y - height / 2;
        break;
      default:
        x = label.x - m.width / 2;
        y = label.y - height / 2;
        break;
    }
    if (label.maxBottom !== undefined) {
      y = Math.min(y, label.maxBottom - height);
    }
    if (
      x < 0 ||
      y < 0 ||
      x + m.width > scene.bounds.width ||
      y + height > scene.bounds.height
    ) {
      continue;
    }
    scene.textRuns.push({
      role: "dataLabel",
      text,
      fullText: text,
      box: { x, y, width: m.width, height },
      baseline: y + m.ascent,
      series: label.series,
      point: label.point,
      ...(label.inside ? { inside: true } : {}),
    });
  }
}

/**
 * Shared decorated geometry. The caller injects the same font measurements
 * for both output backends; no independent Canvas/PDF text layout is needed.
 * The first pass obtains semantic labels, the second reserves measured cells
 * and recomputes the plot. Unsupported or cramped layouts stay opaque.
 */
export function layoutDecoratedChart(
  model: NativeChartModel,
  width: number,
  height: number,
  options: ChartDecorationOptions,
): DecoratedChartResult {
  try {
    const style = options.style;
    const first = layoutNativeChart(model, width, height);
    if (first.kind !== "scene") return first;
    const base = first.scene;
    const code = tickFormat(model);
    const format =
      options.formatTick ??
      ((value: number): string => formatChartNumber(value, code));
    // An implicit percent axis format must not turn raw label values into
    // e.g. 1000%; data labels only reuse an explicit chart/series format.
    const labelCode = model.numberFormat;
    const tickTexts = base.ticks.map((tick) => format(tick.value));
    const secondaryFormat = (value: number): string =>
      options.formatTick
        ? options.formatTick(value)
        : formatChartNumber(value, model.secondaryAxis?.numberFormat);
    const secondaryTexts = (base.secondaryTicks ?? []).map((tick) =>
      secondaryFormat(tick.value),
    );
    const categoryTexts = base.categories.map((category) => category.text);
    const legendTexts = base.legend.map((entry) => entry.text);
    const th = lineHeight(options, "tick", tickTexts);
    const ch = lineHeight(options, "category", categoryTexts);
    const lh = Math.max(KEY, lineHeight(options, "legend", legendTexts));
    const titleHeight = base.title
      ? lineHeight(options, "title", [base.title])
      : 0;
    let left = PAD;
    let right = width - PAD;
    let top = PAD + (titleHeight ? titleHeight + GAP : 0);
    let bottom = height - PAD;

    const legendPos = model.legendPosition ?? "b";
    if (!["b", "t", "l", "r", "tr"].includes(legendPos)) {
      return unsupported("unsupported-legend-position");
    }
    const side = ["l", "r", "tr"].includes(legendPos);
    let legendBox: ChartBox | undefined;
    let legendColumns = 1;
    let legendCellWidth = 0;
    if (base.legend.length) {
      const maxLegendWidth = maxWidth(options, "legend", legendTexts);
      const desired = maxLegendWidth + KEY + 3 * GAP;
      if (side) {
        legendCellWidth = Math.min(desired, (right - left) * 0.4);
        const legendHeight = base.legend.length * (lh + GAP) - GAP;
        if (legendHeight > bottom - top) {
          return unsupported("legend-does-not-fit");
        }
        legendBox = {
          x: legendPos === "l" ? left : right - legendCellWidth,
          y: legendPos === "tr" ? top : top + (bottom - top - legendHeight) / 2,
          width: legendCellWidth,
          height: legendHeight,
        };
        if (legendPos === "l") left += legendCellWidth + GAP;
        else right -= legendCellWidth + GAP;
      } else {
        legendCellWidth = Math.min(desired, right - left);
        legendColumns = Math.max(
          1,
          Math.floor((right - left) / legendCellWidth),
        );
        const rows = Math.ceil(base.legend.length / legendColumns);
        const legendHeight = rows * (lh + GAP) - GAP;
        legendBox = {
          x: left,
          y: legendPos === "t" ? top : bottom - legendHeight,
          width: right - left,
          height: legendHeight,
        };
        if (legendPos === "t") top += legendHeight + GAP;
        else bottom -= legendHeight + GAP;
      }
    }

    const contentLeft = left;
    if (base.orientation === "vertical") {
      left += Math.min(maxWidth(options, "tick", tickTexts), width * 0.3) + GAP;
      if (secondaryTexts.length) {
        right -=
          Math.min(maxWidth(options, "tick", secondaryTexts), width * 0.3) +
          GAP;
      }
      top += th / 2;
      bottom -= Math.max(ch + GAP, th / 2);
    } else if (base.orientation === "horizontal") {
      const tickMargin = Math.max(
        Math.min(maxWidth(options, "tick", tickTexts) / 2, width * 0.15),
        secondaryTexts.length
          ? Math.min(
              maxWidth(options, "tick", secondaryTexts) / 2,
              width * 0.15,
            )
          : 0,
      );
      left += Math.max(
        Math.min(maxWidth(options, "category", categoryTexts), width * 0.35) +
          GAP,
        tickMargin,
      );
      right -= tickMargin;
      bottom -= th + GAP;
      if (secondaryTexts.length) top += th + GAP;
    }

    const second = layoutNativeChart(model, width, height, {
      x: left,
      y: top,
      width: right - left,
      height: bottom - top,
    });
    if (second.kind !== "scene") return second;
    const scene: DecoratedChartScene = {
      ...second.scene,
      textRuns: [],
      rules: [],
      legendKeys: [],
      style,
    };
    const p = scene.plot;
    if (scene.title) {
      append(
        scene,
        run(
          options,
          "title",
          scene.title,
          {
            x: PAD,
            y: PAD,
            width: width - 2 * PAD,
            height: titleHeight,
          },
          "center",
        ),
      );
    }
    if (legendBox) {
      for (const [i, entry] of scene.legend.entries()) {
        const x = legendBox.x + (i % legendColumns) * legendCellWidth;
        const y = legendBox.y + Math.floor(i / legendColumns) * (lh + GAP);
        const text = run(
          options,
          "legend",
          entry.text,
          {
            x: x + KEY + GAP,
            y,
            width: legendCellWidth - KEY - 2 * GAP,
            height: lh,
          },
          "left",
        );
        if (!text) return unsupported("legend-label-does-not-fit");
        const seriesEntry =
          model.kind === "boxWhiskerChart" && entry.point === undefined
            ? model.series.find((item) => item.index === entry.series)
            : undefined;
        const keyStyle = seriesEntry ? boxWhiskerSeriesStyle(seriesEntry) : {};
        scene.legendKeys.push({
          box: { x, y: y + (lh - KEY) / 2, width: KEY, height: KEY },
          series: entry.series,
          ...(entry.point === undefined ? {} : { point: entry.point }),
          ...(keyStyle.fillColor !== undefined
            ? { fillColor: keyStyle.fillColor }
            : {}),
          ...(keyStyle.strokeColor !== undefined
            ? { strokeColor: keyStyle.strokeColor }
            : {}),
          ...(keyStyle.strokeShade !== undefined
            ? { strokeShade: keyStyle.strokeShade }
            : {}),
          ...(keyStyle.strokeWidth !== undefined
            ? { strokeWidth: keyStyle.strokeWidth }
            : {}),
        });
        scene.textRuns.push({
          ...text,
          series: entry.series,
          ...(entry.point === undefined ? {} : { point: entry.point }),
        });
      }
    }
    if (scene.radar) {
      const { center, spokes, rings } = scene.radar;
      for (const ring of rings) {
        for (const [i, from] of ring.points.entries()) {
          scene.rules.push({
            kind: "grid",
            from,
            to: ring.points[(i + 1) % ring.points.length]!,
          });
        }
      }
      for (const spoke of spokes) {
        scene.rules.push({ kind: "grid", from: center, to: spoke.end });
      }
      const cellWidth = Math.min(width * 0.28, 140);
      for (const spoke of spokes) {
        const cos = Math.cos(spoke.angle);
        const gap = GAP * 2;
        const x = spoke.end.x + cos * gap;
        const align = cos > 0.3 ? "left" : cos < -0.3 ? "right" : "center";
        const cellX =
          align === "left"
            ? x
            : align === "right"
              ? x - cellWidth
              : x - cellWidth / 2;
        const sin = Math.sin(spoke.angle);
        const cellY = spoke.end.y + sin * gap - (sin > 0.3 ? 0 : ch);
        append(
          scene,
          run(
            options,
            "category",
            spoke.text,
            {
              x: Math.max(PAD, Math.min(cellX, width - PAD - cellWidth)),
              y: Math.max(PAD, Math.min(cellY, height - PAD - ch)),
              width: cellWidth,
              height: ch,
            },
            align,
          ),
        );
      }
    }
    for (const label of scene.tileLabels ?? []) {
      const text = run(options, "dataLabel", label.text, label.box, "center");
      if (!text) continue;
      const overlaps = scene.textRuns.some(
        (other) =>
          !(
            text.box.x + text.box.width <= other.box.x ||
            other.box.x + other.box.width <= text.box.x ||
            text.box.y + text.box.height <= other.box.y ||
            other.box.y + other.box.height <= text.box.y
          ),
      );
      if (overlaps) continue;
      scene.textRuns.push({
        ...text,
        inside: label.inside,
        series: model.series[0]!.index,
        ...(label.point === undefined ? {} : { point: label.point }),
      });
    }
    if (scene.orientation === "radial") {
      appendDataLabels(scene, model, options, labelCode);
      return { kind: "scene", scene };
    }
    const horizontal = scene.orientation === "horizontal";
    const x2 = p.x + p.width;
    const y2 = p.y + p.height;
    scene.rules.push(
      { kind: "axis", from: { x: p.x, y: p.y }, to: { x: p.x, y: y2 } },
      { kind: "axis", from: { x: p.x, y: y2 }, to: { x: x2, y: y2 } },
    );
    const tickSpan =
      (horizontal ? p.width : p.height) / Math.max(1, scene.ticks.length - 1);
    for (const tick of scene.ticks) {
      const pos = tick.position;
      scene.rules.push({
        kind: "grid",
        from: horizontal ? { x: pos, y: p.y } : { x: p.x, y: pos },
        to: horizontal ? { x: pos, y: y2 } : { x: x2, y: pos },
      });
      const cellWidth = Math.min(tickSpan - GAP, pos * 2, (width - pos) * 2);
      if (!horizontal && th > tickSpan) continue;
      append(
        scene,
        run(
          options,
          "tick",
          format(tick.value),
          horizontal
            ? {
                x: pos - cellWidth / 2,
                y: y2 + GAP,
                width: cellWidth,
                height: th,
              }
            : {
                x: contentLeft,
                y: pos - th / 2,
                width: p.x - contentLeft - GAP,
                height: th,
              },
          horizontal ? "center" : "right",
        ),
      );
    }
    const secondaryTicks = scene.secondaryTicks;
    if (secondaryTicks) {
      if (horizontal) {
        const span = p.width / Math.max(1, secondaryTicks.length - 1);
        for (const tick of secondaryTicks) {
          if (th > span) continue;
          const pos = tick.position;
          const cellWidth = Math.min(span - GAP, pos * 2, (width - pos) * 2);
          append(
            scene,
            run(
              options,
              "tick",
              secondaryFormat(tick.value),
              {
                x: pos - cellWidth / 2,
                y: p.y - GAP - th,
                width: cellWidth,
                height: th,
              },
              "center",
            ),
          );
        }
        scene.rules.push({
          kind: "axis",
          from: { x: p.x, y: p.y },
          to: { x: x2, y: p.y },
        });
      } else {
        const span = p.height / Math.max(1, secondaryTicks.length - 1);
        for (const tick of secondaryTicks) {
          if (th > span) continue;
          append(
            scene,
            run(
              options,
              "tick",
              secondaryFormat(tick.value),
              {
                x: x2 + GAP,
                y: tick.position - th / 2,
                width: width - PAD - (x2 + GAP),
                height: th,
              },
              "left",
            ),
          );
        }
        scene.rules.push({
          kind: "axis",
          from: { x: x2, y: p.y },
          to: { x: x2, y: y2 },
        });
      }
    }
    const xTicks = scene.xTicks;
    if (xTicks) {
      const xTickSpan = p.width / Math.max(1, xTicks.length - 1);
      for (const tick of xTicks) {
        const pos = tick.position;
        scene.rules.push({
          kind: "grid",
          from: { x: pos, y: p.y },
          to: { x: pos, y: y2 },
        });
        const cellWidth = Math.min(xTickSpan - GAP, pos * 2, (width - pos) * 2);
        append(
          scene,
          run(
            options,
            "tick",
            format(tick.value),
            {
              x: pos - cellWidth / 2,
              y: y2 + GAP,
              width: cellWidth,
              height: th,
            },
            "center",
          ),
        );
      }
    } else {
      const slot = (horizontal ? p.height : p.width) / scene.categories.length;
      for (const category of scene.categories) {
        if (!category.text) continue;
        if (horizontal && slot < ch) continue;
        append(
          scene,
          run(
            options,
            "category",
            category.text,
            horizontal
              ? {
                  x: contentLeft,
                  y: category.position - ch / 2,
                  width: p.x - contentLeft - GAP,
                  height: ch,
                }
              : {
                  x: category.position - slot / 2,
                  y: y2 + GAP,
                  width: slot - GAP,
                  height: ch,
                },
            horizontal ? "right" : "center",
          ),
        );
      }
    }
    appendDataLabels(scene, model, options, labelCode);
    return { kind: "scene", scene };
  } catch (error) {
    return unsupported(
      error instanceof Error ? error.message : "chart-layout-failed",
    );
  }
}
