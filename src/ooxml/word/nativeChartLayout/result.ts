import type { ChartLayoutResult } from "./types.js";

export function unsupported(reason: string): ChartLayoutResult {
  return { kind: "unsupported", reason };
}
