/**
 * Deterministic delimiter glyph assembly.
 *
 * OpenType MATH describes tall delimiters as a top piece, zero or more
 * extenders and a bottom piece.  The Unicode bracket pieces below let us do
 * the same without a font's MATH table.  When a character has no assembly we
 * fall back to a single scaled glyph, which both Canvas and PDF can paint.
 */
export interface DelimiterPiece {
  text: string;
  /** Glyph baseline relative to the expression baseline; positive is down. */
  baseline: number;
  fontSize: number;
}

export interface DelimiterAssemblyOptions {
  /** Total height of the delimiter, in layout pixels. */
  height: number;
  /** Distance from the expression baseline to the top of the delimiter. */
  ascent: number;
  fontSize: number;
  /** Height of one extender piece as a ratio of font size. */
  step?: number;
}

interface Assembly {
  top: string;
  middle: string;
  bottom: string;
  extender: string;
}

const ASSEMBLIES: Record<string, Assembly> = {
  "(": { top: "⎛", middle: "⎜", bottom: "⎝", extender: "⎜" },
  ")": { top: "⎞", middle: "⎟", bottom: "⎠", extender: "⎟" },
  "[": { top: "⎡", middle: "⎢", bottom: "⎣", extender: "⎢" },
  "]": { top: "⎤", middle: "⎥", bottom: "⎦", extender: "⎥" },
  "{": { top: "⎧", middle: "⎨", bottom: "⎩", extender: "⎪" },
  "}": { top: "⎫", middle: "⎬", bottom: "⎭", extender: "⎪" },
  "|": { top: "│", middle: "│", bottom: "│", extender: "│" },
  "‖": { top: "‖", middle: "‖", bottom: "‖", extender: "‖" },
  "⌈": { top: "⌈", middle: "⎢", bottom: "⌊", extender: "⎢" },
  "⌉": { top: "⌉", middle: "⎥", bottom: "⌋", extender: "⎥" },
  "⌊": { top: "⎡", middle: "⎢", bottom: "⎣", extender: "⎢" },
  "⌋": { top: "⎤", middle: "⎥", bottom: "⎦", extender: "⎥" },
  "⟨": { top: "〈", middle: "│", bottom: "〈", extender: "│" },
  "⟩": { top: "〉", middle: "│", bottom: "〉", extender: "│" },
};

export function hasDelimiterAssembly(char: string): boolean {
  return char in ASSEMBLIES;
}

export function assembleVerticalDelimiter(
  char: string,
  options: DelimiterAssemblyOptions,
): DelimiterPiece[] | undefined {
  const assembly = ASSEMBLIES[char];
  const { height, ascent, fontSize } = options;
  if (!assembly || height <= fontSize * 1.05) return undefined;
  const step = Math.max(1, fontSize * (options.step ?? 0.62));
  const topBaseline = -ascent + fontSize * 0.78;
  const bottomBaseline = -ascent + height - fontSize * 0.12;
  const pieces: DelimiterPiece[] = [
    { text: assembly.top, baseline: topBaseline, fontSize },
  ];
  for (
    let y = topBaseline + step;
    y <= bottomBaseline - step * 0.4;
    y += step
  ) {
    pieces.push({ text: assembly.extender, baseline: y, fontSize });
  }
  pieces.push({ text: assembly.bottom, baseline: bottomBaseline, fontSize });
  return pieces;
}

/** Single-glyph fallback for characters without an assembly. */
export function stretchedDelimiterGlyph(
  char: string,
  height: number,
  fontSize: number,
): { text: string; fontSize: number } {
  const scale = Math.max(1, height / (fontSize * 1.15));
  return { text: char, fontSize: fontSize * scale };
}
