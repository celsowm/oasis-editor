import type { Element as XmlElement } from "@xmldom/xmldom";

const VML_NS = "urn:schemas-microsoft-com:vml";
const OFFICE_NS = "urn:schemas-microsoft-com:office:office";

export interface VmlSignatureLineShape {
  /** The VML `v:shape` that carries the signature-line metadata. */
  shape: XmlElement;
  /** The `o:signatureline` child element. */
  signatureLine: XmlElement;
}

/**
 * Find an inline or floating VML signature line (`w:pict` > `v:shape` with an
 * `o:signatureline` child). Signature lines are modeled directly instead of
 * falling through to the generic VML image or opaque-object paths.
 */
export function findVmlSignatureLineShape(
  pict: XmlElement,
): VmlSignatureLineShape | undefined {
  const signatures = Array.from(
    pict.getElementsByTagNameNS(OFFICE_NS, "signatureline"),
  );
  for (const signatureLine of signatures) {
    let parent = signatureLine.parentNode;
    while (parent && parent !== pict) {
      if (parent.nodeType === parent.ELEMENT_NODE) {
        const element = parent as XmlElement;
        if (element.namespaceURI === VML_NS && element.localName === "shape") {
          return { shape: element, signatureLine };
        }
      }
      parent = parent.parentNode;
    }
  }
  return undefined;
}
