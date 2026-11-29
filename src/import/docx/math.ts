import { XMLSerializer, type Element as XmlElement } from "@xmldom/xmldom";
import type { EditorMathExpression, EditorMathNode } from "@/core/model.js";

export const MATH_NS =
  "http://schemas.openxmlformats.org/officeDocument/2006/math";

const serializer = new XMLSerializer();

function children(
  element: XmlElement | undefined,
  name?: string,
): XmlElement[] {
  const result: XmlElement[] = [];
  if (!element) return result;
  for (let index = 0; index < element.childNodes.length; index += 1) {
    const node = element.childNodes[index];
    if (
      node?.nodeType === node.ELEMENT_NODE &&
      (node as XmlElement).namespaceURI === MATH_NS &&
      (!name || (node as XmlElement).localName === name)
    ) {
      result.push(node as XmlElement);
    }
  }
  return result;
}

function child(
  element: XmlElement | undefined,
  name: string,
): XmlElement | undefined {
  return children(element, name)[0];
}

function value(
  element: XmlElement | undefined,
  name: string,
): string | undefined {
  return (
    element?.getAttributeNS(MATH_NS, name) ??
    element?.getAttribute(`m:${name}`) ??
    element?.getAttribute(name) ??
    undefined
  );
}

function numeric(
  element: XmlElement | undefined,
  name: string,
): number | undefined {
  const raw = value(element, name);
  if (raw === undefined) return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function enabled(raw: string | undefined, defaultValue = false): boolean {
  if (raw === undefined) return defaultValue;
  return raw !== "0" && raw !== "false";
}

/** Unrecognised `m:*Pr` children are kept so export can reproduce them. */
function unknownProperties(
  pr: XmlElement | undefined,
  handled: readonly string[],
): string | undefined {
  if (!pr) return undefined;
  const xml = children(pr)
    .filter((element) => !handled.includes(element.localName ?? ""))
    .map((element) =>
      serializer.serializeToString(element).replace(/\s+xmlns:m="[^"]*"/g, ""),
    )
    .join("");
  return xml || undefined;
}

function sequence(element: XmlElement | undefined): EditorMathNode[] {
  return element ? children(element).map(parseNode) : [];
}

/**
 * `m:eqArr` rows use literal `&` for column breaks and a trailing `#` for
 * equation numbering. Neither is a math node, so they become layout metadata.
 */
function parseEquationRows(element: XmlElement): {
  rows: EditorMathNode[][];
  columnStarts: number[][];
  numbered: boolean;
} {
  let numbered = false;
  const rows: EditorMathNode[][] = [];
  const columnStarts: number[][] = [];
  for (const row of children(element, "e")) {
    const nodes: EditorMathNode[] = [];
    const starts: number[] = [];
    for (const node of children(row)) {
      const text =
        node.localName === "r" ? (child(node, "t")?.textContent ?? "") : "";
      if (!text.includes("&") && text.trim() !== "#") {
        nodes.push(parseNode(node));
        continue;
      }
      if (text.trim() === "#") {
        numbered = true;
        continue;
      }
      for (const char of text) {
        if (char === "&") {
          starts.push(nodes.length);
        } else {
          const last = nodes[nodes.length - 1];
          if (last?.kind === "text") last.value += char;
          else nodes.push({ kind: "text", value: char });
        }
      }
    }
    rows.push(nodes);
    columnStarts.push(starts);
  }
  return { rows, columnStarts, numbered };
}

function parseRun(element: XmlElement): EditorMathNode {
  const text = child(element, "t")?.textContent ?? "";
  const rPr = child(element, "rPr");
  const sty = value(child(rPr, "sty"), "val");
  const rawScript = value(child(rPr, "scr"), "val");
  const scr =
    rawScript === "double-struck"
      ? "doubleStruck"
      : rawScript === "sans-serif"
        ? "sansSerif"
        : rawScript;
  const style = rPr
    ? {
        ...(scr
          ? {
              script: scr as NonNullable<
                Extract<EditorMathNode, { kind: "text" }>["style"]
              >["script"],
            }
          : {}),
        ...(child(rPr, "nor") ? { normalText: true } : {}),
        ...(sty === "b" || sty === "bi" ? { bold: true } : {}),
        ...(sty === "i" || sty === "bi" ? { italic: true } : {}),
      }
    : undefined;
  const unknownPr = unknownProperties(rPr, ["sty", "scr", "nor", "b", "i"]);
  return {
    kind: "text",
    value: text,
    ...(style && Object.keys(style).length > 0 ? { style } : {}),
    ...(unknownPr ? { unknownPr } : {}),
  };
}

function parseScript(
  element: XmlElement,
  kind: "script",
  pre = false,
): EditorMathNode {
  const base = sequence(child(element, "e"));
  const sub = sequence(child(element, "sub"));
  const sup = sequence(child(element, "sup"));
  return {
    kind,
    base,
    ...(sub.length > 0 ? { [pre ? "preSubscript" : "subscript"]: sub } : {}),
    ...(sup.length > 0
      ? { [pre ? "preSuperscript" : "superscript"]: sup }
      : {}),
  };
}

function parseFraction(element: XmlElement): EditorMathNode {
  const pr = child(element, "fPr");
  const typeValue = value(child(pr, "type"), "val");
  const fractionType =
    typeValue === "noBar"
      ? "noBar"
      : typeValue === "skw"
        ? "skew"
        : typeValue === "lin"
          ? "linear"
          : "bar";
  return {
    kind: "fraction",
    numerator: sequence(child(element, "num")),
    denominator: sequence(child(element, "den")),
    fractionType,
    bar: fractionType === "bar",
    ...(unknownProperties(pr, ["type", "ctrlPr"])
      ? { unknownPr: unknownProperties(pr, ["type", "ctrlPr"]) }
      : {}),
  };
}

function parseNode(element: XmlElement): EditorMathNode {
  switch (element.localName) {
    case "r":
      return parseRun(element);
    case "f":
      return parseFraction(element);
    case "rad": {
      const pr = child(element, "radPr");
      return {
        kind: "radical",
        radicand: sequence(child(element, "e")),
        ...(child(element, "deg")
          ? { degree: sequence(child(element, "deg")) }
          : {}),
        hideDegree: enabled(value(child(pr, "degHide"), "val")),
        ...(unknownProperties(pr, ["degHide", "ctrlPr"])
          ? { unknownPr: unknownProperties(pr, ["degHide", "ctrlPr"]) }
          : {}),
      };
    }
    case "sSub":
    case "sSup":
    case "sSubSup":
      return parseScript(element, "script");
    case "sPre":
      return parseScript(element, "script", true);
    case "d": {
      const dPr = child(element, "dPr");
      const growValue = value(child(dPr, "grow"), "val");
      const location = value(child(dPr, "loc"), "val");
      const alignment = value(child(dPr, "align"), "val");
      return {
        kind: "delimiter",
        children: children(element, "e").map(sequence),
        ...(value(child(dPr, "begChr"), "val")
          ? { begin: value(child(dPr, "begChr"), "val") }
          : {}),
        ...(value(child(dPr, "endChr"), "val")
          ? { end: value(child(dPr, "endChr"), "val") }
          : {}),
        ...(value(child(dPr, "sepChr"), "val")
          ? { separator: value(child(dPr, "sepChr"), "val") }
          : {}),
        grow: growValue !== "0",
        ...(numeric(child(dPr, "maxSz"), "val") !== undefined
          ? { maxSize: numeric(child(dPr, "maxSz"), "val") }
          : {}),
        ...(numeric(child(dPr, "minSz"), "val") !== undefined
          ? { minSize: numeric(child(dPr, "minSz"), "val") }
          : {}),
        ...(location === "left" || location === "center" || location === "right"
          ? { location }
          : {}),
        ...(alignment === "left" ||
        alignment === "center" ||
        alignment === "right"
          ? { alignment }
          : {}),
        ...(unknownProperties(dPr, [
          "begChr",
          "endChr",
          "sepChr",
          "grow",
          "maxSz",
          "minSz",
          "loc",
          "align",
          "ctrlPr",
        ])
          ? {
              unknownPr: unknownProperties(dPr, [
                "begChr",
                "endChr",
                "sepChr",
                "grow",
                "maxSz",
                "minSz",
                "loc",
                "align",
                "ctrlPr",
              ]),
            }
          : {}),
      };
    }
    case "acc": {
      const pr = child(element, "accPr");
      const position = value(child(pr, "pos"), "val");
      return {
        kind: "accent",
        accent: value(child(pr, "chr"), "val") ?? "¯",
        children: sequence(child(element, "e")),
        ...(position ? { position } : {}),
        ...(unknownProperties(pr, ["chr", "pos", "ctrlPr"])
          ? { unknownPr: unknownProperties(pr, ["chr", "pos", "ctrlPr"]) }
          : {}),
      };
    }
    case "bar": {
      const pr = child(element, "barPr");
      const position = value(child(pr, "pos"), "val");
      return {
        kind: "bar",
        children: sequence(child(element, "e")),
        position:
          position === "bot" || position === "bottom" ? "bottom" : "top",
        ...(unknownProperties(pr, ["pos", "ctrlPr"])
          ? { unknownPr: unknownProperties(pr, ["pos", "ctrlPr"]) }
          : {}),
      };
    }
    case "nary": {
      const pr = child(element, "naryPr");
      const limLoc = value(child(pr, "limLoc"), "val");
      const growValue = value(child(pr, "grow"), "val");
      return {
        kind: "nary",
        operator: value(child(pr, "chr"), "val") ?? "∑",
        children: sequence(child(element, "e")),
        ...(children(element, "sub").length > 0
          ? { subscript: sequence(child(element, "sub")) }
          : {}),
        ...(children(element, "sup").length > 0
          ? { superscript: sequence(child(element, "sup")) }
          : {}),
        grow: growValue !== "0",
        ...(limLoc === "subSup" || limLoc === "undOvr"
          ? { limitLocation: limLoc }
          : {}),
        hideSubscript: enabled(value(child(pr, "subHide"), "val")),
        hideSuperscript: enabled(value(child(pr, "supHide"), "val")),
        ...(unknownProperties(pr, [
          "chr",
          "grow",
          "limLoc",
          "subHide",
          "supHide",
          "ctrlPr",
        ])
          ? {
              unknownPr: unknownProperties(pr, [
                "chr",
                "grow",
                "limLoc",
                "subHide",
                "supHide",
                "ctrlPr",
              ]),
            }
          : {}),
      };
    }
    case "limLow":
      return {
        kind: "limit",
        operator: "low",
        base: sequence(child(element, "e")),
        limit: sequence(child(element, "lim")),
      };
    case "limUpp":
      return {
        kind: "limit",
        operator: "upper",
        base: sequence(child(element, "e")),
        limit: sequence(child(element, "lim")),
      };
    case "m": {
      const pr = child(element, "mPr");
      const jc = value(child(pr, "jc"), "val");
      return {
        kind: "matrix",
        rows: children(element, "mr").map((row) =>
          children(row, "e").map(sequence),
        ),
        ...(jc === "left" || jc === "center" || jc === "right"
          ? { alignment: jc }
          : {}),
        ...(unknownProperties(pr, ["jc", "mc", "ctrlPr"])
          ? { unknownPr: unknownProperties(pr, ["jc", "mc", "ctrlPr"]) }
          : {}),
      };
    }
    case "eqArr": {
      const pr = child(element, "eqArrPr");
      const defJc = value(child(pr, "defJc"), "val");
      const parsed = parseEquationRows(element);
      const justification = children(pr, "jc").map((jc) => value(jc, "val"));
      const maxDistance = numeric(child(pr, "rSp"), "val");
      const justify = enabled(value(child(pr, "maxDist"), "val"));
      return {
        kind: "equationArray",
        rows: parsed.rows,
        columnStarts: parsed.columnStarts,
        numbered: parsed.numbered,
        ...(justification.length > 0
          ? {
              columnJustification: justification.map((jc) =>
                jc === "left" || jc === "right" ? jc : "center",
              ),
            }
          : {}),
        ...(defJc === "left" || defJc === "center" || defJc === "right"
          ? { alignment: defJc }
          : {}),
        justify,
        ...(maxDistance !== undefined ? { maxDistance } : {}),
        ...(numeric(child(pr, "minDist"), "val") !== undefined
          ? { minDistance: numeric(child(pr, "minDist"), "val") }
          : {}),
        ...(unknownProperties(pr, [
          "defJc",
          "jc",
          "useJust",
          "maxDist",
          "minDist",
          "rSp",
          "ctrlPr",
        ])
          ? {
              unknownPr: unknownProperties(pr, [
                "defJc",
                "jc",
                "useJust",
                "maxDist",
                "minDist",
                "ctrlPr",
              ]),
            }
          : {}),
      };
    }
    case "box":
      return {
        kind: "box",
        children: sequence(child(element, "e")),
      };
    case "borderBox": {
      const pr = child(element, "borderBoxPr");
      const sides = (name: string): boolean | undefined => {
        const raw = value(child(pr, name), "val");
        return raw === undefined ? undefined : enabled(raw);
      };
      const borderSides = {
        top: sides("hideTop") !== true,
        bottom: sides("hideBot") !== true,
        left: sides("hideLeft") !== true,
        right: sides("hideRight") !== true,
      };
      const borderStrike = {
        horizontal: sides("strikeH") ?? false,
        vertical: sides("strikeV") ?? false,
        diagonalUp: sides("strikeBLTR") ?? false,
        diagonalDown: sides("strikeTLBR") ?? false,
      };
      return {
        kind: "box",
        children: sequence(child(element, "e")),
        border: true,
        borderSides,
        borderStrike,
        ...(unknownProperties(pr, [
          "top",
          "bottom",
          "left",
          "right",
          "hideTop",
          "hideBot",
          "hideLeft",
          "hideRight",
          "strikeH",
          "strikeV",
          "strikeBLTR",
          "strikeTLBR",
          "ctrlPr",
        ])
          ? {
              unknownPr: unknownProperties(pr, [
                "top",
                "bottom",
                "left",
                "right",
                "hideTop",
                "hideBottom",
                "hideLeft",
                "hideRight",
                "strikeH",
                "strikeV",
                "strikeUp",
                "strikeDown",
                "ctrlPr",
              ]),
            }
          : {}),
      };
    }
    case "phant": {
      const pr = child(element, "phantPr");
      return {
        kind: "box",
        children: sequence(child(element, "e")),
        hidden: true,
        showPhantom: enabled(value(child(pr, "show"), "val")),
        phantomZero: {
          width: enabled(value(child(pr, "zeroWid"), "val")),
          ascent: enabled(value(child(pr, "zeroAsc"), "val")),
          descent: enabled(value(child(pr, "zeroDesc"), "val")),
        },
        ...(unknownProperties(pr, [
          "show",
          "zeroWid",
          "zeroAsc",
          "zeroDesc",
          "ctrlPr",
        ])
          ? {
              unknownPr: unknownProperties(pr, [
                "show",
                "zeroWid",
                "zeroAsc",
                "zeroDesc",
                "ctrlPr",
              ]),
            }
          : {}),
      };
    }
    case "groupChr": {
      const pr = child(element, "groupChrPr");
      const position = value(child(pr, "pos"), "val");
      return {
        kind: "accent",
        accent: value(child(pr, "chr"), "val") ?? "¯",
        children: sequence(child(element, "e")),
        ...(position ? { position } : {}),
        groupChr: true,
        ...(unknownProperties(pr, ["chr", "pos", "vertJc", "ctrlPr"])
          ? {
              unknownPr: unknownProperties(pr, [
                "chr",
                "pos",
                "vertJc",
                "ctrlPr",
              ]),
            }
          : {}),
      };
    }
    case "func":
      return {
        kind: "group",
        children: [
          ...sequence(child(element, "fName")),
          ...sequence(child(element, "e")),
        ],
      };
    default:
      return {
        kind: "raw",
        xml: serializer.serializeToString(element),
        fallbackText: element.textContent ?? "",
      };
  }
}

export function parseMathExpression(element: XmlElement): EditorMathExpression {
  const isDisplay = element.localName === "oMathPara";
  const root = isDisplay ? child(element, "oMath") : element;
  const mathPr = child(root, "mathPr");
  const displayJc = value(child(child(element, "oMathParaPr"), "jc"), "val");
  return {
    version: 1,
    children: root
      ? children(root)
          .filter((node) => node.localName !== "mathPr")
          .map(parseNode)
      : [],
    display: isDisplay,
    ...(displayJc === "centerGroup" ||
    displayJc === "center" ||
    displayJc === "left" ||
    displayJc === "right"
      ? { displayAlignment: displayJc }
      : {}),
    ...(mathPr ? { mathPrXml: serializer.serializeToString(mathPr) } : {}),
    sourceXml: serializer.serializeToString(element),
  };
}
