/** Schema-ordered serializer for typed `w:customXml` wrappers (OX-012 slice C). */
import type { EditorCustomXmlWrapper } from "@/core/model.js";
import { escapeXml } from "../xmlUtils.js";

/** Common Office extension prefixes used by preserved unknown attributes. */
const NAMESPACE_DECLARATIONS: Readonly<Record<string, string>> = {
  w14: "http://schemas.microsoft.com/office/word/2010/wordml",
  w15: "http://schemas.microsoft.com/office/word/2012/wordml",
  w16cid: "http://schemas.microsoft.com/office/word/2016/wordml/cid",
  w16cex: "http://schemas.microsoft.com/office/word/2018/wordml/cex",
  w16sdtdh: "http://schemas.microsoft.com/office/word/2020/wordml/sdtdatahash",
  wp14: "http://schemas.microsoft.com/office/word/2010/wordprocessingDrawing",
};

export function serializeCustomXmlOpenXml(
  wrapper: EditorCustomXmlWrapper,
): string {
  const attributes: string[] = [];
  if (wrapper.uri !== undefined) {
    attributes.push(`w:uri="${escapeXml(wrapper.uri)}"`);
  }
  if (wrapper.element !== undefined) {
    attributes.push(`w:element="${escapeXml(wrapper.element)}"`);
  }
  if (wrapper.unknownAttributesXml) {
    attributes.push(wrapper.unknownAttributesXml);
    for (const [prefix, namespace] of Object.entries(NAMESPACE_DECLARATIONS)) {
      if (
        wrapper.unknownAttributesXml.includes(`${prefix}:`) &&
        !attributes.some((attribute) =>
          attribute.startsWith(`xmlns:${prefix}=`),
        )
      ) {
        attributes.push(`xmlns:${prefix}="${namespace}"`);
      }
    }
  }
  const attrText = attributes.length > 0 ? ` ${attributes.join(" ")}` : "";
  const properties = wrapper.customXmlPrXml
    ? `<w:customXmlPr>${wrapper.customXmlPrXml}</w:customXmlPr>`
    : "";
  return `<w:customXml${attrText}>${properties}`;
}

export const CUSTOM_XML_CLOSE_XML = "</w:customXml>";
