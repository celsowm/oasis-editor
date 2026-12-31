import {
  normalizeRegionalSymbol,
  resolveRegionalSymbols,
  type RegionalNumberSymbols,
} from "@/core/format/regionalFormat.js";

/** Bounded arithmetic evaluator for `= (Formula)` fields. Hand-written
 * recursive descent: no eval, no Function, no cell references, no table
 * access, and a hard limit on tokens, nesting and numeric magnitude. */
export type FormulaValue = number | boolean;
type EvalValue = FormulaValue | number[];
export interface FormulaContext extends RegionalNumberSymbols {
  variables?: Readonly<Record<string, string>>;
  record?: Readonly<Record<string, string>>;
  /** Table cell text keyed by A1-style reference (for example `A1`). */
  cells?: Readonly<Record<string, string>>;
  /** Precomputed directional ranges (`ABOVE`, `BELOW`, `LEFT`, `RIGHT`). */
  directionValues?: Partial<
    Record<"ABOVE" | "BELOW" | "LEFT" | "RIGHT", number[]>
  >;
}
type Token = {
  kind: "number" | "identifier" | "operator" | "paren" | "comma";
  value: string;
};
const maxTokens = 256;
const maxDepth = 32;

function tokenize(raw: string, context: FormulaContext): Token[] | undefined {
  const symbols = resolveRegionalSymbols(context);
  const decimalSymbol = symbols.decimalSymbol;
  const listSymbol = symbols.listSeparator;
  const configuredDecimal = normalizeRegionalSymbol(context.decimalSymbol);
  const explicitList = normalizeRegionalSymbol(context.listSeparator);
  const acceptsList = (ch: string): boolean =>
    explicitList !== undefined
      ? ch === listSymbol
      : configuredDecimal !== undefined
        ? ch === listSymbol
        : ch === "," || ch === ";";
  const tokens: Token[] = [];
  let i = 0;
  while (i < raw.length) {
    const ch = raw[i]!;
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (tokens.length >= maxTokens) return undefined;
    if (/[0-9]/.test(ch) || (decimalSymbol !== "." && ch === decimalSymbol)) {
      let j = i;
      while (
        j < raw.length &&
        (/[0-9]/.test(raw[j]!) || raw[j] === decimalSymbol)
      )
        j++;
      const value = raw.slice(i, j);
      const canonical =
        decimalSymbol === "." ? value : value.split(decimalSymbol).join(".");
      if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(canonical)) return undefined;
      tokens.push({ kind: "number", value: canonical });
      i = j;
      continue;
    }
    if (/[\p{L}_]/u.test(ch)) {
      let j = i;
      while (j < raw.length && /[\p{L}\p{N}_.:]/u.test(raw[j]!)) j++;
      tokens.push({ kind: "identifier", value: raw.slice(i, j) });
      i = j;
      continue;
    }
    if ("()".includes(ch)) {
      tokens.push({ kind: "paren", value: ch });
      i++;
      continue;
    }
    if (acceptsList(ch)) {
      tokens.push({ kind: "comma", value: ch });
      i++;
      continue;
    }
    const two = raw.slice(i, i + 2);
    if (["<=", ">=", "<>"].includes(two)) {
      tokens.push({ kind: "operator", value: two });
      i += 2;
      continue;
    }
    if (["+", "-", "*", "/", "%", "^", "=", "<", ">"].includes(ch)) {
      tokens.push({ kind: "operator", value: ch });
      i++;
      continue;
    }
    return undefined;
  }
  return tokens.length ? tokens : undefined;
}

const functions: Readonly<Record<string, number>> = {
  ABS: 1,
  INT: 1,
  ROUND: 2,
  SIGN: 1,
  MOD: 2,
  MIN: -1,
  MAX: -1,
  SUM: -1,
  PRODUCT: -1,
  AVERAGE: -1,
  COUNT: -1,
  AND: -1,
  OR: -1,
  NOT: 1,
  TRUE: 0,
  FALSE: 0,
  DEFINED: 1,
};
const finite = (value: EvalValue | undefined): value is number =>
  typeof value === "number" &&
  Number.isFinite(value) &&
  Math.abs(value) <= 1e12;

/** Evaluate a bounded Word formula; undefined means "preserve cached result". */
export function evaluateFormula(
  raw: string,
  context: FormulaContext = {},
  depth = 0,
): FormulaValue | undefined {
  if (depth > maxDepth || typeof raw !== "string") return undefined;
  const tokens = tokenize(raw, context);
  if (!tokens) return undefined;
  let position = 0;
  const peek = (): Token | undefined => tokens[position];
  const take = (): Token | undefined => tokens[position++];
  const parseCellValue = (
    raw: string | undefined,
  ): FormulaValue | undefined => {
    if (raw === undefined) return undefined;
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    if (/^(?:true)$/i.test(trimmed)) return true;
    if (/^(?:false)$/i.test(trimmed)) return false;
    const symbols = resolveRegionalSymbols(context);
    const decimal = symbols.decimalSymbol;
    const normalized = trimmed.replace(/\s+/g, "");
    const pattern =
      decimal === "."
        ? /^-?\d+(?:\.\d+)?$/
        : new RegExp(
            `^-?\\d+(?:${decimal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\d+)?$`,
          );
    if (!pattern.test(normalized)) return undefined;
    const canonical =
      decimal === "." ? normalized : normalized.split(decimal).join(".");
    const value = Number(canonical);
    return finite(value) ? value : undefined;
  };
  const parseRange = (name: string): number[] | undefined => {
    const match = /^([A-Za-z]{1,3})([1-9]\d*):([A-Za-z]{1,3})([1-9]\d*)$/.exec(
      name,
    );
    if (!match || !context.cells) return undefined;
    const columnIndex = (letters: string): number => {
      let result = 0;
      for (const char of letters.toUpperCase())
        result = result * 26 + (char.charCodeAt(0) - 64);
      return result;
    };
    const c1 = columnIndex(match[1]!);
    const c2 = columnIndex(match[3]!);
    const r1 = Number(match[2]);
    const r2 = Number(match[4]);
    const [minC, maxC] = c1 <= c2 ? [c1, c2] : [c2, c1];
    const [minR, maxR] = r1 <= r2 ? [r1, r2] : [r2, r1];
    if ((maxC - minC + 1) * (maxR - minR + 1) > 10_000) return undefined;
    const cells = context.cells;
    const toLetters = (index: number): string => {
      let value = index;
      let out = "";
      while (value > 0) {
        const rem = (value - 1) % 26;
        out = String.fromCharCode(65 + rem) + out;
        value = Math.floor((value - 1) / 26);
      }
      return out;
    };
    const result: number[] = [];
    for (let row = minR; row <= maxR; row += 1) {
      for (let column = minC; column <= maxC; column += 1) {
        const parsed = parseCellValue(cells[`${toLetters(column)}${row}`]);
        if (typeof parsed === "number") result.push(parsed);
      }
    }
    return result;
  };
  const resolve = (name: string): EvalValue | undefined => {
    const upper = name.toUpperCase();
    const directional =
      context.directionValues?.[upper as "ABOVE" | "BELOW" | "LEFT" | "RIGHT"];
    if (directional) return [...directional];
    if (context.cells) {
      if (/^[A-Za-z]{1,3}[1-9]\d*$/.test(name)) {
        const parsed = parseCellValue(context.cells[upper]);
        if (parsed !== undefined) return parsed;
      }
      const range = parseRange(name);
      if (range !== undefined) return range;
    }
    const key = name.toLowerCase();
    const value =
      context.variables?.[key] ??
      context.variables?.[name] ??
      context.record?.[name];
    if (value === undefined) return undefined;
    if (value === "TRUE" || value === "true") return true;
    if (value === "FALSE" || value === "false") return false;
    return finite(Number(value)) ? Number(value) : undefined;
  };
  const number = (value: EvalValue | undefined): number | undefined =>
    typeof value === "boolean"
      ? value
        ? 1
        : 0
      : finite(value)
        ? value
        : undefined;

  const primary = (): EvalValue | undefined => {
    const token = take();
    if (!token) return undefined;
    if (token.kind === "number") return Number(token.value);
    if (token.kind === "paren") {
      const value = comparison();
      return peek()?.kind === "paren" && peek()?.value === ")"
        ? (take(), value)
        : undefined;
    }
    if (token.kind !== "identifier") return undefined;
    const name = token.value.toUpperCase();
    if (peek()?.kind !== "paren" || peek()?.value !== "(")
      return resolve(token.value);
    if (!(name in functions)) return undefined;
    take();
    const firstArgRaw = peek()?.value;
    const args: EvalValue[] = [];
    if (peek()?.value === ")") take();
    else {
      for (;;) {
        const nextToken = peek();
        const following = tokens[position + 1];
        let arg: EvalValue | undefined;
        if (
          nextToken?.kind === "identifier" &&
          !(following?.kind === "paren" && following.value === "(")
        ) {
          const resolved = resolve(nextToken.value);
          if (Array.isArray(resolved)) {
            take();
            arg = resolved;
          }
        }
        if (arg === undefined) arg = comparison();
        if (arg === undefined) return undefined;
        args.push(arg);
        const next = peek();
        if (next?.kind === "comma") {
          take();
          continue;
        }
        if (next?.kind === "paren" && next.value === ")") {
          take();
          break;
        }
        return undefined;
      }
    }
    const arity = functions[name]!;
    if (arity >= 0 && args.length !== arity) return undefined;
    const scalarArgs = args.map(number);
    const flatArgs = (): number[] | undefined => {
      const result: number[] = [];
      for (const arg of args) {
        if (Array.isArray(arg)) {
          result.push(...arg);
          continue;
        }
        const value = number(arg);
        if (value === undefined) return undefined;
        result.push(value);
      }
      return result;
    };
    switch (name) {
      case "TRUE":
        return true;
      case "FALSE":
        return false;
      case "DEFINED": {
        const name = firstArgRaw ?? "";
        return (
          context.variables?.[name.toLowerCase()] !== undefined ||
          context.variables?.[name] !== undefined ||
          context.record?.[name] !== undefined
        );
      }
      case "NOT":
        return scalarArgs[0] === undefined ? undefined : !scalarArgs[0];
      case "AND": {
        const values = flatArgs();
        return values === undefined ? undefined : values.every((v) => !!v);
      }
      case "OR": {
        const values = flatArgs();
        return values === undefined ? undefined : values.some((v) => !!v);
      }
      case "ABS":
        return scalarArgs[0] === undefined
          ? undefined
          : Math.abs(scalarArgs[0]);
      case "INT":
        return scalarArgs[0] === undefined
          ? undefined
          : Math.trunc(scalarArgs[0]);
      case "SIGN":
        return scalarArgs[0] === undefined
          ? undefined
          : Math.sign(scalarArgs[0]);
      case "MOD":
        return scalarArgs[0] === undefined || scalarArgs[1] === undefined
          ? undefined
          : scalarArgs[0] % scalarArgs[1];
      case "ROUND": {
        if (scalarArgs[0] === undefined) return undefined;
        const digits = scalarArgs[1] ?? 0;
        if (!Number.isSafeInteger(digits) || digits < 0 || digits > 10)
          return undefined;
        const factor = 10 ** digits;
        return Math.round(scalarArgs[0] * factor) / factor;
      }
      case "MIN": {
        const values = flatArgs();
        return values === undefined || values.length === 0
          ? undefined
          : Math.min(...values);
      }
      case "MAX": {
        const values = flatArgs();
        return values === undefined || values.length === 0
          ? undefined
          : Math.max(...values);
      }
      case "SUM": {
        const values = flatArgs();
        return values === undefined
          ? undefined
          : values.reduce((a, b) => a + b, 0);
      }
      case "PRODUCT": {
        const values = flatArgs();
        return values === undefined
          ? undefined
          : values.reduce((a, b) => a * b, 1);
      }
      case "AVERAGE": {
        const values = flatArgs();
        return values === undefined || values.length === 0
          ? undefined
          : values.reduce((a, b) => a + b, 0) / values.length;
      }
      case "COUNT": {
        const values = flatArgs();
        return values === undefined ? undefined : values.length;
      }
      default:
        return undefined;
    }
  };
  const unary = (): EvalValue | undefined => {
    const token = peek();
    if (
      token?.kind === "operator" &&
      (token.value === "+" || token.value === "-")
    ) {
      take();
      const value = number(unary());
      return value === undefined
        ? undefined
        : token.value === "-"
          ? -value
          : value;
    }
    return primary();
  };
  const power = (): EvalValue | undefined => {
    const left = number(unary());
    if (left === undefined) return undefined;
    if (peek()?.kind === "operator" && peek()?.value === "^") {
      take();
      const right = number(unary());
      if (
        right === undefined ||
        !Number.isSafeInteger(right) ||
        Math.abs(right) > 64
      )
        return undefined;
      return left ** right;
    }
    return left;
  };
  const product = (): EvalValue | undefined => {
    let left = number(power());
    if (left === undefined) return undefined;
    for (;;) {
      const op = peek();
      if (op?.kind !== "operator" || !["*", "/", "%"].includes(op.value)) break;
      take();
      const right = number(power());
      if (right === undefined) return undefined;
      left =
        op.value === "*"
          ? left * right
          : op.value === "/"
            ? right === 0
              ? undefined
              : left / right
            : left % right;
      if (left === undefined || !finite(left)) return undefined;
    }
    return left;
  };
  const additive = (): EvalValue | undefined => {
    let left = number(product());
    if (left === undefined) return undefined;
    for (;;) {
      const op = peek();
      if (op?.kind !== "operator" || !["+", "-"].includes(op.value)) break;
      take();
      const right = number(product());
      if (right === undefined) return undefined;
      left = op.value === "+" ? left + right : left - right;
      if (!finite(left)) return undefined;
    }
    return left;
  };
  const comparison = (): EvalValue | undefined => {
    let left = additive();
    if (left === undefined) return undefined;
    for (;;) {
      const op = peek();
      if (!op) break;
      if (
        op.kind === "identifier" &&
        ["AND", "OR"].includes(op.value.toUpperCase())
      ) {
        take();
        const right = additive();
        if (right === undefined) return undefined;
        left =
          op.value.toUpperCase() === "AND"
            ? !!number(left) && !!number(right)
            : !!number(left) || !!number(right);
        continue;
      }
      if (
        op.kind !== "operator" ||
        !["=", "<>", "<", "<=", ">", ">="].includes(op.value)
      )
        break;
      take();
      const right = additive();
      if (right === undefined) return undefined;
      switch (op.value) {
        case "=":
          left = left === right;
          break;
        case "<>":
          left = left !== right;
          break;
        case "<":
          left = number(left)! < number(right)!;
          break;
        case "<=":
          left = number(left)! <= number(right)!;
          break;
        case ">":
          left = number(left)! > number(right)!;
          break;
        case ">=":
          left = number(left)! >= number(right)!;
          break;
        default:
          return undefined;
      }
    }
    return left;
  };
  const result = comparison();
  return position === tokens.length && !Array.isArray(result)
    ? result
    : undefined;
}
