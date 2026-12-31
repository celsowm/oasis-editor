/**
 * Structured Office Math Markup Language (OMML) data used by the editor.
 *
 * Math expressions are deliberately independent from the document tree.  A
 * paragraph stores one expression as an inline object; the expression itself
 * is edited as this small, serialisable AST.
 */

/** Children of unrecognised `m:*Pr` elements are retained for lossless round-trip. */
export interface MathNodeBase {
  unknownPr?: string;
}

export type EditorMathNode =
  | EditorMathText
  | EditorMathFraction
  | EditorMathRadical
  | EditorMathScript
  | EditorMathDelimiter
  | EditorMathAccent
  | EditorMathNary
  | EditorMathLimit
  | EditorMathMatrix
  | EditorMathEquationArray
  | EditorMathBar
  | EditorMathBox
  | EditorMathGroup
  | EditorMathFunction
  | EditorMathRaw;

export interface EditorMathText extends MathNodeBase {
  kind: "text";
  value: string;
  style?: EditorMathStyle;
}

export type EditorMathFractionType = "bar" | "noBar" | "skew" | "linear";

export interface EditorMathFraction extends MathNodeBase {
  kind: "fraction";
  numerator: EditorMathNode[];
  denominator: EditorMathNode[];
  /** Compatibility flag; `fractionType` is the OMML property when present. */
  bar?: boolean;
  fractionType?: EditorMathFractionType;
}

export interface EditorMathRadical extends MathNodeBase {
  kind: "radical";
  radicand: EditorMathNode[];
  degree?: EditorMathNode[];
  hideDegree?: boolean;
}

export interface EditorMathScript extends MathNodeBase {
  kind: "script";
  base: EditorMathNode[];
  subscript?: EditorMathNode[];
  superscript?: EditorMathNode[];
  /** Non-standard pre-scripts (OMML has no native pre-script element). */
  preSubscript?: EditorMathNode[];
  preSuperscript?: EditorMathNode[];
}

export interface EditorMathDelimiter extends MathNodeBase {
  kind: "delimiter";
  children: EditorMathNode[][];
  begin?: string;
  end?: string;
  separator?: string;
  grow?: boolean;
  minSize?: number;
  maxSize?: number;
  location?: "left" | "center" | "right";
  alignment?: "left" | "center" | "right";
}

export interface EditorMathAccent extends MathNodeBase {
  kind: "accent";
  accent: string;
  children: EditorMathNode[];
  /** Raw `m:pos` value (`top`/`bot`) when present (only valid on groupChr). */
  position?: string;
  /** `m:groupChr` shares the accent model but has different property order. */
  groupChr?: boolean;
}

export interface EditorMathNary extends MathNodeBase {
  kind: "nary";
  operator: string;
  children: EditorMathNode[];
  subscript?: EditorMathNode[];
  superscript?: EditorMathNode[];
  grow?: boolean;
  /** `m:limLoc`: under/over (default) or sub/sup. */
  limitLocation?: "undOvr" | "subSup";
  hideSubscript?: boolean;
  hideSuperscript?: boolean;
}

export interface EditorMathLimit extends MathNodeBase {
  kind: "limit";
  operator: "low" | "upper";
  base: EditorMathNode[];
  limit: EditorMathNode[];
}

export interface EditorMathMatrix extends MathNodeBase {
  kind: "matrix";
  rows: EditorMathNode[][][];
  rowGap?: number;
  columnGap?: number;
  /** Legacy/model-only horizontal alignment; canonical OMML uses `m:mcs`. */
  alignment?: "left" | "center" | "right";
  justify?: boolean;
  /** Per-column `m:mcs/m:mc/m:mcPr/m:mcJc` justifications. */
  columnJustifications?: ("left" | "center" | "right")[];
  /** `m:mPr/m:baseJc`. */
  baseJustification?: "top" | "center" | "bottom";
  hidePlaceholders?: boolean;
  rowSpacingRule?: string;
  columnSpacingRule?: string;
  columnGapRule?: string;
}

/** `m:eqArr`: a vertical stack of equations with shared alignment. */
export interface EditorMathEquationArray extends MathNodeBase {
  kind: "equationArray";
  rows: EditorMathNode[][];
  /** Node indices where `&` starts a new column in each row. */
  columnStarts?: number[][];
  /** Per-column justification metadata; rows without column splits are centred. */
  columnJustification?: ("left" | "center" | "right")[];
  numbered?: boolean;
  /** Explicit equation number text following `#` (defaults to `(1)`). */
  equationNumber?: string;
  alignment?: "left" | "center" | "right";
  baseJustification?: "top" | "center" | "bottom";
  justify?: boolean;
  maxDistance?: number;
  minDistance?: number;
  maxDistanceRule?: string;
  objectDistance?: number;
  columnGap?: number;
  columnSpacing?: number;
}

/** `m:bar`: a rule above or below its base. */
export interface EditorMathBar extends MathNodeBase {
  kind: "bar";
  children: EditorMathNode[];
  position?: "top" | "bottom";
}

export interface EditorMathBox extends MathNodeBase {
  kind: "box";
  children: EditorMathNode[];
  border?: boolean;
  hidden?: boolean;
  borderSides?: {
    top?: boolean;
    bottom?: boolean;
    left?: boolean;
    right?: boolean;
  };
  borderStrike?: {
    horizontal?: boolean;
    vertical?: boolean;
    diagonalUp?: boolean;
    diagonalDown?: boolean;
  };
  showPhantom?: boolean;
  phantomZero?: {
    ascent?: boolean;
    descent?: boolean;
    width?: boolean;
  };
}

export interface EditorMathGroup extends MathNodeBase {
  kind: "group";
  children: EditorMathNode[];
}

/** `m:func`: a function name applied to an argument. */
export interface EditorMathFunction extends MathNodeBase {
  kind: "function";
  name: EditorMathNode[];
  argument: EditorMathNode[];
}

/** Unknown OMML is retained so importing and re-exporting remains lossless. */
export interface EditorMathRaw extends MathNodeBase {
  kind: "raw";
  xml: string;
  fallbackText?: string;
}

export interface EditorMathStyle {
  fontFamily?: string;
  fontSize?: number;
  color?: string;
  bold?: boolean;
  italic?: boolean;
  normalText?: boolean;
  /** `m:lit`: literal text without automatic math operator handling. */
  literal?: boolean;
  /** `m:brk`: manual line break before this run in a display equation. */
  breakBefore?: boolean;
  /** `m:aln`: alignment point for a manual break. */
  alignAt?: number;
  script?:
    "roman" | "script" | "fraktur" | "doubleStruck" | "sansSerif" | "monospace";
}

/** Document-wide equation options (`m:mathPr` in settings.xml). */
export interface EditorMathSettings {
  mathFont?: string;
  brkBin?: "before" | "after" | "repeat";
  brkBinSub?: "--" | "-+" | "+-";
  smallFrac?: boolean;
  dispDef?: boolean;
  /** Display-equation default justification. */
  defJc?: "centerGroup" | "center" | "left" | "right";
  /** Margins/spacing in points. */
  lMargin?: number;
  rMargin?: number;
  preSp?: number;
  postSp?: number;
  interSp?: number;
  intraSp?: number;
  /** Continuation-line indent in points (`m:wrapIndent`). */
  wrapIndent?: number;
  /** Align continuation lines right instead of indenting. */
  wrapRight?: boolean;
  intLim?: "subSup" | "undOvr";
  naryLim?: "subSup" | "undOvr";
}

export interface EditorMathExpression {
  version: 1;
  children: EditorMathNode[];
  /** Multiple `m:oMath` children of a display `m:oMathPara`. */
  equations?: EditorMathNode[][];
  display?: boolean;
  /** `m:oMathParaPr/m:jc` for display equations. */
  displayAlignment?: "centerGroup" | "center" | "left" | "right";
  /** Verbatim `m:mathPr` children (math font, break and wrap options). */
  mathPrXml?: string;
  /** Original OMML for diagnostics and exact round-trip of untouched data. */
  sourceXml?: string;
}

export const EMPTY_EDITOR_MATH_EXPRESSION: EditorMathExpression = {
  version: 1,
  children: [{ kind: "text", value: "" }],
};

export const MATH_OBJECT_REPLACEMENT = "\uFFFC";
