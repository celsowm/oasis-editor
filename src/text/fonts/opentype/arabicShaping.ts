/**
 * Arabic joining analysis for OpenType contextual forms.
 *
 * Determines whether each Arabic letter takes isolated, initial, medial or
 * final shape from neighboring joining types, with transparent marks skipped
 * and ZWJ/ZWNJ honored.
 */

export type ArabicJoiningType = "D" | "R" | "L" | "U" | "T" | "C";

export type ArabicForm = "isol" | "init" | "medi" | "fina";

const RIGHT_JOINING = new Set<number>([
  0x0622, 0x0623, 0x0624, 0x0625, 0x0627, 0x0629, 0x062f, 0x0630, 0x0631,
  0x0632, 0x0648, 0x0671, 0x0672, 0x0673, 0x0675, 0x0676, 0x0677, 0x0688,
  0x0689, 0x068a, 0x068b, 0x068c, 0x068d, 0x068e, 0x068f, 0x0690, 0x0691,
  0x0692, 0x0693, 0x0694, 0x0695, 0x0696, 0x0697, 0x0698, 0x06c0, 0x06c3,
  0x06c4, 0x06c5, 0x06c6, 0x06c7, 0x06c8, 0x06c9, 0x06ca, 0x06cb, 0x06cd,
  0x06cf, 0x06d2, 0x06d3, 0x06d5,
]);

const NON_JOINING = new Set<number>([
  0x0621, 0x060c, 0x061b, 0x061f, 0x066a, 0x066b, 0x066c, 0x066d, 0x06d4,
]);

const LEFT_JOINING = new Set<number>();

export function isArabicShapingChar(char: string): boolean {
  const cp = char.codePointAt(0) ?? 0;
  return (
    (cp >= 0x0600 && cp <= 0x06ff) ||
    (cp >= 0x0750 && cp <= 0x077f) ||
    (cp >= 0x08a0 && cp <= 0x08ff) ||
    (cp >= 0xfb50 && cp <= 0xfdff) ||
    (cp >= 0xfe70 && cp <= 0xfeff)
  );
}

function isArabicLetterRange(cp: number): boolean {
  return (
    (cp >= 0x0620 && cp <= 0x064a) ||
    (cp >= 0x066e && cp <= 0x06d3) ||
    (cp >= 0x06ee && cp <= 0x06ef) ||
    (cp >= 0x06fa && cp <= 0x06ff) ||
    (cp >= 0x0750 && cp <= 0x077f) ||
    (cp >= 0x08a0 && cp <= 0x08ff)
  );
}

function isTransparentMark(cp: number): boolean {
  return (
    (cp >= 0x0610 && cp <= 0x061a) ||
    (cp >= 0x064b && cp <= 0x065f) ||
    cp === 0x0670 ||
    (cp >= 0x06d6 && cp <= 0x06ed) ||
    (cp >= 0x08d3 && cp <= 0x08ff) ||
    cp === 0x200d
  );
}

export function arabicJoiningType(char: string): ArabicJoiningType {
  const cp = char.codePointAt(0) ?? 0;
  if (char === "\u200d") return "C";
  if (char === "\u200c") return "U";
  if (isTransparentMark(cp)) return "T";
  if (cp === 0x0640) return "C";
  if (NON_JOINING.has(cp)) return "U";
  if (cp >= 0x0660 && cp <= 0x0669) return "U";
  if (cp >= 0x06f0 && cp <= 0x06f9) return "U";
  if (cp >= 0xfb50 && cp <= 0xfdff) return "D";
  if (cp >= 0xfe70 && cp <= 0xfeff) return "D";
  if (RIGHT_JOINING.has(cp)) return "R";
  if (LEFT_JOINING.has(cp)) return "L";
  if (isArabicLetterRange(cp)) return "D";
  return "U";
}

function canJoinPrevious(type: ArabicJoiningType): boolean {
  return type === "D" || type === "R" || type === "C";
}

function canJoinNext(type: ArabicJoiningType): boolean {
  return type === "D" || type === "L" || type === "C";
}

/**
 * Resolve contextual forms for each character. Non-Arabic or non-joining
 * characters return `undefined`.
 */
export function arabicFormsForText(
  chars: readonly string[],
): Array<ArabicForm | undefined> {
  const types = chars.map(arabicJoiningType);
  const forms: Array<ArabicForm | undefined> = chars.map(() => undefined);
  for (let index = 0; index < chars.length; index += 1) {
    const type = types[index]!;
    if (type !== "D" && type !== "R" && type !== "L") continue;
    let previous = index - 1;
    while (previous >= 0 && types[previous] === "T") previous -= 1;
    let next = index + 1;
    while (next < chars.length && types[next] === "T") next += 1;
    const joinsPrevious =
      previous >= 0 && canJoinNext(types[previous]!) && canJoinPrevious(type);
    const joinsNext =
      next < chars.length && canJoinNext(type) && canJoinPrevious(types[next]!);
    forms[index] =
      joinsPrevious && joinsNext
        ? "medi"
        : joinsPrevious
          ? "fina"
          : joinsNext
            ? "init"
            : "isol";
  }
  return forms;
}
