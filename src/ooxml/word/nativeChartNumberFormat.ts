/**
 * Bounded, locale-independent Excel-style number-format subset for chart tick
 * and data labels. Unsupported or malformed codes fall back to a stable
 * four-significant-digit rendering rather than throwing.
 */

const MAX_CODE_LENGTH = 128;

function general(value: number): string {
  if (Object.is(value, -0)) return "0";
  return String(Number(value.toPrecision(4)));
}

function splitSections(code: string): string[] {
  const sections: string[] = [];
  let current = "";
  let quoted = false;
  for (let index = 0; index < code.length; index += 1) {
    const char = code[index]!;
    if (quoted) {
      current += char;
      if (char === '"') quoted = false;
      continue;
    }
    if (char === "\\" && index + 1 < code.length) {
      current += char + code[index + 1]!;
      index += 1;
      continue;
    }
    if (char === '"') {
      quoted = true;
      current += char;
      continue;
    }
    if (char === ";") {
      sections.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  sections.push(current);
  return sections;
}

interface SectionTokens {
  pattern: string;
  prefix: string;
  suffix: string;
  percentCount: number;
}

interface FormatChar {
  char: string;
  literal: boolean;
}

/** Turn quoted text, escapes, colors/locales and spacing directives into literal text. */
function sectionTokens(section: string): SectionTokens | undefined {
  const chars: FormatChar[] = [];
  for (let index = 0; index < section.length; index += 1) {
    const char = section[index]!;
    if (char === '"') {
      let end = index + 1;
      while (end < section.length && section[end] !== '"') end += 1;
      if (end >= section.length) return undefined;
      for (const quoted of section.slice(index + 1, end)) {
        chars.push({ char: quoted, literal: true });
      }
      index = end;
      continue;
    }
    if (char === "\\" && index + 1 < section.length) {
      chars.push({ char: section[index + 1]!, literal: true });
      index += 1;
      continue;
    }
    if ((char === "_" || char === "*") && index + 1 < section.length) {
      index += 1;
      continue;
    }
    if (char === "[") {
      const end = section.indexOf("]", index + 1);
      if (end < 0) return undefined;
      index = end;
      continue;
    }
    chars.push({ char, literal: false });
  }
  const isPlaceholder = (item: FormatChar): boolean =>
    !item.literal &&
    (item.char === "0" || item.char === "#" || item.char === "?");
  let first = -1;
  let last = -1;
  for (let index = 0; index < chars.length; index += 1) {
    if (isPlaceholder(chars[index]!)) {
      if (first < 0) first = index;
      last = index;
    }
  }
  const percentCount = chars.filter(
    (item) => !item.literal && item.char === "%",
  ).length;
  const render = (items: FormatChar[]): string =>
    items.map((item) => item.char).join("");
  if (first < 0) {
    return {
      pattern: "",
      prefix: render(chars),
      suffix: "",
      percentCount,
    };
  }
  return {
    pattern: render(chars.slice(first, last + 1)),
    prefix: render(chars.slice(0, first)),
    suffix: render(chars.slice(last + 1)),
    percentCount,
  };
}

function formatSection(value: number, section: string): string | undefined {
  const tokens = sectionTokens(section);
  if (!tokens) return undefined;
  if (!tokens.pattern) return tokens.prefix || undefined;
  const pattern = tokens.pattern;
  const scaled = Math.abs(value) * 100 ** tokens.percentCount;
  if (!Number.isFinite(scaled)) return undefined;
  const scientificMatch = pattern.match(/([eE])([+-])([0#?]+)/);
  const mantissaPattern = scientificMatch
    ? pattern.slice(0, scientificMatch.index)
    : pattern;
  const decimalIndex = mantissaPattern.indexOf(".");
  const integerPattern =
    decimalIndex < 0 ? mantissaPattern : mantissaPattern.slice(0, decimalIndex);
  const fractionPattern =
    decimalIndex < 0 ? "" : mantissaPattern.slice(decimalIndex + 1);
  const grouping = integerPattern.includes(",");
  const decimals = (fractionPattern.match(/[0#?]/g) ?? []).length;
  if (decimals > 20) return undefined;
  const minDecimals = (fractionPattern.match(/0/g) ?? []).length;

  if (scientificMatch) {
    const exponentDigits = scientificMatch[3]!.length;
    const exponentSignKind = scientificMatch[2]!;
    const exponential = scaled.toExponential(decimals);
    const [mantissaRaw, exponentRaw] = exponential.split("e");
    if (!mantissaRaw || !exponentRaw) return undefined;
    let mantissa = mantissaRaw;
    if (decimals > minDecimals && mantissa.includes(".")) {
      const [whole, fraction] = mantissa.split(".");
      let trimmed = fraction!.replace(/0+$/, "");
      while (trimmed.length < minDecimals) trimmed += "0";
      mantissa = trimmed ? `${whole}.${trimmed}` : whole!;
    }
    const exponent = Number(exponentRaw);
    const exponentAbs = String(Math.abs(exponent)).padStart(
      exponentDigits,
      "0",
    );
    const exponentSign =
      exponent < 0 ? "-" : exponentSignKind === "+" ? "+" : "";
    return `${tokens.prefix}${mantissa}E${exponentSign}${exponentAbs}${tokens.suffix}`;
  }

  let fixed = scaled.toFixed(decimals);
  if (decimals > minDecimals) {
    const [whole, fraction] = fixed.split(".");
    if (fraction) {
      let trimmed = fraction.replace(/0+$/, "");
      while (trimmed.length < minDecimals) trimmed += "0";
      fixed = trimmed ? `${whole}.${trimmed}` : whole!;
    }
  }
  let [whole, fraction] = fixed.split(".");
  if (grouping) {
    whole = whole!.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }
  const rendered = fraction !== undefined ? `${whole}.${fraction}` : whole!;
  return `${tokens.prefix}${rendered}${tokens.suffix}`;
}

export function formatChartNumber(value: number, code?: string): string {
  if (!Number.isFinite(value)) return "";
  if (!code || !code.trim() || /^general$/i.test(code.trim())) {
    return general(value);
  }
  if (code.length > MAX_CODE_LENGTH) return general(value);
  const sections = splitSections(code.trim());
  let section: string;
  let negativeSign = "";
  if (value > 0) {
    section = sections[0]!;
  } else if (value < 0) {
    if (sections[1] !== undefined) {
      section = sections[1];
    } else {
      section = sections[0]!;
      negativeSign = "-";
    }
  } else if (sections[2] !== undefined) {
    section = sections[2];
  } else {
    section = sections[0]!;
  }
  const result = formatSection(Math.abs(value), section);
  if (result === undefined) return general(value);
  return `${negativeSign}${result}`;
}

export { MAX_CODE_LENGTH as MAX_CHART_FORMAT_CODE_LENGTH };

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const MAX_DATE_SERIAL = 2958465; // 9999-12-31

/** True for a date/time code (a y/m/d token outside quotes and brackets). */
export function isDateFormatCode(code: string | undefined): boolean {
  if (!code || code.length > MAX_CODE_LENGTH) return false;
  const stripped = code
    .replace(/"[^"]*"/g, "")
    .replace(/\[[^\]]*\]/g, "")
    .replace(/\\./g, "");
  return /[ymd]/i.test(stripped) && !/[#0?]/.test(stripped);
}

/**
 * Format an Excel 1900-system date serial with a date code. Month names are
 * English and locale independent. Unsupported tokens (time, AM/PM) and
 * out-of-range serials return undefined so callers can fall back.
 */
export function formatChartDate(
  serial: number,
  code: string,
): string | undefined {
  if (!Number.isFinite(serial) || serial < 1 || serial > MAX_DATE_SERIAL)
    return undefined;
  if (!isDateFormatCode(code) || /[hsAP]/.test(code.replace(/"[^"]*"/g, "")))
    return undefined;
  // Serial 60 is the fictitious 1900-02-29; serials below it are one day off.
  const days = Math.floor(serial);
  const date = new Date(Date.UTC(1899, 11, 30 + (days < 60 ? days + 1 : days)));
  if (Number.isNaN(date.getTime())) return undefined;
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth();
  const d = date.getUTCDate();
  let out = "";
  for (let i = 0; i < code.length;) {
    const ch = code[i]!;
    if (ch === '"') {
      const end = code.indexOf('"', i + 1);
      const stop = end < 0 ? code.length : end;
      out += code.slice(i + 1, stop);
      i = stop + 1;
      continue;
    }
    if (ch === "\\" && i + 1 < code.length) {
      out += code[i + 1]!;
      i += 2;
      continue;
    }
    const lower = ch.toLowerCase();
    if (lower === "y" || lower === "m" || lower === "d") {
      let run = 1;
      while (code[i + run]?.toLowerCase() === lower) run += 1;
      i += run;
      if (lower === "y") {
        out +=
          run >= 3
            ? String(y).padStart(4, "0")
            : String(y % 100).padStart(2, "0");
      } else if (lower === "m") {
        out +=
          run === 1
            ? String(m + 1)
            : run === 2
              ? String(m + 1).padStart(2, "0")
              : run === 3
                ? MONTHS[m]!.slice(0, 3)
                : MONTHS[m]!;
      } else {
        out += run === 1 ? String(d) : String(d).padStart(2, "0");
      }
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}
