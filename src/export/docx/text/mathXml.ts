import type { EditorMathExpression, EditorMathNode } from "@/core/model.js";
import { escapeXml } from "@/export/docx/xmlUtils.js";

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

function serializeRun(node: Extract<EditorMathNode, { kind: "text" }>): string {
  const style = node.style;
  const rPr = props(
    "rPr",
    `${namedValue("sty", style?.bold && style?.italic ? "bi" : style?.bold ? "b" : style?.italic ? "i" : undefined)}${namedValue("scr", style?.script)}${style?.normalText ? "<m:nor/>" : ""}`,
    node.unknownPr,
  );
  return `<m:r>${rPr}<m:t xml:space="preserve">${escapeXml(node.value)}</m:t></m:r>`;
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
      // An untouched bar fraction has no m:fPr in Word; keep it that way.
      const emitType =
        node.fractionType === undefined && node.bar === false ? "noBar" : type;
      return `<m:f>${props("fPr", namedValue("type", emitType), node.unknownPr)}<m:num>${content(node.numerator)}</m:num><m:den>${content(node.denominator)}</m:den></m:f>`;
    }
    case "radical":
      return `<m:rad>${props("radPr", onOff("degHide", node.hideDegree), node.unknownPr)}${node.degree ? `<m:deg>${content(node.degree)}</m:deg>` : ""}<m:e>${content(node.radicand)}</m:e></m:rad>`;
    case "script": {
      const post = `<m:${scriptTag(node.subscript, node.superscript)}><m:e>${content(node.base)}</m:e>${node.subscript ? `<m:sub>${content(node.subscript)}</m:sub>` : ""}${node.superscript ? `<m:sup>${content(node.superscript)}</m:sup>` : ""}</m:${scriptTag(node.subscript, node.superscript)}>`;
      if (!node.preSubscript && !node.preSuperscript) return post;
      return `<m:sPre><m:e>${post}</m:e>${node.preSubscript ? `<m:sub>${content(node.preSubscript)}</m:sub>` : ""}${node.preSuperscript ? `<m:sup>${content(node.preSuperscript)}</m:sup>` : ""}</m:sPre>`;
    }
    case "delimiter":
      return `<m:d>${props("dPr", `${namedValue("begChr", node.begin)}${namedValue("endChr", node.end)}${namedValue("sepChr", node.separator)}${onOff("grow", node.grow === undefined ? undefined : node.grow)}${namedValue("maxSz", node.maxSize)}${namedValue("minSz", node.minSize)}${namedValue("loc", node.location)}${namedValue("align", node.alignment)}`, node.unknownPr)}${node.children.map((part) => `<m:e>${content(part)}</m:e>`).join("")}</m:d>`;
    case "accent":
      return `<m:acc>${props("accPr", `${namedValue("chr", node.accent)}${namedValue("pos", node.position)}`, node.unknownPr)}<m:e>${content(node.children)}</m:e></m:acc>`;
    case "bar":
      return `<m:bar>${props("barPr", namedValue("pos", node.position === "bottom" ? "bot" : "top"), node.unknownPr)}<m:e>${content(node.children)}</m:e></m:bar>`;
    case "nary":
      return `<m:nary>${props("naryPr", `${namedValue("chr", node.operator)}${onOff("grow", node.grow === undefined ? undefined : node.grow)}${namedValue("limLoc", node.limitLocation)}${onOff("subHide", node.hideSubscript)}${onOff("supHide", node.hideSuperscript)}`, node.unknownPr)}${node.subscript ? `<m:sub>${content(node.subscript)}</m:sub>` : ""}${node.superscript ? `<m:sup>${content(node.superscript)}</m:sup>` : ""}<m:e>${content(node.children)}</m:e></m:nary>`;
    case "limit":
      return node.operator === "low"
        ? `<m:limLow><m:e>${content(node.base)}</m:e><m:lim>${content(node.limit)}</m:lim></m:limLow>`
        : `<m:limUpp><m:e>${content(node.base)}</m:e><m:lim>${content(node.limit)}</m:lim></m:limUpp>`;
    case "matrix":
      return `<m:m>${props("mPr", namedValue("jc", node.alignment), node.unknownPr)}${node.rows.map((row) => `<m:mr>${row.map((cell) => `<m:e>${content(cell)}</m:e>`).join("")}</m:mr>`).join("")}</m:m>`;
    case "equationArray":
      return `<m:eqArr>${props("eqArrPr", `${namedValue("defJc", node.alignment)}${onOff("useJust", node.justify)}${namedValue("maxDist", node.maxDistance)}${namedValue("minDist", node.minDistance)}`, node.unknownPr)}${node.rows.map((row) => `<m:e>${content(row)}</m:e>`).join("")}</m:eqArr>`;
    case "box": {
      if (node.hidden) {
        return `<m:phant>${props("phantPr", `${onOff("show", node.showPhantom)}${onOff("zeroWid", node.phantomZero?.width)}${onOff("zeroAsc", node.phantomZero?.ascent)}${onOff("zeroDesc", node.phantomZero?.descent)}`, node.unknownPr)}<m:e>${content(node.children)}</m:e></m:phant>`;
      }
      if (node.border) {
        const sides = node.borderSides;
        const strike = node.borderStrike;
        return `<m:borderBox>${props("borderBoxPr", `${onOff("top", sides?.top)}${onOff("bottom", sides?.bottom)}${onOff("left", sides?.left)}${onOff("right", sides?.right)}${onOff("strikeH", strike?.horizontal)}${onOff("strikeV", strike?.vertical)}${onOff("strikeUp", strike?.diagonalUp)}${onOff("strikeDown", strike?.diagonalDown)}`, node.unknownPr)}<m:e>${content(node.children)}</m:e></m:borderBox>`;
      }
      return `<m:box><m:e>${content(node.children)}</m:e></m:box>`;
    }
    case "group":
      return content(node.children);
    case "raw":
      return node.xml;
  }
}

export function serializeMathExpression(
  expression: EditorMathExpression,
): string {
  const math = `<m:oMath>${content(expression.children)}</m:oMath>`;
  return expression.display ? `<m:oMathPara>${math}</m:oMathPara>` : math;
}
