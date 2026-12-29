/** Helpers for document regional symbols (`w:decimalSymbol` and
 * `w:listSeparator`). Only single-character, non-alphanumeric symbols are
 * applied to evaluation; anything else leaves the editor defaults in place. */
export interface RegionalNumberSymbols {
  decimalSymbol?: string;
  listSeparator?: string;
}

export interface ResolvedRegionalSymbols {
  decimalSymbol: string;
  listSeparator: string;
}

/** Returns a usable single-character separator, or undefined. */
export function normalizeRegionalSymbol(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const chars = Array.from(value);
  if (chars.length !== 1) return undefined;
  const ch = chars[0]!;
  if (/[\p{L}\p{N}_\s()+\-*/%^=<>]/u.test(ch)) return undefined;
  return ch;
}

/** Resolve the decimal and function-argument symbols used by formula fields. */
export function resolveRegionalSymbols(
  regional?: RegionalNumberSymbols,
): ResolvedRegionalSymbols {
  const decimal = normalizeRegionalSymbol(regional?.decimalSymbol);
  let list = normalizeRegionalSymbol(regional?.listSeparator);
  const decimalSymbol = decimal ?? ".";
  if (!list || list === decimalSymbol) {
    list = decimalSymbol === "," ? ";" : ",";
  }
  return { decimalSymbol, listSeparator: list };
}

/** Format a JavaScript number using the configured decimal symbol. */
export function formatDecimalText(
  value: number,
  decimalSymbol?: string,
): string {
  const text = String(value);
  const symbol = normalizeRegionalSymbol(decimalSymbol);
  const dot = text.indexOf(".");
  if (!symbol || symbol === "." || dot < 0) return text;
  return `${text.slice(0, dot)}${symbol}${text.slice(dot + 1)}`;
}

/** Convert text with the configured decimal symbol into a dot-decimal number. */
export function parseDecimalText(
  value: string,
  decimalSymbol?: string,
): number | undefined {
  const symbol = normalizeRegionalSymbol(decimalSymbol);
  let normalized = value;
  if (symbol && symbol !== ".") {
    if (value.includes(".")) return undefined;
    normalized = value.split(symbol).join(".");
  }
  if (!/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(normalized)) return undefined;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : undefined;
}
