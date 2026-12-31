/**
 * Lightweight Unicode bidi support for editor layout.
 *
 * Classifies RTL scripts, resolves embedding levels for common mixed
 * right-to-left/Latin/number paragraphs, applies UAX #9 rule L2 visual
 * reordering, and mirrors paired brackets at odd levels.
 */

const LETTER_RE = /\p{L}/u;
const MARK_RE = /\p{M}/u;
const NUMBER_RE = /\p{Nd}/u;

/** Right-to-left script letters, presentation forms and combining marks. */
export function isRtlScriptChar(char: string): boolean {
  const cp = char.codePointAt(0) ?? 0;
  return (
    (cp >= 0x0590 && cp <= 0x08ff) ||
    (cp >= 0xfb1d && cp <= 0xfdff) ||
    (cp >= 0xfe70 && cp <= 0xfeff) ||
    (cp >= 0x10800 && cp <= 0x10fff) ||
    (cp >= 0x1e800 && cp <= 0x1efff)
  );
}

export function isBidiCombiningMark(char: string): boolean {
  return (
    MARK_RE.test(char) ||
    char === "\u200c" ||
    char === "\u200d" ||
    char === "\u200e" ||
    char === "\u200f"
  );
}

function isLetter(char: string): boolean {
  return LETTER_RE.test(char);
}

function isNumber(char: string): boolean {
  return NUMBER_RE.test(char);
}

export interface BidiInputChar {
  char: string;
  /** Explicit run direction (`w:rtl`) hints letters to right-to-left. */
  rtl?: boolean;
}

/**
 * Resolve bidi levels for an array of code-point characters. The returned
 * array has one level per input character.
 */
export function resolveBidiLevels(
  chars: readonly BidiInputChar[],
  baseRtl: boolean,
): number[] {
  const baseLevel = baseRtl ? 1 : 0;
  const ltrLevel = baseRtl ? 2 : 0;
  const numberLevel = baseRtl ? 2 : 0;
  const hasBidi =
    baseRtl ||
    chars.some(
      (entry) =>
        isRtlScriptChar(entry.char) ||
        (entry.rtl === true && isLetter(entry.char)),
    );
  if (!hasBidi) return chars.map(() => 0);

  const dirs: Array<"L" | "R" | null> = [];
  const levels: number[] = new Array(chars.length).fill(baseLevel);
  for (let index = 0; index < chars.length; index += 1) {
    const { char, rtl } = chars[index]!;
    if (isBidiCombiningMark(char)) {
      levels[index] = index > 0 ? levels[index - 1]! : baseLevel;
      dirs[index] = null;
      continue;
    }
    if (isNumber(char)) {
      levels[index] = numberLevel;
      dirs[index] = "L";
      continue;
    }
    if (isRtlScriptChar(char) || (rtl === true && isLetter(char))) {
      levels[index] = 1;
      dirs[index] = "R";
      continue;
    }
    if (isLetter(char)) {
      levels[index] = ltrLevel;
      dirs[index] = "L";
      continue;
    }
    dirs[index] = null;
  }

  for (let index = 0; index < chars.length; index += 1) {
    if (dirs[index] !== null) continue;
    if (isBidiCombiningMark(chars[index]!.char)) continue;
    let previous: "L" | "R" | null = null;
    for (let left = index - 1; left >= 0; left -= 1) {
      if (dirs[left] !== null) {
        previous = dirs[left];
        break;
      }
    }
    let next: "L" | "R" | null = null;
    for (let right = index + 1; right < chars.length; right += 1) {
      if (dirs[right] !== null) {
        next = dirs[right];
        break;
      }
    }
    if (previous !== null && previous === next) {
      levels[index] = previous === "R" ? 1 : ltrLevel;
    } else {
      levels[index] = baseLevel;
    }
  }
  return levels;
}

/** UAX #9 rule L2: visual order (left to right) for items with these levels. */
export function bidiVisualOrder(levels: readonly number[]): number[] {
  const order = levels.map((_, index) => index);
  const odd = levels.filter((level) => level % 2 === 1);
  if (odd.length === 0) return order;
  const minOdd = Math.min(...odd);
  const max = Math.max(...levels);
  for (let level = max; level >= minOdd; level -= 1) {
    let index = 0;
    while (index < order.length) {
      if (levels[order[index]!]! >= level) {
        let end = index;
        while (end < order.length && levels[order[end]!]! >= level) {
          end += 1;
        }
        const run = order.slice(index, end).reverse();
        for (let offset = 0; offset < run.length; offset += 1) {
          order[index + offset] = run[offset]!;
        }
        index = end;
      } else {
        index += 1;
      }
    }
  }
  return order;
}

const MIRRORED_BRACKETS: Record<string, string> = {
  "(": ")",
  ")": "(",
  "[": "]",
  "]": "[",
  "{": "}",
  "}": "{",
  "<": ">",
  ">": "<",
  "«": "»",
  "»": "«",
  "‹": "›",
  "›": "‹",
};

export function mirrorBidiChar(char: string, level: number): string {
  if (level % 2 === 0) return char;
  return MIRRORED_BRACKETS[char] ?? char;
}
