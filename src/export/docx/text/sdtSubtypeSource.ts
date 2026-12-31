import {
  DOMParser,
  XMLSerializer,
  type Element as XmlElement,
} from "@xmldom/xmldom";
import { WORD14_NS, WORD_NS } from "../xmlUtils.js";

const WORD15_NS = "http://schemas.microsoft.com/office/word/2012/wordml";
const XMLNS_NS = "http://www.w3.org/2000/xmlns/";
const knownAttributes: Record<string, readonly string[]> = {
  dataBinding: ["prefixMappings", "xpath", "storeItemID"],
  text: ["multiLine"],
  date: ["fullDate"],
  listItem: ["displayText", "value"],
  lastSelectedValue: ["val"],
  dateFormat: ["val"],
  lid: ["val"],
  calendar: ["val"],
  storeMappedDataAs: ["val"],
  checked: ["val"],
  checkedState: ["font", "char"],
  uncheckedState: ["font", "char"],
  sectionTitle: ["val"],
  doNotAllowInsertDeleteSection: ["val"],
  docPartGallery: ["val"],
  docPartCategory: ["val"],
};
const knownChildren: Record<string, readonly string[]> = {
  dataBinding: ["prefixMappings", "xpath", "storeItemID"],
  comboBox: ["listItem", "lastSelectedValue"],
  dropDownList: ["listItem", "lastSelectedValue"],
  date: ["dateFormat", "lid", "calendar", "storeMappedDataAs"],
  checkbox: ["checked", "checkedState", "uncheckedState"],
  repeatingSection: ["sectionTitle", "doNotAllowInsertDeleteSection"],
  docPartObj: ["docPartGallery", "docPartCategory", "docPartUnique"],
  docPartList: ["docPartGallery", "docPartCategory", "docPartUnique"],
};

function children(element: XmlElement): XmlElement[] {
  return Array.from(element.childNodes).filter(
    (node) => node.nodeType === node.ELEMENT_NODE,
  ) as XmlElement[];
}

/** Merge unknown subtype extensions into its current modeled serialization. */
export function mergeSdtSubtypeSource(
  generated: string,
  sourceXml?: string,
): string {
  if (!sourceXml) return generated;
  try {
    const parser = new DOMParser({
      onError: (): never => {
        throw new Error("Invalid SDT subtype XML");
      },
    });
    const source = parser.parseFromString(
      sourceXml,
      "application/xml",
    ).documentElement;
    const document = parser.parseFromString(
      `<o:root xmlns:o="urn:oasis:sdt" xmlns:w="${WORD_NS}" xmlns:w14="${WORD14_NS}" xmlns:w15="${WORD15_NS}">${generated}</o:root>`,
      "application/xml",
    );
    const target = document.documentElement
      ? children(document.documentElement)[0]
      : undefined;
    if (
      !source ||
      !target ||
      source.localName !== target.localName ||
      source.namespaceURI !== target.namespaceURI
    )
      return generated;
    let changed = false;
    const merge = (original: XmlElement, current: XmlElement): void => {
      for (let i = 0; i < original.attributes.length; i += 1) {
        const attribute = original.attributes.item(i)!;
        if (attribute.namespaceURI === XMLNS_NS || attribute.name === "xmlns")
          continue;
        const modeledNamespace =
          !attribute.namespaceURI ||
          [WORD_NS, WORD14_NS, WORD15_NS].includes(attribute.namespaceURI);
        if (
          modeledNamespace &&
          knownAttributes[original.localName ?? ""]?.includes(
            attribute.localName ?? attribute.name,
          )
        )
          continue;
        if (
          attribute.namespaceURI
            ? current.hasAttributeNS(
                attribute.namespaceURI,
                attribute.localName ?? attribute.name,
              )
            : current.hasAttribute(attribute.name)
        )
          continue;
        if (attribute.namespaceURI)
          current.setAttributeNS(
            attribute.namespaceURI,
            attribute.name,
            attribute.value,
          );
        else current.setAttribute(attribute.name, attribute.value);
        changed = true;
      }
      const sourceChildren = children(original);
      const targetChildren = children(current);
      const occurrences = new Map<string, number>();
      for (const [sourceIndex, child] of sourceChildren.entries()) {
        const modeledNamespace = [WORD_NS, WORD14_NS, WORD15_NS].includes(
          child.namespaceURI ?? "",
        );
        const modeled =
          modeledNamespace &&
          knownChildren[original.localName ?? ""]?.includes(
            child.localName ?? "",
          );
        const key = `${child.namespaceURI}:${child.localName}`;
        if (modeled) {
          const position = occurrences.get(key) ?? 0;
          occurrences.set(key, position + 1);
          const match = targetChildren.filter(
            (item) =>
              item.namespaceURI === child.namespaceURI &&
              item.localName === child.localName,
          )[position];
          if (match) merge(child, match);
        } else {
          const next = sourceChildren
            .slice(sourceIndex + 1)
            .find((candidate) => {
              if (
                ![WORD_NS, WORD14_NS, WORD15_NS].includes(
                  candidate.namespaceURI ?? "",
                ) ||
                !knownChildren[original.localName ?? ""]?.includes(
                  candidate.localName ?? "",
                )
              )
                return false;
              const before = sourceChildren
                .slice(0, sourceChildren.indexOf(candidate))
                .filter(
                  (item) =>
                    item.namespaceURI === candidate.namespaceURI &&
                    item.localName === candidate.localName,
                ).length;
              return !!targetChildren.filter(
                (item) =>
                  item.namespaceURI === candidate.namespaceURI &&
                  item.localName === candidate.localName,
              )[before];
            });
          const nextIndex = next
            ? sourceChildren
                .slice(0, sourceChildren.indexOf(next))
                .filter(
                  (item) =>
                    item.namespaceURI === next.namespaceURI &&
                    item.localName === next.localName,
                ).length
            : -1;
          const insertionPoint = next
            ? targetChildren.filter(
                (item) =>
                  item.namespaceURI === next.namespaceURI &&
                  item.localName === next.localName,
              )[nextIndex]
            : undefined;
          current.insertBefore(child.cloneNode(true), insertionPoint ?? null);
          changed = true;
        }
      }
    };
    merge(source, target);
    return changed ? new XMLSerializer().serializeToString(target) : generated;
  } catch {
    return generated;
  }
}
