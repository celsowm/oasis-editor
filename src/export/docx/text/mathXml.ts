import type {
  EditorMathExpression,
  EditorMathNode,
  EditorMathStyle,
} from "@/core/model.js";
import { escapeXml, toHalfPoints } from "@/export/docx/xmlUtils.js";

/**
 * ECMA-376 §22.1 / shared-math.xsd child order is significant. Properties
 * that have no valid element in a given context (for example document-level
 * `m:mathPr` or matrix `m:jc`) are retained in the model and preserved by the
 * source-backed export path, but not emitted into canonical OMML.
 */
function attr(
  name: string,
  value: string | number | boolean | undefined,
): string {
  return value === undefined ? "" : ` m:${name}="${escapeXml(String(value))}"`;
}

function props(name: string, inner: string, unknown?: string): string {
  const content = `${inner}${unknown ?? ""}`;
  return content ? `<m:${name}>${content}</m:${name}>` : "";
}

function onOff(name: string, value: boolean | undefined): string {
  return value === undefined
    ? ""
    : `<m:${name}${attr("val", value ? "1" : "0")}/>`;
}

function namedValue(name: string, value: string | number | undefined): string {
  return value === undefined ? "" : `<m:${name}${attr("val", value)}/>`;
}

function content(nodes: EditorMathNode[]): string {
  return nodes.map(serializeNode).join("");
}

const SCRIPT_VALUES: Record<NonNullable<EditorMathStyle["script"]>, string> = {
  roman: "roman",
  script: "script",
  fraktur: "fraktur",
  doubleStruck: "double-struck",
  sansSerif: "sans-serif",
  monospace: "monospace",
};

function serializeRun(node: Extract<EditorMathNode, { kind: "text" }>): string {
  const style = node.style;
  const sty =
    style?.bold && style?.italic
      ? "bi"
      : style?.bold
        ? "b"
        : style?.italic
          ? "i"
          : undefined;
  // CT_RPR allows only one of m:scr / m:sty after m:lit and m:nor.
  const scriptStyle = style?.script
    ? namedValue("scr", SCRIPT_VALUES[style.script])
    : namedValue("sty", sty);
  const breakXml = style?.breakBefore
    ? `<m:brk${style.alignAt !== undefined ? ` m:val="${style.alignAt}"` : ""}/>`
    : style?.alignAt !== undefined
      ? "<m:aln/>"
      : "";
  const rPr = props(
    "rPr",
    `${style?.literal ? "<m:lit/>" : ""}${style?.normalText ? "<m:nor/>" : ""}${scriptStyle}${breakXml}`,
    node.unknownPr,
  );
  const wordParts: string[] = [];
  if (style?.fontFamily) {
    wordParts.push(
      `<w:rFonts w:ascii="${escapeXml(style.fontFamily)}" w:hAnsi="${escapeXml(style.fontFamily)}"/>`,
    );
  }
  if (style?.fontSize !== undefined && Number.isFinite(style.fontSize)) {
    const halfPoints = toHalfPoints(style.fontSize);
    if (halfPoints !== null)
      wordParts.push(`<w:sz w:val="${Math.max(2, halfPoints)}"/>`);
  }
  if (style?.color) {
    wordParts.push(
      `<w:color w:val="${escapeXml(style.color.replace(/^#/, "").toUpperCase())}"/>`,
    );
  }
  const wordPr = wordParts.length ? `<w:rPr>${wordParts.join("")}</w:rPr>` : "";
  return `<m:r>${rPr}${wordPr}<m:t xml:space="preserve">${escapeXml(node.value)}</m:t></m:r>`;
}

function scriptTag(
  sub: EditorMathNode[] | undefined,
  sup: EditorMathNode[] | undefined,
): string {
  return sub && sup ? "sSubSup" : sub ? "sSub" : "sSup";
}

function serializeNode(node: EditorMathNode): string {
  switch (node.kind) {
    case "text":
      return serializeRun(node);
    case "fraction": {
      const type =
        node.fractionType === "skew"
          ? "skw"
          : node.fractionType === "linear"
            ? "lin"
            : node.fractionType === "noBar" || node.bar === false
              ? "noBar"
              : node.fractionType === "bar"
                ? "bar"
                : undefined;
      const emitType =
        node.fractionType === undefined && node.bar === false ? "noBar" : type;
      return `<m:f>${props("fPr", namedValue("type", emitType), node.unknownPr)}<m:num>${content(node.numerator)}</m:num><m:den>${content(node.denominator)}</m:den></m:f>`;
    }
    case "radical": {
      // CT_Rad requires radPr?, deg (1..1), e; an empty deg with degHide is
      // how Word represents a square root without a visible index.
      const degree = node.degree ?? [];
      const degHide = node.degree ? node.hideDegree : true;
      return `<m:rad>${props("radPr", onOff("degHide", degHide), node.unknownPr)}<m:deg>${content(degree)}</m:deg><m:e>${content(node.radicand)}</m:e></m:rad>`;
    }
    case "script": {
      const hasPost = Boolean(node.subscript || node.superscript);
      if (!hasPost && !node.preSubscript && !node.preSuperscript) {
        return content(node.base);
      }
      const post = hasPost
        ? `<m:${scriptTag(node.subscript, node.superscript)}><m:e>${content(node.base)}</m:e>${node.subscript ? `<m:sub>${content(node.subscript)}</m:sub>` : ""}${node.superscript ? `<m:sup>${content(node.superscript)}</m:sup>` : ""}</m:${scriptTag(node.subscript, node.superscript)}>`
        : content(node.base);
      if (!node.preSubscript && !node.preSuperscript) return post;
      // CT_SPre order is sub, sup, e — not e first.
      return `<m:sPre>${props("sPrePr", "", node.unknownPr)}${node.preSubscript ? `<m:sub>${content(node.preSubscript)}</m:sub>` : ""}${node.preSuperscript ? `<m:sup>${content(node.preSuperscript)}</m:sup>` : ""}<m:e>${post}</m:e></m:sPre>`;
    }
    case "delimiter": {
      // CT_DPr order: begChr, sepChr, endChr, grow, shp, ctrlPr.
      const dPr = `${namedValue("begChr", node.begin)}${namedValue("sepChr", node.separator)}${namedValue("endChr", node.end)}${onOff("grow", node.grow === undefined ? undefined : node.grow)}`;
      return `<m:d>${props("dPr", dPr, node.unknownPr)}${node.children.map((part) => `<m:e>${content(part)}</m:e>`).join("")}</m:d>`;
    }
    case "accent": {
      if (node.groupChr) {
        return `<m:groupChr>${props("groupChrPr", `${namedValue("chr", node.accent)}${namedValue("pos", node.position)}`, node.unknownPr)}<m:e>${content(node.children)}</m:e></m:groupChr>`;
      }
      // CT_AccPr has only chr and ctrlPr; m:pos belongs to groupChrPr.
      return `<m:acc>${props("accPr", namedValue("chr", node.accent), node.unknownPr)}<m:e>${content(node.children)}</m:e></m:acc>`;
    }
    case "bar":
      return `<m:bar>${props("barPr", namedValue("pos", node.position === "bottom" ? "bot" : "top"), node.unknownPr)}<m:e>${content(node.children)}</m:e></m:bar>`;
    case "nary": {
      // CT_NaryPr order: chr, limLoc, grow, subHide, supHide, ctrlPr.
      const naryPr = `${namedValue("chr", node.operator)}${namedValue("limLoc", node.limitLocation)}${onOff("grow", node.grow === undefined ? undefined : node.grow)}${onOff("subHide", node.hideSubscript)}${onOff("supHide", node.hideSuperscript)}`;
      return `<m:nary>${props("naryPr", naryPr, node.unknownPr)}${node.subscript ? `<m:sub>${content(node.subscript)}</m:sub>` : ""}${node.superscript ? `<m:sup>${content(node.superscript)}</m:sup>` : ""}<m:e>${content(node.children)}</m:e></m:nary>`;
    }
    case "limit":
      return node.operator === "low"
        ? `<m:limLow><m:e>${content(node.base)}</m:e><m:lim>${content(node.limit)}</m:lim></m:limLow>`
        : `<m:limUpp><m:e>${content(node.base)}</m:e><m:lim>${content(node.limit)}</m:lim></m:limUpp>`;
    case "matrix": {
      // CT_MPr has no m:jc; matrix justification is carried by m:mcs.
      let mcsXml = "";
      if (node.columnJustifications?.length) {
        const groups: Array<{ count: number; jc: string }> = [];
        for (const jc of node.columnJustifications) {
          const last = groups.at(-1);
          if (last && last.jc === jc) last.count += 1;
          else groups.push({ count: 1, jc });
        }
        mcsXml = `<m:mcs>${groups
          .map(
            (group) =>
              `<m:mc><m:mcPr><m:count m:val="${group.count}"/><m:mcJc m:val="${group.jc}"/></m:mcPr></m:mc>`,
          )
          .join("")}</m:mcs>`;
      }
      const mPrInner = `${namedValue("baseJc", node.baseJustification)}${onOff("plcHide", node.hidePlaceholders)}${namedValue("rSpRule", node.rowSpacingRule)}${namedValue("cGpRule", node.columnGapRule)}${namedValue("rSp", node.rowGap)}${namedValue("cSp", node.columnGap)}${mcsXml}`;
      return `<m:m>${props("mPr", mPrInner, node.unknownPr)}${node.rows.map((row) => `<m:mr>${row.map((cell) => `<m:e>${content(cell)}</m:e>`).join("")}</m:mr>`).join("")}</m:m>`;
    }
    case "equationArray": {
      const rowXml = node.rows
        .map((row, rowIndex): string => {
          const starts = node.columnStarts?.[rowIndex] ?? [];
          const parts: string[] = [];
          row.forEach((child, index): void => {
            if (starts.includes(index)) {
              parts.push(`<m:r><m:t xml:space="preserve">&amp;</m:t></m:r>`);
            }
            parts.push(content([child]));
          });
          if (node.numbered && rowIndex === node.rows.length - 1) {
            parts.push(`<m:r><m:t xml:space="preserve">#</m:t></m:r>`);
            if (node.equationNumber) {
              parts.push(
                `<m:r><m:t xml:space="preserve">${escapeXml(node.equationNumber)}</m:t></m:r>`,
              );
            }
          }
          return `<m:e>${parts.join("")}</m:e>`;
        })
        .join("");
      // CT_EqArrPr: baseJc, maxDist (on/off), objDist, rSpRule, rSp, ctrlPr.
      const eqArrPr = `${namedValue("baseJc", node.baseJustification)}${onOff("maxDist", node.justify)}${namedValue("objDist", node.objectDistance)}${namedValue("rSpRule", node.maxDistanceRule)}${node.maxDistance !== undefined ? namedValue("rSp", node.maxDistance) : ""}`;
      return `<m:eqArr>${props("eqArrPr", eqArrPr, node.unknownPr)}${rowXml}</m:eqArr>`;
    }
    case "box": {
      if (node.hidden) {
        return `<m:phant>${props("phantPr", `${onOff("show", node.showPhantom)}${onOff("zeroWid", node.phantomZero?.width)}${onOff("zeroAsc", node.phantomZero?.ascent)}${onOff("zeroDesc", node.phantomZero?.descent)}`, node.unknownPr)}<m:e>${content(node.children)}</m:e></m:phant>`;
      }
      if (node.border) {
        const sides = node.borderSides;
        const strike = node.borderStrike;
        return `<m:borderBox>${props("borderBoxPr", `${onOff("hideTop", sides?.top === false)}${onOff("hideBot", sides?.bottom === false)}${onOff("hideLeft", sides?.left === false)}${onOff("hideRight", sides?.right === false)}${onOff("strikeH", strike?.horizontal)}${onOff("strikeV", strike?.vertical)}${onOff("strikeBLTR", strike?.diagonalUp)}${onOff("strikeTLBR", strike?.diagonalDown)}`, node.unknownPr)}<m:e>${content(node.children)}</m:e></m:borderBox>`;
      }
      return `<m:box><m:e>${content(node.children)}</m:e></m:box>`;
    }
    case "function":
      return `<m:func>${props("funcPr", "", node.unknownPr)}<m:fName>${content(node.name)}</m:fName><m:e>${content(node.argument)}</m:e></m:func>`;
    case "group":
      return content(node.children);
    case "raw":
      return node.xml;
  }
}

const MATH_NS = "http://schemas.openxmlformats.org/officeDocument/2006/math";
const WORD_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

export function serializeMathExpression(
  expression: EditorMathExpression,
): string {
  // A freshly generated document.xml may not declare the math namespace; the
  // element carries its own declaration so canonical export stays parseable.
  const mathXml = (nodes: EditorMathNode[]): string =>
    `<m:oMath xmlns:m="${MATH_NS}" xmlns:w="${WORD_NS}">${content(nodes)}</m:oMath>`;
  if (!expression.display) return mathXml(expression.children);
  const paraPr = expression.displayAlignment
    ? `<m:oMathParaPr><m:jc${attr("val", expression.displayAlignment)}/></m:oMathParaPr>`
    : "";
  const equations =
    expression.equations && expression.equations.length > 0
      ? expression.equations
      : [expression.children];
  return `<m:oMathPara xmlns:m="${MATH_NS}" xmlns:w="${WORD_NS}">${paraPr}${equations.map(mathXml).join("")}</m:oMathPara>`;
}
