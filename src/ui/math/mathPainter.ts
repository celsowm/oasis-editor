import type { EditorMathExpression, EditorMathNode } from "@/core/model.js";
import { serializeLinearMath } from "@/core/math/linear.js";
import { layoutMathExpression } from "@/core/math/mathLayout.js";

export function mathDisplayText(expression: EditorMathExpression): string {
  return serializeLinearMath(expression) || "□";
}

export interface MathMeasure {
  width: number;
  height: number;
}

export function measureMathExpression(
  expression: EditorMathExpression,
  fontSize: number,
): MathMeasure {
  const layout = layoutMathExpression(expression, { fontSize });
  return { width: layout.width, height: layout.height };
}

/** Canvas backend for the shared, pure MathLayout op tree. */
export function drawMathExpression(
  ctx: CanvasRenderingContext2D,
  expression: EditorMathExpression,
  x: number,
  baseline: number,
  fontSize: number,
  color: string,
): void {
  const layout = layoutMathExpression(expression, { fontSize });
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  for (const op of layout.ops) {
    if (op.kind === "glyph") {
      const style = op.style;
      ctx.fillStyle = style?.color ?? color;
      const family = style?.fontFamily
        ? `"${style.fontFamily}", "Cambria Math", "Times New Roman", serif`
        : '"Cambria Math", "Times New Roman", serif';
      ctx.font =
        `${style?.italic ? "italic " : ""}${style?.bold ? "bold " : ""}` +
        `${op.fontSize}px ${family}`;
      ctx.fillText(op.text, x + op.x, baseline + op.baseline);
      continue;
    }
    ctx.lineWidth = op.thickness;
    ctx.beginPath();
    if (op.kind === "line") {
      ctx.moveTo(x + op.x1, baseline + op.y1);
      ctx.lineTo(x + op.x2, baseline + op.y2);
    } else {
      ctx.moveTo(x + op.x1, baseline + op.y);
      ctx.lineTo(x + op.x2, baseline + op.y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

export function mathNodeText(node: EditorMathNode): string {
  return node.kind === "text"
    ? node.value
    : node.kind === "raw"
      ? (node.fallbackText ?? "□")
      : mathDisplayText({ version: 1, children: [node] });
}
