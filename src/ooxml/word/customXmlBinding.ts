import {
  DOMParser,
  XMLSerializer,
  type Element as XmlElement,
} from "@xmldom/xmldom";
import type {
  EditorDocxSourcePackage,
  EditorSdtDataBinding,
} from "@/core/model.js";

const CUSTOM_XML_PROPS_RELATIONSHIP_SUFFIX = "/customXmlProps";
const DATASTORE_NS =
  "http://schemas.openxmlformats.org/officeDocument/2006/customXml";
type XmlDocument = ReturnType<DOMParser["parseFromString"]>;

export interface ResolvedCustomXmlBinding {
  storeItemId: string;
  itemPartPath: string;
  itemPropsPartPath: string;
  value: string;
  kind: "element" | "attribute";
  targetKey: string;
}

/** Resolve a repeating section's simple sibling sequence within its package. */
export function countCustomXmlSequence(
  sourcePackage: EditorDocxSourcePackage | undefined,
  binding: EditorSdtDataBinding | undefined,
): number | null {
  if (!sourcePackage || !binding?.storeItemID || !binding.xpath) return null;
  try {
    const store = findStore(sourcePackage, binding.storeItemID);
    const expression = binding.xpath.trim();
    if (!store || !expression.startsWith("/")) return null;
    const steps = splitXPathSteps(expression);
    if (!steps || steps.length < 2) return null;
    const last = steps.pop()!;
    if (last.includes("[")) return null;
    const step = parseStep(last);
    if (!step) return null;
    const namespaces = parsePrefixMappings(binding.prefixMappings);
    if (step.prefix && !namespaces.has(step.prefix)) return null;
    const parent = locateBindingTarget(
      store.xml,
      `/${steps.join("/")}`,
      namespaces,
    );
    if (!parent || parent.attribute) return null;
    return childElements(parent.element).filter((child) =>
      matchesExpandedName(child, step.prefix, step.localName, namespaces),
    ).length;
  } catch {
    return null;
  }
}

/** Copy and mutate a package-contained sequence selected by a simple child XPath. */
export function mutateCustomXmlSequence(
  sourcePackage: EditorDocxSourcePackage | undefined,
  binding: EditorSdtDataBinding | undefined,
  expectedCount: number,
  index: number,
  operation: "insertAfter" | "remove" | "moveUp" | "moveDown",
): EditorDocxSourcePackage | null {
  if (!sourcePackage || !binding?.storeItemID || !binding.xpath) return null;
  try {
    const store = findStore(sourcePackage, binding.storeItemID);
    if (!store) return null;
    const expression = binding.xpath.trim();
    if (!expression.startsWith("/")) return null;
    const steps = splitXPathSteps(expression);
    if (!steps || steps.length < 2) return null;
    const last = steps.pop()!;
    if (last.includes("[")) return null;
    const step = parseStep(last);
    if (!step) return null;
    const namespaces = parsePrefixMappings(binding.prefixMappings);
    const parent = locateBindingTarget(
      store.xml,
      `/${steps.join("/")}`,
      namespaces,
    );
    if (!parent || parent.attribute) return null;
    const siblings = childElements(parent.element).filter((child) =>
      matchesExpandedName(child, step.prefix, step.localName, namespaces),
    );
    if (
      siblings.length !== expectedCount ||
      index < 0 ||
      index >= siblings.length
    )
      return null;
    const current = siblings[index]!;
    if (operation === "insertAfter")
      parent.element.insertBefore(current.cloneNode(true), current.nextSibling);
    else if (operation === "remove") {
      if (siblings.length <= 1) return null;
      parent.element.removeChild(current);
    } else if (operation === "moveUp") {
      if (index === 0) return null;
      parent.element.insertBefore(current, siblings[index - 1]!);
    } else if (operation === "moveDown") {
      if (index === siblings.length - 1) return null;
      parent.element.insertBefore(current, siblings[index + 1]!.nextSibling);
    } else return null;
    const part = sourcePackage.parts[store.itemPartPath];
    if (!part || part.kind !== "xml") return null;
    return {
      ...sourcePackage,
      parts: {
        ...sourcePackage.parts,
        [store.itemPartPath]: {
          ...part,
          data: new XMLSerializer().serializeToString(parent.document),
        },
      },
    };
  } catch {
    return null;
  }
}

interface LocatedStore {
  storeItemId: string;
  itemPartPath: string;
  itemPropsPartPath: string;
  xml: string;
}

interface LocatedBindingTarget {
  document: XmlDocument;
  element: XmlElement;
  attribute?: {
    namespaceUri?: string;
    localName: string;
    qualifiedName: string;
  };
}

function normalizeStoreItemId(value: string): string {
  return value.trim().replace(/[{}]/g, "").toLowerCase();
}

function parseBindingXml(xml: string): XmlDocument {
  if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml))
    throw new Error("Unsupported custom XML declaration");
  return new DOMParser({
    onError: (): never => {
      throw new Error("Malformed custom XML");
    },
  }).parseFromString(xml, "application/xml");
}

function readStoreItemId(xml: string): string | null {
  const document = parseBindingXml(xml);
  const root = document.documentElement;
  if (!root) return null;
  const itemId =
    root.getAttributeNS(DATASTORE_NS, "itemID") ??
    root.getAttribute("ds:itemID") ??
    root.getAttribute("itemID");
  return itemId?.trim() || null;
}

function parsePrefixMappings(value: string | undefined): Map<string, string> {
  const result = new Map<string, string>();
  if (!value) return result;
  const pattern = /xmlns:([A-Za-z_][\w.-]*)\s*=\s*(["'])(.*?)\2/g;
  let end = 0;
  for (const match of value.matchAll(pattern)) {
    if (value.slice(end, match.index).trim() || result.has(match[1]!))
      throw new Error("Malformed prefix mappings");
    result.set(match[1]!, match[3]!);
    end = match.index + match[0].length;
  }
  if (value.slice(end).trim()) throw new Error("Malformed prefix mappings");
  return result;
}

function parseStep(step: string): {
  prefix?: string;
  localName: string;
  index: number;
  predicate?: { prefix?: string; localName: string; value: string };
} | null {
  const match =
    /^(?:([\p{L}_][\p{L}\p{N}_.-]*):)?([\p{L}_][\p{L}\p{N}_.-]*)(?:\[(?:(\d+)|@(?:([\p{L}_][\p{L}\p{N}_.-]*):)?([\p{L}_][\p{L}\p{N}_.-]*)\s*=\s*(['"])(.*?)\6)\])?$/u.exec(
      step,
    );
  if (!match) return null;
  const index = match[3] ? Number.parseInt(match[3], 10) : 1;
  if (!Number.isFinite(index) || index < 1) return null;
  return {
    ...(match[1] ? { prefix: match[1] } : {}),
    localName: match[2]!,
    index,
    ...(match[5]
      ? {
          predicate: {
            prefix: match[4],
            localName: match[5],
            value: match[7]!,
          },
        }
      : {}),
  };
}

function splitXPathSteps(expression: string): string[] | null {
  const steps: string[] = [];
  let quote = "";
  let start = 1;
  for (let i = 1; i < expression.length; i += 1) {
    const character = expression[i]!;
    if (quote) {
      if (character === quote) quote = "";
    } else if (character === "'" || character === '"') quote = character;
    else if (character === "/") {
      if (i === start) return null;
      steps.push(expression.slice(start, i));
      start = i + 1;
    }
  }
  if (quote || start === expression.length) return null;
  steps.push(expression.slice(start));
  return steps;
}

function matchesPredicate(
  element: XmlElement,
  predicate: NonNullable<ReturnType<typeof parseStep>>["predicate"],
  namespaces: Map<string, string>,
): boolean {
  if (!predicate) return true;
  const uri = predicate.prefix && namespaces.get(predicate.prefix);
  if (predicate.prefix && !uri) return false;
  if (
    uri
      ? !element.hasAttributeNS(uri, predicate.localName)
      : !element.hasAttribute(predicate.localName)
  )
    return false;
  const value = uri
    ? element.getAttributeNS(uri, predicate.localName)
    : element.getAttribute(predicate.localName);
  return value !== null && value === predicate.value;
}

function matchesExpandedName(
  element: XmlElement,
  prefix: string | undefined,
  localName: string,
  namespaces: Map<string, string>,
): boolean {
  if (element.localName !== localName) return false;
  if (!prefix) return !element.namespaceURI;
  const namespaceUri = namespaces.get(prefix);
  return namespaceUri !== undefined && element.namespaceURI === namespaceUri;
}

function childElements(element: XmlElement): XmlElement[] {
  const children: XmlElement[] = [];
  for (let index = 0; index < element.childNodes.length; index += 1) {
    const child = element.childNodes[index];
    if (child?.nodeType === child.ELEMENT_NODE) {
      children.push(child as XmlElement);
    }
  }
  return children;
}

function findStore(
  sourcePackage: EditorDocxSourcePackage,
  storeItemId: string,
): LocatedStore | null {
  const wantedStoreItemId = normalizeStoreItemId(storeItemId);
  let store: LocatedStore | null = null;
  for (const part of Object.values(sourcePackage.parts)) {
    if (part.kind !== "xml" || !/^customXml\/item\d+\.xml$/i.test(part.path)) {
      continue;
    }
    const propsRelationship = part.relationships?.find(
      (relationship) =>
        relationship.targetMode !== "External" &&
        relationship.type.endsWith(CUSTOM_XML_PROPS_RELATIONSHIP_SUFFIX) &&
        relationship.resolvedTarget,
    );
    const itemPropsPartPath = propsRelationship?.resolvedTarget;
    if (!itemPropsPartPath) continue;
    const itemPropsPart = sourcePackage.parts[itemPropsPartPath];
    if (!itemPropsPart || itemPropsPart.kind !== "xml") continue;
    let actualStoreItemId: string | null;
    try {
      actualStoreItemId = readStoreItemId(itemPropsPart.data);
    } catch {
      continue;
    }
    if (
      !actualStoreItemId ||
      normalizeStoreItemId(actualStoreItemId) !== wantedStoreItemId
    ) {
      continue;
    }
    if (store) return null;
    store = {
      storeItemId: actualStoreItemId,
      itemPartPath: part.path,
      itemPropsPartPath,
      xml: part.data,
    };
  }
  return store;
}

function locateBindingTarget(
  xml: string,
  xpath: string,
  namespaces: Map<string, string>,
): LocatedBindingTarget | null {
  const document = parseBindingXml(xml);
  const root = document.documentElement as XmlElement | null;
  if (!root) return null;

  const expression = xpath.trim();
  const normalized = expression.replace(/\/text\(\)$/, "");
  if (!normalized.startsWith("/") || normalized.endsWith("/")) return null;
  const steps = splitXPathSteps(normalized);
  if (!steps?.length) return null;

  const attributeStep = steps.at(-1)?.startsWith("@") ? steps.pop()! : null;
  if (attributeStep && normalized !== expression) return null;
  const first = parseStep(steps[0]!);
  if (!first || first.index !== 1) return null;
  if (
    !matchesExpandedName(root, first.prefix, first.localName, namespaces) ||
    !matchesPredicate(root, first.predicate, namespaces)
  ) {
    return null;
  }

  let current = root;
  for (let index = 1; index < steps.length; index += 1) {
    const step = parseStep(steps[index]!);
    if (!step) return null;
    const candidates = childElements(current).filter(
      (child) =>
        matchesExpandedName(child, step.prefix, step.localName, namespaces) &&
        matchesPredicate(child, step.predicate, namespaces),
    );
    const candidate = candidates[step.index - 1];
    if (!candidate) return null;
    current = candidate;
  }

  if (!attributeStep) return { document, element: current };

  const rawName = attributeStep.slice(1);
  const attribute = parseStep(rawName);
  if (!attribute || rawName.includes("[")) return null;
  const separator = rawName.indexOf(":");
  if (separator < 0) {
    return {
      document,
      element: current,
      attribute: { localName: rawName, qualifiedName: rawName },
    };
  }
  const prefix = rawName.slice(0, separator);
  const localName = rawName.slice(separator + 1);
  const namespaceUri = namespaces.get(prefix);
  if (!namespaceUri) return null;
  return {
    document,
    element: current,
    attribute: {
      namespaceUri,
      localName,
      qualifiedName: `${prefix}:${localName}`,
    },
  };
}

function readLocatedTarget(target: LocatedBindingTarget): string | null {
  if (!target.attribute) return target.element.textContent ?? "";
  const value = target.attribute.namespaceUri
    ? target.element.getAttributeNS(
        target.attribute.namespaceUri,
        target.attribute.localName,
      )
    : target.element.getAttribute(target.attribute.localName);
  return value;
}

function bindingTargetKey(path: string, target: LocatedBindingTarget): string {
  const positions: number[] = [];
  let element = target.element;
  while (element.parentNode?.nodeType === element.ELEMENT_NODE) {
    const parent = element.parentNode as XmlElement;
    positions.push(childElements(parent).indexOf(element));
    element = parent;
  }
  return JSON.stringify([
    path,
    positions.reverse(),
    target.attribute && [
      target.attribute.namespaceUri,
      target.attribute.localName,
    ],
  ]);
}

export function resolveCustomXmlBinding(
  sourcePackage: EditorDocxSourcePackage | undefined,
  binding: EditorSdtDataBinding | undefined,
): ResolvedCustomXmlBinding | null {
  if (!sourcePackage || !binding?.storeItemID || !binding.xpath) return null;
  let store: LocatedStore | null;
  let target: LocatedBindingTarget | null;
  try {
    store = findStore(sourcePackage, binding.storeItemID);
    if (!store) return null;
    target = locateBindingTarget(
      store.xml,
      binding.xpath,
      parsePrefixMappings(binding.prefixMappings),
    );
  } catch {
    return null;
  }
  if (!target || (!target.attribute && childElements(target.element).length))
    return null;
  const value = readLocatedTarget(target);
  if (value === null) return null;
  return {
    storeItemId: store.storeItemId,
    itemPartPath: store.itemPartPath,
    itemPropsPartPath: store.itemPropsPartPath,
    value,
    kind: target.attribute ? "attribute" : "element",
    targetKey: bindingTargetKey(store.itemPartPath, target),
  };
}

export function writeCustomXmlBinding(
  sourcePackage: EditorDocxSourcePackage | undefined,
  binding: EditorSdtDataBinding | undefined,
  value: string,
): boolean {
  if (!sourcePackage || !binding?.storeItemID || !binding.xpath) return false;
  // XML 1.0 permits scalar characters, tabs, newlines, and carriage returns.
  if (
    // eslint-disable-next-line no-control-regex -- XML 1.0 character ranges
    !/^[\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]*$/u.test(
      value,
    )
  )
    return false;
  let store: LocatedStore | null;
  let target: LocatedBindingTarget | null;
  try {
    store = findStore(sourcePackage, binding.storeItemID);
    if (!store) return false;
    target = locateBindingTarget(
      store.xml,
      binding.xpath,
      parsePrefixMappings(binding.prefixMappings),
    );
  } catch {
    return false;
  }
  if (!target) return false;

  if (target.attribute) {
    if (target.attribute.namespaceUri) {
      target.element.setAttributeNS(
        target.attribute.namespaceUri,
        target.attribute.qualifiedName,
        value,
      );
    } else {
      target.element.setAttribute(target.attribute.localName, value);
    }
  } else {
    if (childElements(target.element).length > 0) return false;
    const textNodes = Array.from(target.element.childNodes).filter(
      (node) =>
        node.nodeType === node.TEXT_NODE ||
        node.nodeType === node.CDATA_SECTION_NODE,
    );
    const first = textNodes[0];
    const replacement = target.document.createTextNode(value);
    if (first) target.element.insertBefore(replacement, first);
    else target.element.appendChild(replacement);
    for (const node of textNodes) target.element.removeChild(node);
  }

  const part = sourcePackage.parts[store.itemPartPath];
  if (!part) return false;
  part.data = new XMLSerializer().serializeToString(target.document);
  return true;
}
