import { hasControlChars } from "@/core/controlChars.js";
import type { EditorParagraphNode, PageNumberFormat } from "@/core/model.js";
import {
  formatPageNumber,
  pageNumberFormatFromSwitch,
} from "@/core/format/pageNumberFormat.js";
import { parseFieldInstruction } from "@/ooxml/word/fieldInstruction.js";
import {
  formatTemporalPicture,
  supportsTemporalPicture,
  type TemporalFormattingOptions,
} from "@/core/format/temporalFieldFormat.js";
import {
  applyStarFormat,
  formatNumericPicture,
} from "@/core/format/fieldResultFormat.js";
import {
  parseFieldFormatSwitches,
  type FieldFormatSwitches,
} from "@/ooxml/word/fieldFormatSwitches.js";
import type { FieldStoryGraph, FieldStorySpan } from "./fieldStoryGraph.js";
import { resolveDocumentVariable } from "@/ooxml/word/documentVariables.js";
import {
  resolveDocumentProperty,
  type DocumentPropertyValues,
} from "@/ooxml/opc/documentProperties.js";
import type { EditorBibliographySources } from "@/core/model.js";
import {
  formatCitationField,
  parseCitationTokens,
  type CitationField,
} from "./bibliographyFormat.js";

export type NumericFieldCommand =
  "PAGE" | "NUMPAGES" | "SECTION" | "SECTIONPAGES";
export type ReferenceFieldCommand = "REF" | "PAGEREF";
export type TemporalFieldCommand =
  "DATE" | "TIME" | "CREATEDATE" | "SAVEDATE" | "PRINTDATE";
export interface SequenceField {
  type: "SEQ";
  identifier: string;
  operation: "next" | "repeat" | "reset";
  reset?: number;
  headingLevel?: number;
  format?: PageNumberFormat;
}
export type ConditionalOperand =
  | { kind: "literal"; value: string }
  | { kind: "document-variable" | "document-property"; name: string };
export interface NestedConditionalField {
  type: "IF_NESTED";
  left: ConditionalOperand;
  right: ConditionalOperand;
  operator: "=" | "<>" | "<" | ">" | "<=" | ">=";
  whenTrue: string;
  whenFalse: string;
}
export type EvaluatableField = (
  | SequenceField
  | NestedConditionalField
  | { type: TemporalFieldCommand; temporal: true; picture?: string }
  | { type: NumericFieldCommand; format?: PageNumberFormat }
  | {
      type: ReferenceFieldCommand;
      bookmark: string;
      hyperlink?: boolean;
      numberSwitch?: "n" | "r" | "w";
      relativePosition?: boolean;
    }
  | { type: "DOCPROPERTY"; name: string; coreOnly?: true }
  | { type: "DOCVARIABLE"; name: string }
  | {
      type: "STYLEREF";
      style: string;
      lastOnPage: boolean;
      output?: "number" | "position";
    }
  | {
      type: "IF";
      left: string;
      right: string;
      operator: "=" | "<>" | "<" | ">" | "<=" | ">=";
      whenTrue: string;
      whenFalse: string;
      numeric: boolean;
    }
  | {
      type: "HYPERLINK";
      target?: string;
      location?: string;
      tooltip?: string;
    }
  | CitationField
) & { formatSwitches?: FieldFormatSwitches };

export type FieldDependency =
  | { kind: "page" | "document-pages" | "section" | "section-pages" }
  | { kind: "bookmark-text" | "bookmark-page"; name: string }
  | { kind: "clock" | "created" | "saved" | "printed" }
  | { kind: "sequence"; name: string }
  | { kind: "style-text"; name: string; lastOnPage: boolean }
  | { kind: "literal-condition" }
  | { kind: "document-variable"; name: string }
  | { kind: "document-property"; name: string }
  | { kind: "bibliography-source"; tag: string };

/** All numbers are the caller's one-based display values, not array indexes.
 * No DOM, clock, mutable editor state or layout service is consulted here.
 * An absent value is unresolved; a bookmark resolver may return null only
 * when it has positively established that the target does not exist. */
export interface FieldEvaluationContext {
  temporal?: TemporalFieldContext;
  /** `w:decimalSymbol`: numeric-picture decimal separator. */
  decimalSymbol?: string;
  documentVariables?: Readonly<Record<string, string>>;
  documentProperties?: Readonly<DocumentPropertyValues>;
  /** Document-level `b:Sources` registry used by CITATION fields. */
  bibliographySources?: EditorBibliographySources;
  /** Citation tag to one-based document citation number (IEEE/Vancouver). */
  bibliographyCitationOrder?: ReadonlyMap<string, number>;
  /** Precomputed value for this exact SEQ occurrence, never a mutable counter. */
  sequenceValue?: number;
  pageNumber?: number;
  pageLabel?: number | string;
  bookmarkPageLabel?: (name: string) => number | string | null | undefined;
  totalPages?: number;
  sectionNumber?: number;
  sectionPages?: number;
  bookmarkText?: (name: string) => string | null | undefined;
  bookmarkPage?: (name: string) => number | null | undefined;
  bookmarkParagraphNumber?: (
    name: string,
    mode: "n" | "r" | "w",
    fromParagraphId?: string,
  ) => string | null | undefined;
  bookmarkRelativePosition?: (
    name: string,
    paragraphId: string,
    offset: number,
  ) => "above" | "below" | "error" | undefined;
  currentParagraphId?: string;
  currentOffset?: number;
  /** Exact resolved style text for a body occurrence or repeated page story. */
  styleRefText?: (
    name: string,
    lastOnPage: boolean,
    output: "text" | "number" | "position",
  ) => string | undefined;
}

export interface TemporalFieldContext extends TemporalFormattingOptions {
  now?: number;
  created?: number;
  saved?: number;
  printed?: number;
}
const temporalCommands = new Set<string>([
  "DATE",
  "TIME",
  "CREATEDATE",
  "SAVEDATE",
  "PRINTDATE",
]);
const temporalRegistry = {
  DATE: { key: "now", dependency: "clock" },
  TIME: { key: "now", dependency: "clock" },
  CREATEDATE: { key: "created", dependency: "created" },
  SAVEDATE: { key: "saved", dependency: "saved" },
  PRINTDATE: { key: "printed", dependency: "printed" },
} as const;
export type FieldEvaluation =
  | {
      status: "resolved";
      text: string;
      link?: string;
      linkTooltip?: string;
      dependencies: readonly FieldDependency[];
    }
  | {
      status: "preserved";
      text: string;
      reason:
        "locked" | "unsupported" | "malformed" | "unresolved" | "structured";
      dependencies: readonly FieldDependency[];
    }
  | {
      status: "error";
      text: string;
      reason: "missing-bookmark";
      dependencies: readonly FieldDependency[];
    };

const numericCommands = new Set<string>([
  "PAGE",
  "NUMPAGES",
  "SECTION",
  "SECTIONPAGES",
]);
const referenceCommands = new Set<string>(["REF", "PAGEREF"]);
const summaryProperties = new Set([
  "TITLE",
  "SUBJECT",
  "AUTHOR",
  "KEYWORDS",
  "COMMENTS",
]);
const numericRegistry: Record<
  NumericFieldCommand,
  {
    key: "pageNumber" | "totalPages" | "sectionNumber" | "sectionPages";
    dependency: FieldDependency["kind"];
  }
> = {
  PAGE: { key: "pageNumber", dependency: "page" },
  NUMPAGES: { key: "totalPages", dependency: "document-pages" },
  SECTION: { key: "sectionNumber", dependency: "section" },
  SECTIONPAGES: { key: "sectionPages", dependency: "section-pages" },
};

/** Compile only the deliberately supported subset. Unknown switches are
 * never ignored, even if the command itself is recognized. */
export function compileFieldInstruction(
  raw: string,
): EvaluatableField | undefined {
  const parsed = parseFieldInstruction(raw);
  if (parsed.error || !parsed.command) return undefined;
  const formatResult = parseFieldFormatSwitches(
    parsed.tokens.slice(1),
    parsed.command,
  );
  if (!formatResult) return undefined;
  const switches = formatResult.switches;
  const args = formatResult.remaining;
  const withFormat = <T extends object>(field: T): EvaluatableField =>
    (Object.keys(switches).length > 0
      ? { ...field, formatSwitches: switches }
      : field) as EvaluatableField;
  if (
    parsed.command === "DOCPROPERTY" ||
    summaryProperties.has(parsed.command)
  ) {
    const summary = parsed.command !== "DOCPROPERTY";
    const trailing = summary ? args : args.slice(1);
    const name = summary ? parsed.command : args[0]?.value;
    if (
      !name ||
      (!summary && args[0]?.kind !== "word" && args[0]?.kind !== "quoted") ||
      name.length > 128 ||
      !/^[\p{L}][\p{L}\p{N}_ .-]*$/u.test(name) ||
      trailing.length !== 0
    )
      return undefined;
    return withFormat({
      type: "DOCPROPERTY",
      name,
      ...(summary ? { coreOnly: true } : {}),
    });
  }
  if (parsed.command === "DOCVARIABLE") {
    if (
      args.length !== 1 ||
      (args[0]?.kind !== "word" && args[0]?.kind !== "quoted")
    )
      return undefined;
    const name = args[0].value;
    if (
      name.length < 1 ||
      name.length > 128 ||
      !/^[\p{L}][\p{L}\p{N}_ .-]*$/u.test(name)
    )
      return undefined;
    return withFormat({ type: "DOCVARIABLE", name });
  }
  if (parsed.command === "CITATION") {
    const citation = parseCitationTokens(args);
    if (!citation) return undefined;
    return withFormat(citation);
  }
  if (parsed.command === "IF") {
    // No nested evaluation, dereferencing or expansion of field code.
    // Both branch results must be quoted, bounded, plain text literals.
    if (args.length !== 5) return undefined;
    const [left, op, right, yes, no] = args;
    if (
      !left ||
      !op ||
      !right ||
      !yes ||
      !no ||
      (left.kind !== "word" && left.kind !== "quoted") ||
      op.kind !== "word" ||
      !["=", "<>", "<", ">", "<=", ">="].includes(op.value) ||
      (right.kind !== "word" && right.kind !== "quoted") ||
      yes.kind !== "quoted" ||
      no.kind !== "quoted" ||
      [left, right, yes, no].some(
        (t) => t.value.length > 4096 || /[\r\n\t]/.test(t.value),
      )
    )
      return undefined;
    // A bare word could be a field expression / bookmark reference.
    // Only numeric bare tokens are considered literal operands.
    const operand = (t: typeof left): boolean =>
      t.kind === "quoted" || /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(t.value);
    if (!operand(left) || !operand(right)) return undefined;
    const numberPattern = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;
    const numeric =
      numberPattern.test(left.value) && numberPattern.test(right.value);
    if (
      numeric &&
      (!Number.isFinite(Number(left.value)) ||
        !Number.isFinite(Number(right.value)))
    )
      return undefined;
    if (!numeric && op.value !== "=" && op.value !== "<>") return undefined;
    return withFormat({
      type: "IF",
      left: left.value,
      right: right.value,
      operator: op.value as "=" | "<>" | "<" | ">" | "<=" | ">=",
      whenTrue: yes.value,
      whenFalse: no.value,
      numeric,
    });
  }
  if (parsed.command === "STYLEREF") {
    const name = args[0];
    if (
      !name ||
      (name.kind !== "quoted" && name.kind !== "word") ||
      !name.value.trim() ||
      name.value.length > 128 ||
      /[\r\n\t\\]/.test(name.value)
    )
      return undefined;
    let lastOnPage = false;
    let output: "number" | "position" | undefined;
    for (const token of args.slice(1)) {
      if (token.kind !== "switch") return undefined;
      const name = token.value.toLowerCase();
      if (name === "l") {
        if (lastOnPage) return undefined;
        lastOnPage = true;
      } else if (name === "n" || name === "p") {
        if (output) return undefined;
        output = name === "n" ? "number" : "position";
      } else return undefined;
    }
    return withFormat(
      output
        ? { type: "STYLEREF", style: name.value, lastOnPage, output }
        : { type: "STYLEREF", style: name.value, lastOnPage },
    );
  }
  if (parsed.command === "SEQ") {
    const identifier = args[0];
    if (
      !identifier ||
      identifier.kind !== "word" ||
      !/^\p{L}[\p{L}\p{N}_]{0,39}$/u.test(identifier.value)
    )
      return undefined;
    const field: SequenceField = {
      type: "SEQ",
      identifier: identifier.value.toLowerCase(),
      operation: "next",
    };
    const seen = new Set<string>();
    for (let i = 1; i < args.length; i++) {
      const token = args[i]!;
      if (token.kind !== "switch") return undefined;
      const name = token.value.toLowerCase();
      if (seen.has(name)) return undefined;
      seen.add(name);
      if (name === "n" || name === "c" || name === "r") {
        if (["n", "c", "r"].filter((s) => seen.has(s)).length > 1)
          return undefined;
        field.operation =
          name === "c" ? "repeat" : name === "r" ? "reset" : "next";
        if (name === "r") {
          const value = args[++i];
          if (
            value?.kind !== "word" ||
            !/^\d{1,7}$/.test(value.value) ||
            !validNumber(Number(value.value))
          )
            return undefined;
          field.reset = Number(value.value);
        }
      } else if (name === "s") {
        const value = args[++i];
        if (value?.kind !== "word" || !/^[1-9]$/.test(value.value))
          return undefined;
        field.headingLevel = Number(value.value);
      } else return undefined;
    }
    // Combined reset/repeat and chapter reset semantics are not qualified.
    if (field.headingLevel !== undefined && field.operation !== "next")
      return undefined;
    const pageFormat = switches.capitalization
      ? pageNumberFormatFromSwitch(switches.capitalization)
      : undefined;
    return withFormat({
      ...field,
      ...(pageFormat ? { format: pageFormat } : {}),
    });
  }
  if (temporalCommands.has(parsed.command)) {
    const type = parsed.command as TemporalFieldCommand;
    if (args.length !== 0) return undefined;
    if (switches.datePicture && !supportsTemporalPicture(switches.datePicture))
      return undefined;
    return withFormat({
      type,
      temporal: true,
      ...(switches.datePicture ? { picture: switches.datePicture } : {}),
    });
  }
  if (numericCommands.has(parsed.command)) {
    const type = parsed.command as NumericFieldCommand;
    if (args.length !== 0) return undefined;
    const format = switches.capitalization
      ? pageNumberFormatFromSwitch(switches.capitalization)
      : undefined;
    return withFormat({ type, ...(format ? { format } : {}) });
  }
  if (parsed.command === "HYPERLINK") {
    const targetToken =
      args[0] && args[0].kind !== "switch" ? args[0] : undefined;
    const target = targetToken?.value;
    if (
      target !== undefined &&
      (!target || target.length > 2048 || /[\r\n\t]/.test(target))
    )
      return undefined;
    let index = targetToken ? 1 : 0;
    let location: string | undefined;
    let tooltip: string | undefined;
    const seen = new Set<string>();
    while (index < args.length) {
      const token = args[index];
      if (token?.kind !== "switch") return undefined;
      const name = token.value.toLowerCase();
      if (seen.has(name)) return undefined;
      seen.add(name);
      if (name === "n") {
        index += 1;
        continue;
      }
      if (name === "l" || name === "o" || name === "t") {
        const value = args[++index];
        if (
          !value ||
          value.kind === "switch" ||
          !value.value ||
          value.value.length > 2048 ||
          /[\r\n\t]/.test(value.value)
        )
          return undefined;
        if (name === "l") location = value.value;
        else if (name === "o") tooltip = value.value;
        index += 1;
        continue;
      }
      return undefined;
    }
    if (!target && !location) return undefined;
    return {
      type: "HYPERLINK",
      ...(target ? { target } : {}),
      ...(location ? { location } : {}),
      ...(tooltip ? { tooltip } : {}),
    };
  }
  if (referenceCommands.has(parsed.command)) {
    const target = args[0];
    if (!target || target.kind === "switch" || !target.value) return undefined;
    let hyperlink = false;
    let numberSwitch: "n" | "r" | "w" | undefined;
    let relativePosition = false;
    const seen = new Set<string>();
    for (const token of args.slice(1)) {
      if (token.kind !== "switch") return undefined;
      const name = token.value.toLowerCase();
      if (seen.has(name)) return undefined;
      seen.add(name);
      if (name === "h") hyperlink = true;
      else if (name === "p") relativePosition = true;
      else if (name === "n" || name === "r" || name === "w") {
        if (numberSwitch) return undefined;
        numberSwitch = name;
      } else return undefined;
    }
    if (relativePosition && numberSwitch) return undefined;
    const type = parsed.command as ReferenceFieldCommand;
    return withFormat({
      type,
      bookmark: target.value,
      ...(hyperlink ? { hyperlink: true } : {}),
      ...(numberSwitch ? { numberSwitch } : {}),
      ...(relativePosition ? { relativePosition: true } : {}),
    });
  }
  return undefined;
}

function preserved(
  text: string,
  reason: Extract<FieldEvaluation, { status: "preserved" }>["reason"],
  dependencies: readonly FieldDependency[] = [],
): FieldEvaluation {
  return { status: "preserved", text, reason, dependencies };
}

/** Bound numeric formatting work, especially Roman conversion, and reject
 * fractional/nonfinite layout values instead of producing bogus caches. */
function validNumber(value: number | undefined): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 1 &&
    value <= 1_000_000
  );
}

function applyFieldFormatting(
  text: string,
  switches: FieldFormatSwitches | undefined,
  numericValue?: number,
  decimalSymbol?: string,
): string | undefined {
  if (!switches) return text;
  let result = text;
  if (switches.numericPicture !== undefined) {
    const value =
      numericValue !== undefined
        ? numericValue
        : /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(result)
          ? Number(result)
          : undefined;
    if (value === undefined || !Number.isFinite(value)) return undefined;
    const formatted = formatNumericPicture(
      value,
      switches.numericPicture,
      decimalSymbol,
    );
    if (formatted === undefined) return undefined;
    result = formatted;
  }
  if (switches.capitalization) {
    const formatted = applyStarFormat(result, switches.capitalization);
    if (formatted === undefined) return undefined;
    result = formatted;
  }
  return result;
}

function defaultDatePicture(locale: string | undefined): string {
  if (!locale || locale === "en-US") return "M/d/yyyy";
  if (locale === "pt-BR") return "dd/MM/yyyy";
  try {
    const parts = new Intl.DateTimeFormat(locale, {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      timeZone: "UTC",
    }).formatToParts(new Date(0));
    const picture = parts
      .map((part) => {
        if (part.type === "year") return "yyyy";
        if (part.type === "month") return "MM";
        if (part.type === "day") return "dd";
        return part.value;
      })
      .join("");
    return supportsTemporalPicture(picture) ? picture : "M/d/yyyy";
  } catch {
    return "M/d/yyyy";
  }
}

export function evaluateField(
  field: EvaluatableField,
  context: FieldEvaluationContext,
  cachedText: string,
  locked = false,
): FieldEvaluation {
  if (locked) return preserved(cachedText, "locked");
  if (field.type === "IF_NESTED") {
    const dependencies: FieldDependency[] = [{ kind: "literal-condition" }];
    const resolve = (operand: ConditionalOperand): string | undefined => {
      if (operand.kind === "literal") return operand.value;
      const key = operand.name.toLowerCase();
      dependencies.push(
        operand.kind === "document-variable"
          ? { kind: "document-variable", name: key }
          : { kind: "document-property", name: key },
      );
      return operand.kind === "document-variable"
        ? resolveDocumentVariable(context.documentVariables, operand.name)
        : resolveDocumentProperty(context.documentProperties, operand.name);
    };
    const left = resolve(field.left),
      right = resolve(field.right);
    if (
      left === undefined ||
      right === undefined ||
      left.length > 4096 ||
      right.length > 4096 ||
      hasControlChars(left) ||
      hasControlChars(right)
    )
      return preserved(cachedText, "unresolved", dependencies);
    const numberPattern = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;
    const numeric =
      numberPattern.test(left) &&
      numberPattern.test(right) &&
      Number.isFinite(Number(left)) &&
      Number.isFinite(Number(right));
    if (!numeric && field.operator !== "=" && field.operator !== "<>")
      return preserved(cachedText, "unresolved", dependencies);
    const a = numeric ? Number(left) : left;
    const b = numeric ? Number(right) : right;
    let match = false;
    switch (field.operator) {
      case "=":
        match = a === b;
        break;
      case "<>":
        match = a !== b;
        break;
      case "<":
        match = typeof a === "number" && typeof b === "number" && a < b;
        break;
      case ">":
        match = typeof a === "number" && typeof b === "number" && a > b;
        break;
      case "<=":
        match = typeof a === "number" && typeof b === "number" && a <= b;
        break;
      case ">=":
        match = typeof a === "number" && typeof b === "number" && a >= b;
        break;
    }
    const formatted = applyFieldFormatting(
      match ? field.whenTrue : field.whenFalse,
      field.formatSwitches,
      undefined,
      context.decimalSymbol,
    );
    return formatted === undefined
      ? preserved(cachedText, "unsupported", dependencies)
      : { status: "resolved", text: formatted, dependencies };
  }
  if (field.type === "DOCPROPERTY") {
    const dependencies: FieldDependency[] = [
      { kind: "document-property", name: field.name.toLowerCase() },
    ];
    const value = resolveDocumentProperty(
      field.coreOnly
        ? { core: context.documentProperties?.core }
        : context.documentProperties,
      field.name,
    );
    if (value === undefined)
      return preserved(cachedText, "unresolved", dependencies);
    const formatted = applyFieldFormatting(
      value,
      field.formatSwitches,
      undefined,
      context.decimalSymbol,
    );
    return formatted === undefined
      ? preserved(cachedText, "unsupported", dependencies)
      : { status: "resolved", text: formatted, dependencies };
  }
  if (field.type === "DOCVARIABLE") {
    const dependencies: FieldDependency[] = [
      { kind: "document-variable", name: field.name.toLowerCase() },
    ];
    const value = resolveDocumentVariable(
      context.documentVariables,
      field.name,
    );
    if (value === undefined)
      return preserved(cachedText, "unresolved", dependencies);
    const formatted = applyFieldFormatting(
      value,
      field.formatSwitches,
      undefined,
      context.decimalSymbol,
    );
    return formatted === undefined
      ? preserved(cachedText, "unsupported", dependencies)
      : { status: "resolved", text: formatted, dependencies };
  }
  if (field.type === "CITATION") {
    const dependencies: FieldDependency[] = [
      field.tag,
      ...field.additionalTags,
    ].map((tag) => ({ kind: "bibliography-source", tag }));
    const value = context.bibliographySources
      ? formatCitationField(
          context.bibliographySources,
          field,
          context.bibliographyCitationOrder,
        )
      : undefined;
    if (value === undefined)
      return preserved(cachedText, "unresolved", dependencies);
    const formatted = applyFieldFormatting(
      value,
      field.formatSwitches,
      undefined,
      context.decimalSymbol,
    );
    return formatted === undefined
      ? preserved(cachedText, "unsupported", dependencies)
      : { status: "resolved", text: formatted, dependencies };
  }
  if (field.type === "IF") {
    const dependency: FieldDependency[] = [{ kind: "literal-condition" }];
    const a = field.numeric ? Number(field.left) : field.left;
    const b = field.numeric ? Number(field.right) : field.right;
    let match: boolean;
    switch (field.operator) {
      case "=":
        match = a === b;
        break;
      case "<>":
        match = a !== b;
        break;
      case "<":
        match = typeof a === "number" && typeof b === "number" && a < b;
        break;
      case ">":
        match = typeof a === "number" && typeof b === "number" && a > b;
        break;
      case "<=":
        match = typeof a === "number" && typeof b === "number" && a <= b;
        break;
      case ">=":
        match = typeof a === "number" && typeof b === "number" && a >= b;
        break;
    }
    const formatted = applyFieldFormatting(
      match ? field.whenTrue : field.whenFalse,
      field.formatSwitches,
      undefined,
      context.decimalSymbol,
    );
    return formatted === undefined
      ? preserved(cachedText, "unsupported", dependency)
      : { status: "resolved", text: formatted, dependencies: dependency };
  }
  if (field.type === "STYLEREF") {
    const dependencies: FieldDependency[] = [
      { kind: "style-text", name: field.style, lastOnPage: field.lastOnPage },
    ];
    const result = context.styleRefText?.(
      field.style,
      field.lastOnPage,
      field.output ?? "text",
    );
    if (typeof result !== "string" || result.length === 0)
      return preserved(cachedText, "unresolved", dependencies);
    const formatted = applyFieldFormatting(
      result,
      field.formatSwitches,
      undefined,
      context.decimalSymbol,
    );
    return formatted === undefined
      ? preserved(cachedText, "unsupported", dependencies)
      : { status: "resolved", text: formatted, dependencies };
  }
  if (field.type === "SEQ") {
    const dependencies: FieldDependency[] = [
      { kind: "sequence", name: field.identifier },
    ];
    if (!validNumber(context.sequenceValue))
      return preserved(cachedText, "unresolved", dependencies);
    const formatted = field.formatSwitches
      ? applyFieldFormatting(
          String(context.sequenceValue),
          field.formatSwitches,
          context.sequenceValue,
          context.decimalSymbol,
        )
      : formatPageNumber(context.sequenceValue, field.format);
    return formatted === undefined
      ? preserved(cachedText, "unsupported", dependencies)
      : { status: "resolved", text: formatted, dependencies };
  }
  if ("temporal" in field) {
    const entry = temporalRegistry[field.type];
    const dependencies: FieldDependency[] = [{ kind: entry.dependency }];
    const value = context.temporal?.[entry.key];
    if (value === undefined)
      return preserved(cachedText, "unresolved", dependencies);
    const picture =
      field.picture ??
      (field.type === "TIME"
        ? "HH:mm"
        : defaultDatePicture(context.temporal?.locale));
    if (!supportsTemporalPicture(picture))
      return preserved(cachedText, "unsupported", dependencies);
    const text = formatTemporalPicture(value, picture, context.temporal);
    if (text === undefined)
      return preserved(cachedText, "unresolved", dependencies);
    const formatted = applyFieldFormatting(
      text,
      field.formatSwitches,
      undefined,
      context.decimalSymbol,
    );
    return formatted === undefined
      ? preserved(cachedText, "unsupported", dependencies)
      : { status: "resolved", text: formatted, dependencies };
  }
  if ("bookmark" in field) {
    const dependencies: FieldDependency[] = [
      {
        kind: field.type === "REF" ? "bookmark-text" : "bookmark-page",
        name: field.bookmark,
      },
    ];
    const link =
      field.type === "REF" && field.hyperlink
        ? `#${field.bookmark}`
        : undefined;
    if (field.type === "REF" && field.relativePosition) {
      const position = context.currentParagraphId
        ? context.bookmarkRelativePosition?.(
            field.bookmark,
            context.currentParagraphId,
            context.currentOffset ?? 0,
          )
        : undefined;
      if (position === "above" || position === "below") {
        return {
          status: "resolved",
          text: position,
          ...(link ? { link } : {}),
          dependencies,
        };
      }
      return preserved(cachedText, "unresolved", dependencies);
    }
    if (field.type === "REF" && field.numberSwitch) {
      const number = context.bookmarkParagraphNumber?.(
        field.bookmark,
        field.numberSwitch,
        context.currentParagraphId,
      );
      if (typeof number === "string") {
        const formatted = applyFieldFormatting(
          number,
          field.formatSwitches,
          undefined,
          context.decimalSymbol,
        );
        return formatted === undefined
          ? preserved(cachedText, "unsupported", dependencies)
          : {
              status: "resolved",
              text: formatted,
              ...(link ? { link } : {}),
              dependencies,
            };
      }
      return preserved(cachedText, "unresolved", dependencies);
    }
    const value =
      field.type === "REF"
        ? context.bookmarkText?.(field.bookmark)
        : (context.bookmarkPageLabel ?? context.bookmarkPage)?.(field.bookmark);
    if (value === null)
      return {
        status: "error",
        reason: "missing-bookmark",
        text: "Error! Bookmark not defined.",
        dependencies,
      };
    if (typeof value === "string") {
      const formatted = applyFieldFormatting(
        value,
        field.formatSwitches,
        undefined,
        context.decimalSymbol,
      );
      return formatted === undefined
        ? preserved(cachedText, "unsupported", dependencies)
        : {
            status: "resolved",
            text: formatted,
            ...(link ? { link } : {}),
            dependencies,
          };
    }
    if (typeof value === "number" && validNumber(value)) {
      const formatted = applyFieldFormatting(
        String(value),
        field.formatSwitches,
        value,
        context.decimalSymbol,
      );
      return formatted === undefined
        ? preserved(cachedText, "unsupported", dependencies)
        : {
            status: "resolved",
            text: formatted,
            ...(link ? { link } : {}),
            dependencies,
          };
    }
    return preserved(cachedText, "unresolved", dependencies);
  }
  if (field.type === "HYPERLINK") {
    const link = field.location
      ? field.target
        ? `${field.target}#${field.location}`
        : `#${field.location}`
      : field.target;
    return {
      status: "resolved",
      text: cachedText,
      ...(link ? { link } : {}),
      ...(field.tooltip ? { linkTooltip: field.tooltip } : {}),
      dependencies: [],
    };
  }
  const entry = numericRegistry[field.type];
  const dependencies: FieldDependency[] = [
    { kind: entry.dependency } as FieldDependency,
  ];
  if (
    field.type === "PAGE" &&
    !field.format &&
    !field.formatSwitches?.numericPicture &&
    "pageLabel" in context
  ) {
    if (context.pageLabel === undefined)
      return preserved(cachedText, "unresolved", dependencies);
    const formatted = applyFieldFormatting(
      String(context.pageLabel),
      field.formatSwitches,
      undefined,
      context.decimalSymbol,
    );
    return formatted === undefined
      ? preserved(cachedText, "unsupported", dependencies)
      : { status: "resolved", text: formatted, dependencies };
  }
  const value = context[entry.key];
  if (!validNumber(value))
    return preserved(cachedText, "unresolved", dependencies);
  const formatted = field.formatSwitches
    ? applyFieldFormatting(
        String(value),
        field.formatSwitches,
        value,
        context.decimalSymbol,
      )
    : formatPageNumber(value, field.format);
  return formatted === undefined
    ? preserved(cachedText, "unsupported", dependencies)
    : { status: "resolved", text: formatted, dependencies };
}

export function evaluateFieldInstruction(
  raw: string,
  context: FieldEvaluationContext,
  cachedText: string,
  locked = false,
): FieldEvaluation {
  if (locked) return preserved(cachedText, "locked");
  if (parseFieldInstruction(raw).error)
    return preserved(cachedText, "malformed");
  const field = compileFieldInstruction(raw);
  return field
    ? evaluateField(field, context, cachedText)
    : preserved(cachedText, "unsupported");
}

function spanCachedResultText(
  span: FieldStorySpan,
  graph: FieldStoryGraph,
  paragraph: EditorParagraphNode,
): string | undefined {
  if (
    !span.separator ||
    !span.end ||
    span.begin.paragraphIndex !== span.end.paragraphIndex
  )
    return undefined;
  let text = "";
  for (const part of span.result) {
    if (part.kind === "instruction") return undefined;
    if (part.kind === "run") {
      const run = paragraph.runs[part.point.runIndex];
      if (!run) return undefined;
      text += run.text;
      continue;
    }
    const child = graph.spans[part.fieldIndex];
    if (!child) return undefined;
    const childText = spanCachedResultText(child, graph, paragraph);
    if (childText === undefined) return undefined;
    text += childText;
  }
  return text;
}

function nestedInstructionCode(
  span: FieldStorySpan,
  graph: FieldStoryGraph,
  paragraph: EditorParagraphNode,
  context: FieldEvaluationContext,
  depth: number,
): string | undefined {
  if (depth > 16) return undefined;
  let raw = "";
  for (const part of span.code) {
    if (part.kind === "instruction") {
      raw += part.raw;
      continue;
    }
    if (part.kind === "run") return undefined;
    const child = graph.spans[part.fieldIndex];
    if (!child) return undefined;
    const childCached = spanCachedResultText(child, graph, paragraph);
    if (childCached === undefined) return undefined;
    const childResult = evaluateNestedFieldSpan(
      child,
      graph,
      paragraph,
      context,
      childCached,
      depth + 1,
    );
    if (childResult.status === "error") return undefined;
    raw += childResult.text;
  }
  return raw;
}

/** Evaluate a complex span whose instruction code contains nested fields by
 * recursively evaluating each nested span and substituting its result text into
 * the outer instruction before normal scalar evaluation. */
export function evaluateNestedFieldSpan(
  span: FieldStorySpan,
  graph: FieldStoryGraph,
  paragraph: EditorParagraphNode,
  context: FieldEvaluationContext,
  cachedText: string,
  depth = 0,
): FieldEvaluation {
  if (span.beginMarker.fieldLock) return preserved(cachedText, "locked");
  if (!span.end) return preserved(cachedText, "malformed");
  if (
    !span.separator ||
    span.begin.paragraphIndex !== span.end.paragraphIndex ||
    span.code.some((part) => part.kind === "run") ||
    span.result.some((part) => part.kind === "instruction")
  )
    return preserved(cachedText, "structured");
  const raw = nestedInstructionCode(span, graph, paragraph, context, depth);
  if (raw === undefined) return preserved(cachedText, "structured");
  return evaluateFieldInstruction(raw, context, cachedText);
}

/** Read-only evaluation of a scalar complex span. A caller must provide a
 * valid graph and cached result. Nested operands/results, no separator and
 * multi-paragraph caches are not scalar replacement candidates. */
export function evaluateScalarFieldSpan(
  span: FieldStorySpan,
  context: FieldEvaluationContext,
  cachedText: string,
): FieldEvaluation {
  if (span.beginMarker.fieldLock) return preserved(cachedText, "locked");
  if (!span.end) return preserved(cachedText, "malformed");
  if (
    !span.separator ||
    span.begin.paragraphIndex !== span.end.paragraphIndex ||
    span.code.some((p) => p.kind !== "instruction") ||
    span.result.some((p) => p.kind !== "run")
  )
    return preserved(cachedText, "structured");
  const raw = span.code
    .map((p) => (p.kind === "instruction" ? p.raw : ""))
    .join("");
  return evaluateFieldInstruction(raw, context, cachedText);
}
