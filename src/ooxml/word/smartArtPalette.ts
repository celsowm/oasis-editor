import type { SmartArtPalette } from "./smartArtTypes.js";

export interface SmartArtPaint {
  fill: string;
  stroke: string;
  text: string;
}

export const SMARTART_PALETTES = {
  blue: { fill: "#4472c4", stroke: "#264478", text: "#ffffff" },
  teal: { fill: "#087e83", stroke: "#075457", text: "#ffffff" },
  green: { fill: "#387240", stroke: "#224b29", text: "#ffffff" },
  purple: { fill: "#7855a0", stroke: "#50376d", text: "#ffffff" },
  rust: { fill: "#a34826", stroke: "#713019", text: "#ffffff" },
  slate: { fill: "#475569", stroke: "#293548", text: "#ffffff" },
} as const satisfies Record<SmartArtPalette, SmartArtPaint>;

export const SMARTART_PAINT = SMARTART_PALETTES.blue;

export function isSmartArtPalette(value: unknown): value is SmartArtPalette {
  return typeof value === "string" && Object.hasOwn(SMARTART_PALETTES, value);
}

export function smartArtPaint(palette?: SmartArtPalette): SmartArtPaint {
  return SMARTART_PALETTES[palette ?? "blue"];
}
