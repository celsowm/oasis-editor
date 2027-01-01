import type { Element as XmlElement } from "@xmldom/xmldom";
import { vmlOfficeAttribute } from "./vmlHorizontalRule.js";

const VML_NS = "urn:schemas-microsoft-com:vml";
const OFFICE_NS = "urn:schemas-microsoft-com:office:office";
const WORD_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const SIMPLE_SHAPES = new Set(["rect", "oval", "roundrect"]);

function directChildren(element: XmlElement): XmlElement[] {
  const result: XmlElement[] = [];
  for (let index = 0; index < element.childNodes.length; index += 1) {
    const node = element.childNodes[index];
    if (node?.nodeType === node.ELEMENT_NODE) {
      result.push(node as XmlElement);
    }
  }
  return result;
}

function hasDescendant(
  element: XmlElement,
  namespace: string,
  localName: string,
): boolean {
  return element.getElementsByTagNameNS(namespace, localName).length > 0;
}

/**
 * Find a simple legacy VML shape (`v:rect`, `v:oval`, `v:roundrect`) that can
 * be projected into an editable DrawingML shape. Shapes with unsupported
 * content (pictures, text boxes, OLE, signature lines, gradients or hidden and
 * flipped transforms) stay opaque so source-backed export can retain them.
 */
export function findVmlSimpleShape(pict: XmlElement): XmlElement | undefined {
  const shapes = directChildren(pict).filter(
    (child) =>
      child.namespaceURI === VML_NS && SIMPLE_SHAPES.has(child.localName ?? ""),
  );
  if (shapes.length !== 1) return undefined;
  const shape = shapes[0]!;

  if (shape.localName === "rect" && vmlOfficeAttribute(shape, "hr") !== null) {
    return undefined;
  }
  if (
    hasDescendant(shape, VML_NS, "imagedata") ||
    hasDescendant(shape, VML_NS, "textbox") ||
    hasDescendant(shape, WORD_NS, "txbxContent") ||
    hasDescendant(shape, OFFICE_NS, "OLEObject") ||
    hasDescendant(shape, OFFICE_NS, "signatureline")
  ) {
    return undefined;
  }
  const style = shape.getAttribute("style") ?? "";
  if (
    /(?:^|;)\s*(?:visibility\s*:\s*hidden|mso-hide\s*:\s*all|flip\s*:)/i.test(
      style,
    )
  ) {
    return undefined;
  }
  for (const child of directChildren(shape)) {
    if (child.namespaceURI !== VML_NS) continue;
    if (child.localName === "fill") {
      const fillType = child.getAttribute("type")?.trim().toLowerCase();
      if (fillType && fillType !== "solid") return undefined;
      if (
        child.getAttribute("src") ||
        child.getAttribute("o:relid") ||
        child.getAttribute("r:id")
      ) {
        return undefined;
      }
      continue;
    }
    if (child.localName === "stroke") continue;
    return undefined;
  }
  return shape;
}
