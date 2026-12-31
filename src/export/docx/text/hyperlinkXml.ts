import type { DocContext } from "@/export/docx/docxTypes.js";
import { escapeXml } from "@/export/docx/xmlUtils.js";

export function wrapRunWithHyperlink(
  runXml: string,
  link: string,
  context: DocContext,
  metadata?: {
    tooltip?: string | null;
    history?: boolean | null;
    docLocation?: string | null;
  },
): string {
  const attributes: string[] = [];
  if (link.startsWith("#")) {
    attributes.push(`w:anchor="${escapeXml(link.slice(1))}"`);
  } else {
    const rId = context.hyperlinkMap.get(link);
    if (!rId) return runXml;
    attributes.push(`r:id="${rId}"`);
  }
  if (metadata?.tooltip != null && metadata.tooltip !== "") {
    attributes.push(`w:tooltip="${escapeXml(metadata.tooltip)}"`);
  }
  if (metadata?.history != null) {
    attributes.push(`w:history="${metadata.history ? "1" : "0"}"`);
  }
  if (metadata?.docLocation != null && metadata.docLocation !== "") {
    attributes.push(`w:docLocation="${escapeXml(metadata.docLocation)}"`);
  }
  return `<w:hyperlink ${attributes.join(" ")}>${runXml}</w:hyperlink>`;
}
