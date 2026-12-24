/**
 * OX-020 slice A — preservation-first inventory of DrawingML scene-graph
 * objects. This is a *static audit*, not a typed projection or a fidelity
 * claim: it records what a story contains, its geometry and relationship
 * closure, so later typed work can be measured against a stable baseline.
 *
 * The inventory never fetches external targets and never mutates source XML.
 */
import { DOMParser, type Element as XmlElement } from "@xmldom/xmldom";

export const DRAWING_NS =
  "http://schemas.openxmlformats.org/drawingml/2006/main";
export const WORD_NS =
  "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
export const PICTURE_NS =
  "http://schemas.openxmlformats.org/drawingml/2006/picture";
export const CHART_NS =
  "http://schemas.openxmlformats.org/drawingml/2006/chart";
export const CHART_EX_NS =
  "http://schemas.microsoft.com/office/drawing/2014/chartex";
export const DIAGRAM_NS =
  "http://schemas.openxmlformats.org/drawingml/2006/diagram";
export const WPS_NS =
  "http://schemas.microsoft.com/office/word/2010/wordprocessingShape";
export const REL_NS =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

export type DrawingSceneKind =
  | "image"
  | "shape"
  | "textBox"
  | "group"
  | "connector"
  | "chart"
  | "diagram"
  | "ink"
  | "embedded"
  | "vml"
  | "opaque";

export interface DrawingGeometry {
  widthEmu?: number;
  heightEmu?: number;
  rotation?: number;
  flipH?: boolean;
  flipV?: boolean;
}

export interface DrawingSceneObject {
  kind: DrawingSceneKind;
  /** Document-order ordinal across all drawing objects in the story. */
  ordinal: number;
  /** Stable expanded-name signature; not a digest or a visual equivalence proof. */
  signature: string;
  geometry: DrawingGeometry;
  relationshipIds: string[];
  /** True when no typed editor projection exists for this object yet. */
  preserveOnly: boolean;
}

const children = (element: XmlElement): XmlElement[] =>
  Array.from(element.childNodes).filter(
    (node): node is XmlElement => node.nodeType === 1,
  );

function descendant(
  element: XmlElement,
  namespace: string,
  localName: string,
): XmlElement | undefined {
  return element.getElementsByTagNameNS(namespace, localName)[0];
}

function numberAttribute(
  element: XmlElement | undefined,
  name: string,
): number | undefined {
  const value = element?.getAttribute(name);
  if (value === undefined || value === "" || !Number.isFinite(Number(value))) {
    return undefined;
  }
  return Number(value);
}

function booleanAttribute(
  element: XmlElement | undefined,
  name: string,
): boolean | undefined {
  const value = element?.getAttribute(name);
  return value === undefined ? undefined : value === "1" || value === "true";
}

function signatureOf(element: XmlElement): string {
  const attrs = Array.from(element.attributes)
    .filter((attribute) => attribute.prefix !== "xmlns")
    .map((attribute) =>
      [attribute.namespaceURI ?? "", attribute.localName, attribute.value].join(
        "|",
      ),
    )
    .sort();
  return JSON.stringify([
    element.namespaceURI ?? "",
    element.localName,
    attrs,
    children(element).map(signatureOf),
  ]);
}

function classify(element: XmlElement): DrawingSceneKind {
  const self = (namespace: string, localName: string): boolean =>
    element.namespaceURI === namespace && element.localName === localName;
  if (self(DRAWING_NS, "grpSp")) return "group";
  if (self(DRAWING_NS, "cxnSp")) return "connector";
  if (self(DRAWING_NS, "sp")) return "shape";
  if (self(PICTURE_NS, "pic")) return "image";
  if (self(WPS_NS, "wsp")) {
    return descendant(element, WORD_NS, "txbxContent") ? "textBox" : "shape";
  }
  if (self(WORD_NS, "object")) return "embedded";
  if (self(WORD_NS, "pict")) {
    return descendant(element, "urn:schemas-microsoft-com:vml", "imagedata")
      ? "image"
      : "vml";
  }
  if (!self(WORD_NS, "drawing")) {
    return "opaque";
  }
  if (descendant(element, DIAGRAM_NS, "relIds")) return "diagram";
  if (descendant(element, CHART_NS, "chart")) return "chart";
  if (descendant(element, CHART_EX_NS, "chart")) return "chart";
  const data = element.getElementsByTagNameNS(DRAWING_NS, "graphicData")[0];
  const uri = data?.getAttribute("uri") ?? "";
  if (uri === CHART_EX_NS) return "chart";
  if (/ink/i.test(uri)) return "ink";
  if (descendant(element, DRAWING_NS, "grpSp")) return "group";
  if (descendant(element, DRAWING_NS, "cxnSp")) return "connector";
  if (descendant(element, PICTURE_NS, "pic")) return "image";
  if (descendant(element, WPS_NS, "wsp")) {
    return descendant(element, WORD_NS, "txbxContent") ? "textBox" : "shape";
  }
  return uri ? "opaque" : "shape";
}

function geometryOf(element: XmlElement): DrawingGeometry {
  const extent = descendant(
    element,
    "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing",
    "extent",
  );
  const transform = descendant(element, DRAWING_NS, "xfrm");
  return {
    ...(numberAttribute(extent, "cx") !== undefined
      ? { widthEmu: numberAttribute(extent, "cx") }
      : {}),
    ...(numberAttribute(extent, "cy") !== undefined
      ? { heightEmu: numberAttribute(extent, "cy") }
      : {}),
    ...(numberAttribute(transform, "rot") !== undefined
      ? { rotation: numberAttribute(transform, "rot") }
      : {}),
    ...(booleanAttribute(transform, "flipH") !== undefined
      ? { flipH: booleanAttribute(transform, "flipH") }
      : {}),
    ...(booleanAttribute(transform, "flipV") !== undefined
      ? { flipV: booleanAttribute(transform, "flipV") }
      : {}),
  };
}

function relationshipIdsOf(element: XmlElement): string[] {
  const ids = new Set<string>();
  for (const node of [
    element,
    ...Array.from(element.getElementsByTagName("*")),
  ]) {
    for (const attribute of Array.from(node.attributes)) {
      if (
        attribute.namespaceURI === REL_NS &&
        attribute.value &&
        /^rId\d+$/.test(attribute.value)
      ) {
        ids.add(attribute.value);
      }
    }
  }
  return [...ids].sort();
}

/** Inventory all drawing objects under `storyXml` (a full Word story part). */
export function inventoryDrawingScene(storyXml: string): DrawingSceneObject[] {
  let parsed: ReturnType<DOMParser["parseFromString"]>;
  try {
    parsed = new DOMParser().parseFromString(storyXml, "application/xml");
  } catch {
    return [];
  }
  if (parsed.getElementsByTagName("parsererror").length > 0) return [];
  const results: DrawingSceneObject[] = [];
  const roots = new Set<XmlElement>();
  for (const name of ["drawing", "pict", "object"]) {
    for (const element of Array.from(
      parsed.getElementsByTagNameNS(WORD_NS, name),
    )) {
      roots.add(element);
    }
  }
  const ordered = [...roots].sort((a, b) => {
    const ap = a.compareDocumentPosition(b);
    return ap & 4 ? -1 : ap & 2 ? 1 : 0;
  });
  const add = (element: XmlElement, kind: DrawingSceneKind): void => {
    results.push({
      kind,
      ordinal: results.length,
      signature: signatureOf(element),
      geometry: geometryOf(element),
      relationshipIds: relationshipIdsOf(element),
      // Images and simple text boxes already have typed paths; everything
      // else stays preserve-only until a typed projection is evidenced.
      preserveOnly: !["image", "textBox", "shape"].includes(kind),
    });
  };
  for (const element of ordered) {
    const kind = classify(element);
    if (kind === "opaque") continue;
    add(element, kind);
    // Connectors and graphic frames are first-class scene nodes even when they
    // live inside a group wrapper. The group itself is already counted above.
    const nested = [
      ...Array.from(element.getElementsByTagNameNS(DRAWING_NS, "cxnSp")),
      ...Array.from(element.getElementsByTagNameNS(DRAWING_NS, "graphicFrame")),
    ];
    for (const child of nested) {
      const childKind = classify(child);
      if (childKind !== "opaque") add(child, childKind);
    }
  }
  return results;
}
