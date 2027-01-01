import type {
  EditorHorizontalRuleRunData,
  EditorLayoutLine,
} from "@/core/model.js";

export interface HorizontalRuleRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Resolve the painted box of a VML horizontal rule. The rule starts at its
 * inline slot and takes the rest of the line: `widthPercent` of that room, or
 * its own width when the percentage is 0. `align` seats a shorter rule inside
 * the room. Shared by canvas and PDF so both paint the same geometry.
 */
export function resolveHorizontalRuleRect(options: {
  rule: EditorHorizontalRuleRunData;
  line: EditorLayoutLine;
  slotLeft: number;
  originX: number;
  originY: number;
}): HorizontalRuleRect {
  const { rule, line, slotLeft, originX, originY } = options;
  const lineStart = line.slots[0]?.left ?? slotLeft;
  const lineWidth = Math.max(0, line.availableWidth ?? 0);
  const start = originX + slotLeft;
  const room = Math.max(0, originX + lineStart + lineWidth - start);
  const width =
    rule.widthPercent > 0
      ? room * (Math.min(100, rule.widthPercent) / 100)
      : Math.min(Math.max(0, rule.width), room);
  const left =
    rule.align === "center"
      ? start + (room - width) / 2
      : rule.align === "right"
        ? start + room - width
        : start;
  const height = Math.max(1, rule.height);
  const top = originY + line.top + Math.max(0, line.height - height);
  return { left, top, width: Math.max(0, width), height };
}
