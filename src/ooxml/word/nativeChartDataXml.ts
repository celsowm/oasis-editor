import {
  DOMParser,
  type Document as XmlDocument,
  type Element as XmlElement,
} from "@xmldom/xmldom";
import type { ChartPoint } from "./nativeChartModel.js";
export const C = "http://schemas.openxmlformats.org/drawingml/2006/chart";
const MAX_CHART_XML = 4_000_000;

type FailReason = string;

export function fail(reason: FailReason): never {
  throw new Error(reason);
}

export function children(parent: XmlElement): XmlElement[] {
  const result: XmlElement[] = [];
  for (let i = 0; i < parent.childNodes.length; i += 1) {
    const node = parent.childNodes[i];
    if (node && node.nodeType === 1) result.push(node as XmlElement);
  }
  return result;
}

export function chartChildren(parent: XmlElement, name?: string): XmlElement[] {
  return children(parent).filter(
    (node) =>
      node.namespaceURI === C &&
      (name === undefined || node.localName === name),
  );
}

export function chartChild(
  parent: XmlElement,
  name: string,
): XmlElement | undefined {
  return chartChildren(parent, name)[0];
}

export function uniqueChartChild(parent: XmlElement, name: string): XmlElement {
  const matches = chartChildren(parent, name);
  if (matches.length !== 1) fail("ambiguous-" + name);
  return matches[0]!;
}

export function parseChartXml(xml: string): XmlDocument {
  if (xml.length > MAX_CHART_XML || /<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml)) {
    fail("unsafe-chart-xml");
  }
  const document = new DOMParser({
    onError: (): never => {
      fail("malformed-chart-xml");
    },
  }).parseFromString(xml, "application/xml");
  if (!document.documentElement) fail("missing-chart-root");
  return document;
}

function chartPrefix(document: XmlDocument): string {
  const root = document.documentElement;
  if (root?.namespaceURI === C) return root.prefix ?? "";
  const first = Array.from(root?.getElementsByTagNameNS(C, "*") ?? []).find(
    (node) => (node as XmlElement).namespaceURI === C,
  ) as XmlElement | undefined;
  return first?.prefix ?? "c";
}

export function createChartElement(
  document: XmlDocument,
  localName: string,
): XmlElement {
  const prefix = chartPrefix(document);
  return document.createElementNS(
    C,
    prefix ? `${prefix}:${localName}` : localName,
  ) as unknown as XmlElement;
}

export function setChartText(
  document: XmlDocument,
  element: XmlElement,
  text: string,
): void {
  while (element.firstChild) element.removeChild(element.firstChild);
  element.appendChild(document.createTextNode(text));
}

export function insertChartChildInOrder(
  document: XmlDocument,
  parent: XmlElement,
  element: XmlElement,
  successors: readonly string[],
): void {
  const next = children(parent).find(
    (child) =>
      child.namespaceURI === C && successors.includes(child.localName ?? ""),
  );
  if (next) parent.insertBefore(element, next);
  else parent.appendChild(element);
}

function serializeNumber(value: number): string {
  return Number.isFinite(value) && !Object.is(value, -0) ? String(value) : "0";
}

export function rewriteCache(
  document: XmlDocument,
  cacheNode: XmlElement,
  kind: "number" | "string",
  points: readonly ChartPoint<number | string>[],
  count: number,
): void {
  const preserved = chartChildren(cacheNode).filter(
    (node) => node.localName !== "pt" && node.localName !== "ptCount",
  );
  const before = preserved.filter((node) => node.localName !== "extLst");
  const after = preserved.filter((node) => node.localName === "extLst");
  while (cacheNode.firstChild) cacheNode.removeChild(cacheNode.firstChild);
  for (const node of before) cacheNode.appendChild(node);
  const ptCount = createChartElement(document, "ptCount");
  ptCount.setAttribute("val", String(count));
  cacheNode.appendChild(ptCount);
  for (const point of points) {
    const pt = createChartElement(document, "pt");
    pt.setAttribute("idx", String(point.index));
    const v = createChartElement(document, "v");
    if (kind === "number") {
      setChartText(
        document,
        v,
        serializeNumber(typeof point.value === "number" ? point.value : 0),
      );
    } else {
      setChartText(
        document,
        v,
        typeof point.value === "string" ? point.value : "",
      );
    }
    pt.appendChild(v);
    cacheNode.appendChild(pt);
  }
  for (const node of after) cacheNode.appendChild(node);
}
