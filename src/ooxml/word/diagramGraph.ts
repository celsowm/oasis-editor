/**
 * OX-022 B1: read-only SmartArt data-part graph. The source OPC part remains
 * authoritative; this projection is not a layout or a serializer.
 */
import { DOMParser, type Element as XmlElement } from "@xmldom/xmldom";
import { DRAWING_NS } from "./drawingSceneInventory.js";

const DG = "http://schemas.openxmlformats.org/drawingml/2006/diagram";
const MAX_XML_LENGTH = 2_000_000;
const MAX_POINTS = 1000;
const MAX_CONNECTIONS = 4000;
const MAX_TEXT_LENGTH = 4096;

export interface DiagramPoint {
  readonly id: string;
  readonly type: string;
  readonly text: string;
}

export interface DiagramConnection {
  readonly id: string;
  readonly type: string;
  readonly sourceId: string;
  readonly destinationId: string;
  readonly sourceOrder?: number;
  readonly destinationOrder?: number;
}

export interface DiagramGraph {
  readonly points: readonly DiagramPoint[];
  readonly connections: readonly DiagramConnection[];
  readonly preserveOnly: true;
}

function children(element: XmlElement): XmlElement[] {
  return Array.from(element.childNodes).filter(
    (node): node is XmlElement => node.nodeType === 1,
  );
}

function named(
  element: XmlElement,
  namespace: string,
  name: string,
): XmlElement[] {
  return children(element).filter(
    (child) => child.namespaceURI === namespace && child.localName === name,
  );
}

function identifier(element: XmlElement, name: string): string | undefined {
  const value = element.getAttribute(name);
  return value && value.length <= 128 && value.trim() === value
    ? value
    : undefined;
}

// Undefined means absent; null means present but not a qualified unsigned int.
function order(
  element: XmlElement,
  name: string,
): number | undefined | null {
  if (!element.hasAttribute(name)) return undefined;
  const raw = element.getAttribute(name) ?? "";
  if (!/^\d+$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isInteger(value) && value <= 0xffffffff ? value : null;
}

function pointText(point: XmlElement): string | undefined {
  const bodies = named(point, DG, "t");
  if (bodies.length > 1) return undefined;
  const body = bodies[0];
  if (!body) return "";
  const paragraphs = named(body, DRAWING_NS, "p");
  const text = paragraphs
    .map((paragraph) =>
      children(paragraph)
        .filter((child) => child.namespaceURI === DRAWING_NS)
        .map((child) => {
          if (child.localName === "br") return "\n";
          if (child.localName !== "r" && child.localName !== "fld") {
            return "";
          }
          return named(child, DRAWING_NS, "t")
            .map((run) => run.textContent ?? "")
            .join("");
        })
        .join(""),
    )
    .join("\n");
  return text.length <= MAX_TEXT_LENGTH ? text : undefined;
}

/**
 * Read direct ptLst/cxnLst entries, preserving document order and identifiers.
 * Refuse incomplete identities, dangling edges and oversized input instead of
 * returning a truncated graph. Cycles and presentation relationships are kept:
 * a subsequent layout qualifier must decide which graph it can render.
 */
export function projectDiagramGraph(xml: string): DiagramGraph | undefined {
  if (xml.length > MAX_XML_LENGTH || /<!DOCTYPE/i.test(xml)) return undefined;
  try {
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    if (doc.getElementsByTagName("parsererror").length > 0) return undefined;
    const root = doc.documentElement;
    if (!root || root.namespaceURI !== DG || root.localName !== "dataModel") {
      return undefined;
    }
    const pointLists = named(root, DG, "ptLst");
    const connectionLists = named(root, DG, "cxnLst");
    if (pointLists.length !== 1 || connectionLists.length !== 1) {
      return undefined;
    }
    const pointElements = children(pointLists[0]!);
    const connectionElements = children(connectionLists[0]!);
    if (
      pointElements.length > MAX_POINTS ||
      connectionElements.length > MAX_CONNECTIONS
    ) {
      return undefined;
    }
    const points: DiagramPoint[] = [];
    const pointIds = new Set<string>();
    for (const element of pointElements) {
      if (element.namespaceURI !== DG || element.localName !== "pt") {
        return undefined;
      }
      const id = identifier(element, "modelId");
      const type = element.hasAttribute("type")
        ? identifier(element, "type")
        : "node";
      const text = pointText(element);
      if (!id || !type || text === undefined || pointIds.has(id)) {
        return undefined;
      }
      pointIds.add(id);
      points.push({ id, type, text });
    }
    const connections: DiagramConnection[] = [];
    const connectionIds = new Set<string>();
    for (const element of connectionElements) {
      if (element.namespaceURI !== DG || element.localName !== "cxn") {
        return undefined;
      }
      const id = identifier(element, "modelId");
      const sourceId = identifier(element, "srcId");
      const destinationId = identifier(element, "destId");
      const type = element.hasAttribute("type")
        ? identifier(element, "type")
        : "parOf";
      const sourceOrder = order(element, "srcOrd");
      const destinationOrder = order(element, "destOrd");
      if (
        !id ||
        !type ||
        connectionIds.has(id) ||
        !sourceId ||
        !destinationId ||
        !pointIds.has(sourceId) ||
        !pointIds.has(destinationId) ||
        sourceOrder === null ||
        destinationOrder === null
      ) {
        return undefined;
      }
      connectionIds.add(id);
      connections.push({
        id,
        type,
        sourceId,
        destinationId,
        ...(sourceOrder === undefined ? {} : { sourceOrder }),
        ...(destinationOrder === undefined ? {} : { destinationOrder }),
      });
    }
    return { points, connections, preserveOnly: true };
  } catch {
    return undefined;
  }
}
