import type { EditorImageFloatingLayout } from "@/core/model.js";

export interface FloatingObjectRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ExclusionPolygonPoint {
  x: number;
  y: number;
}

export interface FloatingExclusionRect extends FloatingObjectRect {
  wrap: NonNullable<EditorImageFloatingLayout["wrap"]>;
  /** Which side(s) of the wrapped object text may flow on. */
  wrapText?: NonNullable<EditorImageFloatingLayout["wrapText"]>;
  sourceRunId: string;
  /** Absolute-layout-coordinate tight/through contour. */
  polygon?: ExclusionPolygonPoint[];
}
