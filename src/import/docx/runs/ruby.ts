import { XMLSerializer, type Element as XmlElement } from "@xmldom/xmldom";
import type { EditorRubyAlign, EditorTextStyle } from "@/core/model.js";
import { getMarkupCompatibleChildren } from "../markupCompatibility.js";
import {
  getAttributeValue,
  getFirstChildByTagNameNS,
  WORD_NS,
} from "../xmlHelpers.js";
import { parseRunStyle } from "../runStyle.js";
import { readRunText } from "./runText.js";
import type { ImportedRun, RunImportContext } from "./types.js";

const ALIGNS: readonly EditorRubyAlign[] = [
  "center",
  "distributeLetter",
  "distributeSpace",
  "left",
  "right",
  "rightVertical",
];

function hasOnlyNamespaceAttributes(element: XmlElement | null): boolean {
  return (
    !element ||
    Array.from(element.attributes).every((attribute) =>
      attribute.name.startsWith("xmlns"),
    )
  );
}

// Unknown run properties are retained as source markup rather than discarded
// when a guide is edited. The editable subset can be expanded independently.
function editableRunProperties(properties: XmlElement | null): boolean {
  if (!properties) return true;
  if (!hasOnlyNamespaceAttributes(properties)) return false;
  const known = new Set([
    "b",
    "bCs",
    "i",
    "iCs",
    "sz",
    "color",
    "u",
    "strike",
    "rFonts",
    "lang",
  ]);
  const children = getMarkupCompatibleChildren(properties);
  const onOff = (element: XmlElement): boolean =>
    !["0", "false", "off"].includes(
      (getAttributeValue(element, "val") ?? "1").toLowerCase(),
    );
  return children.every(
    (child) =>
      child.namespaceURI === WORD_NS &&
      known.has(child.localName ?? "") &&
      children.filter(
        (other) =>
          other.namespaceURI === WORD_NS && other.localName === child.localName,
      ).length === 1 &&
      (!["bCs", "iCs"].includes(child.localName ?? "") ||
        children.some(
          (other) =>
            other.namespaceURI === WORD_NS &&
            other.localName === child.localName?.slice(0, -2) &&
            onOff(other) === onOff(child),
        )) &&
      getMarkupCompatibleChildren(child).length === 0 &&
      Array.from(child.attributes).every(
        (attribute) =>
          attribute.name.startsWith("xmlns") ||
          (attribute.namespaceURI === WORD_NS &&
            ["val", "ascii", "hAnsi", "eastAsia", "cs", "bidi"].includes(
              attribute.localName ?? "",
            )),
      ),
  );
}

/** Project both rows while keeping the original subtree for unsupported markup. */
export function parseRubyRun(
  ruby: XmlElement,
  outerRun: XmlElement,
  context: RunImportContext,
  inherited?: EditorTextStyle,
): ImportedRun {
  const props = getFirstChildByTagNameNS(ruby, WORD_NS, "rubyPr");
  const base = getFirstChildByTagNameNS(ruby, WORD_NS, "rubyBase");
  const reading = getFirstChildByTagNameNS(ruby, WORD_NS, "rt");
  const row = (
    container: XmlElement | null,
  ): {
    text: string;
    style?: EditorTextStyle;
    simple: boolean;
    spans: Array<{ text: string; styles?: EditorTextStyle }>;
  } => {
    if (!container) return { text: "", simple: false, spans: [] };
    const children = getMarkupCompatibleChildren(container);
    const runs = children.filter(
      (child) => child.namespaceURI === WORD_NS && child.localName === "r",
    );
    let text = "";
    const visit = (element: XmlElement): void => {
      const part = readRunText(element);
      if (part !== undefined) text += part;
      else if (!(
        element.namespaceURI === WORD_NS && element.localName === "rPr"
      )) {
        for (const child of getMarkupCompatibleChildren(element)) visit(child);
      }
    };
    for (const child of children) visit(child);
    const spans = runs.map((run) => {
      const originalText = text;
      text = "";
      visit(run);
      const runText = text;
      text = originalText;
      return {
        text: runText,
        styles: parseRunStyle(
          getFirstChildByTagNameNS(run, WORD_NS, "rPr"),
          context.theme,
        ),
      };
    });
    const style = spans[0]?.styles;
    const simple =
      runs.length > 0 &&
      children.length === runs.length &&
      hasOnlyNamespaceAttributes(container) &&
      runs.every(
        (run) =>
          hasOnlyNamespaceAttributes(run) &&
          getMarkupCompatibleChildren(run).filter(
            (child) =>
              child.namespaceURI === WORD_NS && child.localName === "rPr",
          ).length <= 1 &&
          editableRunProperties(
            getFirstChildByTagNameNS(run, WORD_NS, "rPr"),
          ) &&
          getMarkupCompatibleChildren(run).every(
            (child) =>
              (child.namespaceURI === WORD_NS && child.localName === "rPr") ||
              (child.namespaceURI === WORD_NS &&
                child.localName === "t" &&
                Array.from(child.attributes).every(
                  (attribute) =>
                    attribute.name.startsWith("xmlns") ||
                    attribute.name === "xml:space",
                )),
          ),
      );
    return { text, style, simple, spans };
  };
  const baseRow = row(base);
  const readingRow = row(reading);
  const value = (name: string): string | null =>
    getAttributeValue(getFirstChildByTagNameNS(props, WORD_NS, name), "val");
  const points = (name: string, fallback: number): number => {
    const raw = value(name);
    const n = raw === null || raw.trim() === "" ? NaN : Number(raw);
    return Number.isFinite(n) && n >= 0 ? n / 2 : fallback;
  };
  const baseSize = points(
    "hpsBaseText",
    (baseRow.style?.fontSize ?? inherited?.fontSize ?? 16) * 0.75,
  );
  const size = points("hps", Math.max(1, baseSize / 2));
  const alignment = value("rubyAlign");
  const knownProperties = new Set([
    "rubyAlign",
    "hps",
    "hpsRaise",
    "hpsBaseText",
    "lid",
  ]);
  const propertyChildren = props ? getMarkupCompatibleChildren(props) : [];
  const validProperties = propertyChildren.every((child) => {
    if (
      child.namespaceURI !== WORD_NS ||
      !knownProperties.has(child.localName ?? "")
    )
      return false;
    if (
      propertyChildren.filter(
        (other) =>
          other.namespaceURI === WORD_NS && other.localName === child.localName,
      ).length !== 1
    )
      return false;
    if (
      !Array.from(child.attributes).every(
        (attribute) =>
          attribute.name.startsWith("xmlns") ||
          (attribute.namespaceURI === WORD_NS && attribute.localName === "val"),
      )
    )
      return false;
    const raw = getAttributeValue(child, "val");
    if (raw === null || raw === "") return false;
    if (child.localName === "rubyAlign")
      return ALIGNS.includes(raw as EditorRubyAlign);
    if (child.localName === "lid") return true;
    return (
      /^\d+$/.test(raw) &&
      Number(raw) <= 3168 &&
      (child.localName === "hpsRaise" || Number(raw) > 0)
    );
  });
  const simple =
    baseRow.simple &&
    readingRow.simple &&
    hasOnlyNamespaceAttributes(outerRun) &&
    hasOnlyNamespaceAttributes(ruby) &&
    hasOnlyNamespaceAttributes(props) &&
    editableRunProperties(getFirstChildByTagNameNS(outerRun, WORD_NS, "rPr")) &&
    getMarkupCompatibleChildren(ruby).filter(
      (child) =>
        child.namespaceURI === WORD_NS && child.localName === "rubyBase",
    ).length === 1 &&
    getMarkupCompatibleChildren(ruby).filter(
      (child) => child.namespaceURI === WORD_NS && child.localName === "rt",
    ).length === 1 &&
    getMarkupCompatibleChildren(ruby).filter(
      (child) => child.namespaceURI === WORD_NS && child.localName === "rubyPr",
    ).length <= 1 &&
    getMarkupCompatibleChildren(ruby).every(
      (child) =>
        child.namespaceURI === WORD_NS &&
        ["rubyPr", "rubyBase", "rt"].includes(child.localName ?? ""),
    ) &&
    (!props || validProperties);
  const serializer = new XMLSerializer();
  const outerProperties = getFirstChildByTagNameNS(outerRun, WORD_NS, "rPr");
  const sourceRun = outerRun.cloneNode(false) as XmlElement;
  if (outerProperties) sourceRun.appendChild(outerProperties.cloneNode(true));
  sourceRun.appendChild(ruby.cloneNode(true));
  const sourceXml = serializer.serializeToString(sourceRun);
  const lang = value("lid");
  return {
    text: baseRow.text,
    styles: { ...inherited, ...baseRow.style },
    rubySourceXml: sourceXml,
    ruby: {
      ruby: readingRow.text,
      align: ALIGNS.includes(alignment as EditorRubyAlign)
        ? (alignment as EditorRubyAlign)
        : "center",
      size,
      raise: points("hpsRaise", baseSize * 0.8 + size * 0.2),
      baseSize,
      ...(lang ? { lang } : {}),
      ...(readingRow.style ? { styles: readingRow.style } : {}),
      ...(baseRow.simple && baseRow.spans.length > 1
        ? {
            baseRuns: baseRow.spans.map((span) => ({
              ...span,
              styles: { ...inherited, ...span.styles },
            })),
          }
        : {}),
      ...(readingRow.simple && readingRow.spans.length > 1
        ? {
            readingRuns: readingRow.spans.map((span) => ({
              ...span,
              styles: { ...inherited, ...span.styles },
            })),
          }
        : {}),
      ...(!simple ? { restricted: true } : {}),
    },
  };
}
