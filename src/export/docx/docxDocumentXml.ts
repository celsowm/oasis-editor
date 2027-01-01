import type {
  EditorBlockNode,
  EditorDocument,
  EditorNamedStyle,
  EditorPageSettings,
  EditorSection,
  EditorSectionPropertiesSnapshot,
} from "@/core/model.js";
import { getDocumentSections } from "@/core/model.js";
import type { DocContext, SectionReferenceDefinition } from "./docxTypes.js";
import { pxToTwips, DOCUMENT_XMLNS, escapeXml } from "./xmlUtils.js";
import { serializeNoteSettings } from "./docxPackageXml.js";
import { serializeBlocksXml } from "./textXml.js";
import { serializeRevisionMetadataAttributes } from "./text/revisionXml.js";

function sectionFromSnapshot(
  snapshot: EditorSectionPropertiesSnapshot,
): EditorSection {
  return {
    id: "section:revision",
    blocks: [],
    pageSettings: snapshot.pageSettings,
    ...(snapshot.pageBorder !== undefined
      ? { pageBorder: snapshot.pageBorder }
      : {}),
    ...(snapshot.pageNumbering
      ? { pageNumbering: snapshot.pageNumbering }
      : {}),
    ...(snapshot.footnoteSettings
      ? { footnoteSettings: snapshot.footnoteSettings }
      : {}),
    ...(snapshot.endnoteSettings
      ? { endnoteSettings: snapshot.endnoteSettings }
      : {}),
    ...(snapshot.noEndnote !== undefined
      ? { noEndnote: snapshot.noEndnote }
      : {}),
    ...(snapshot.footnoteColumns !== undefined
      ? { footnoteColumns: snapshot.footnoteColumns }
      : {}),
    ...(snapshot.verticalAlignment
      ? { verticalAlignment: snapshot.verticalAlignment }
      : {}),
    ...(snapshot.textDirection
      ? { textDirection: snapshot.textDirection }
      : {}),
    ...(snapshot.bidi !== undefined ? { bidi: snapshot.bidi } : {}),
    ...(snapshot.breakType ? { breakType: snapshot.breakType } : {}),
    ...(snapshot.paperTray ? { paperTray: snapshot.paperTray } : {}),
    ...(snapshot.formProtected !== undefined
      ? { formProtected: snapshot.formProtected }
      : {}),
  };
}

function serializeSectionPropertiesWithReferences(
  pageSettings: EditorPageSettings,
  references: SectionReferenceDefinition | undefined,
  section: EditorSection,
): string {
  const width = pxToTwips(pageSettings.width, 12240);
  const height = pxToTwips(pageSettings.height, 15840);
  const margins = pageSettings.margins;
  const orientationAttr =
    pageSettings.orientation === "landscape" ? ' w:orient="landscape"' : "";
  const referencesXml = [
    references?.header?.first
      ? `<w:headerReference w:type="first" r:id="${references.header.first.relId}"/>`
      : "",
    references?.header?.even
      ? `<w:headerReference w:type="even" r:id="${references.header.even.relId}"/>`
      : "",
    references?.header?.default
      ? `<w:headerReference w:type="default" r:id="${references.header.default.relId}"/>`
      : "",
    references?.footer?.first
      ? `<w:footerReference w:type="first" r:id="${references.footer.first.relId}"/>`
      : "",
    references?.footer?.even
      ? `<w:footerReference w:type="even" r:id="${references.footer.even.relId}"/>`
      : "",
    references?.footer?.default
      ? `<w:footerReference w:type="default" r:id="${references.footer.default.relId}"/>`
      : "",
  ].join("");
  const titlePageXml =
    references?.header?.first || references?.footer?.first
      ? "<w:titlePg/>"
      : "";

  // w:type describes how this section starts and lives on its own sectPr.
  // `nextPage` is the Word default and is omitted; the first section carries
  // no breakType, so nothing is emitted for it.
  const typeXml =
    section.breakType && section.breakType !== "nextPage"
      ? `<w:type w:val="${section.breakType}"/>`
      : "";

  const columns = pageSettings.columns;
  let columnsXml = "";
  if (columns && columns.count > 1) {
    const space = pxToTwips(columns.space, 0);
    const sepAttr = columns.separator ? ' w:sep="1"' : "";
    if (columns.equalWidth === false && columns.columns?.length) {
      const colsXml = columns.columns
        .map(
          (col): string =>
            `<w:col w:w="${pxToTwips(col.width, 0)}" w:space="${pxToTwips(col.space, 0)}"/>`,
        )
        .join("");
      columnsXml = `<w:cols w:num="${columns.count}" w:space="${space}" w:equalWidth="0"${sepAttr}>${colsXml}</w:cols>`;
    } else {
      columnsXml = `<w:cols w:num="${columns.count}" w:space="${space}"${sepAttr}/>`;
    }
  }

  // w:pgNumType — page numbering format, start and chapter.
  const pgNum = section.pageNumbering;
  let pgNumTypeXml = "";
  if (pgNum) {
    const attrs: string[] = [];
    if (pgNum.start !== undefined) attrs.push(`w:start="${pgNum.start}"`);
    if (pgNum.format) attrs.push(`w:fmt="${escapeXml(pgNum.format)}"`);
    if (pgNum.chapterStyle)
      attrs.push(`w:chapStyle="${escapeXml(pgNum.chapterStyle)}"`);
    if (pgNum.chapterSeparator)
      attrs.push(`w:chapSep="${escapeXml(pgNum.chapterSeparator)}"`);
    if (attrs.length > 0) {
      pgNumTypeXml = `<w:pgNumType ${attrs.join(" ")}/>`;
    }
  }

  const mergedFootnoteSettings = section.footnoteSettings
    ? { ...section.footnoteSettings }
    : undefined;
  const mergedEndnoteSettings = section.endnoteSettings
    ? { ...section.endnoteSettings }
    : section.endnotePosition === "sectEnd"
      ? { position: "sectEnd" as const }
      : undefined;
  const footnotePrXml =
    serializeNoteSettings("footnotePr", mergedFootnoteSettings) ?? "";
  const endnotePrXml =
    serializeNoteSettings("endnotePr", mergedEndnoteSettings) ?? "";
  const noEndnoteXml = section.noEndnote ? "<w:noEndnote/>" : "";
  const footnoteColumnsXml =
    section.footnoteColumns !== undefined &&
    section.footnoteColumns >= 1 &&
    section.footnoteColumns <= 31
      ? `<w15:footnoteColumns xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml" w:val="${section.footnoteColumns}"/>`
      : "";
  const lineNumbering = section.lineNumbering;
  const lnNumTypeXml = lineNumbering
    ? `<w:lnNumType w:countBy="${lineNumbering.countBy}" w:start="${lineNumbering.start}"${
        lineNumbering.distance !== undefined
          ? ` w:distance="${pxToTwips(lineNumbering.distance, 0)}"`
          : ""
      } w:restart="${lineNumbering.restart}"/>`
    : "";

  // w:vAlign — vertical justification of page contents. `top` is the Word
  // default and is omitted.
  const formProtXml = section.formProtected ? "<w:formProt/>" : "";
  const vAlignXml =
    section.verticalAlignment && section.verticalAlignment !== "top"
      ? `<w:vAlign w:val="${section.verticalAlignment}"/>`
      : "";

  // w:bidi — right-to-left section layout (on/off element).
  const directionXml = section.textDirection
    ? `<w:textDirection w:val="${section.textDirection}"/>`
    : "";
  const bidiXml = section.bidi ? "<w:bidi/>" : "";
  const paperTrayXml = section.paperTray
    ? `<w:paperSrc w:val="${escapeXml(section.paperTray)}"/>`
    : "";

  const border = section.pageBorder;
  const borderXml = border
    ? ((): string => {
        const edgeXml = (tag: "top" | "left" | "bottom" | "right"): string => {
          const edge = border.edges?.[tag] ?? border;
          const color = (edge.color ?? border.color)
            .replace("#", "")
            .toUpperCase();
          const style = edge.sourceStyle ?? edge.style;
          return `<w:${tag} w:val="${escapeXml(style)}" w:sz="${Math.max(1, Math.round(edge.width * 8))}" w:space="${Math.max(0, Math.round(edge.distance ?? border.distance ?? 0))}" w:color="${color}"/>`;
        };
        const attrs = [`w:offsetFrom="${border.offsetFrom ?? "page"}"`];
        if (border.display) attrs.push(`w:display="${border.display}"`);
        if (border.zOrder) attrs.push(`w:zOrder="${border.zOrder}"`);
        return `<w:pgBorders ${attrs.join(" ")}>${edgeXml("top")}${edgeXml("left")}${edgeXml("bottom")}${edgeXml("right")}</w:pgBorders>`;
      })()
    : "";

  const grid = section.lineGrid;
  const docGridXml =
    grid && grid.pitch > 0
      ? `<w:docGrid w:type="${escapeXml(grid.type ?? "lines")}" w:linePitch="${pxToTwips(grid.pitch, 0)}"${Number.isSafeInteger(grid.charSpace) ? ` w:charSpace="${grid.charSpace}"` : ""}/>`
      : "";
  const propertyRevisionXml = section.propertyRevision
    ? `<w:sectPrChange ${serializeRevisionMetadataAttributes(section.propertyRevision)}>${serializeSectionPropertiesWithReferences(
        section.propertyRevision.previous.pageSettings,
        undefined,
        sectionFromSnapshot(section.propertyRevision.previous),
      )}</w:sectPrChange>`
    : "";

  return `<w:sectPr>${referencesXml}${footnotePrXml}${endnotePrXml}${titlePageXml}${typeXml}<w:pgSz w:w="${width}" w:h="${height}"${orientationAttr}/><w:pgMar w:top="${pxToTwips(margins.top, 1440)}" w:right="${pxToTwips(margins.right, 1440)}" w:bottom="${pxToTwips(margins.bottom, 1440)}" w:left="${pxToTwips(margins.left, 1440)}" w:header="${pxToTwips(margins.header, 720)}" w:footer="${pxToTwips(margins.footer, 720)}" w:gutter="${pxToTwips(margins.gutter, 0)}"/>${lnNumTypeXml}${pgNumTypeXml}${columnsXml}${formProtXml}${vAlignXml}${noEndnoteXml}${directionXml}${bidiXml}${paperTrayXml}${borderXml}${docGridXml}${footnoteColumnsXml}${propertyRevisionXml}</w:sectPr>`;
}

export function buildDocumentXml(
  document: EditorDocument,
  context: DocContext,
  sectionReferences: SectionReferenceDefinition[],
  hasPageBackgroundPicture = false,
): string {
  const sections = getDocumentSections(document);

  const sectionsXml = sections
    .map((section, sectionIndex): string => {
      const blocksXml = serializeBlocksXml(
        section.blocks,
        context,
        document.styles,
      );
      const sectionPr = serializeSectionPropertiesWithReferences(
        section.pageSettings,
        sectionReferences[sectionIndex],
        section,
      );
      return blocksXml + sectionPr;
    })
    .join("");

  const pageColor = document.design?.pageColor?.replace("#", "").toUpperCase();
  const backgroundPicture = hasPageBackgroundPicture
    ? document.design?.pageBackgroundPicture
    : undefined;
  const vmlBackground = backgroundPicture
    ? `<v:background xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" id="_x0000_s1025"><v:fill r:id="rIdOasisPageBackground" type="${backgroundPicture.fillMode === "tile" ? "tile" : "frame"}"${backgroundPicture.title ? ` o:title="${escapeXml(backgroundPicture.title)}"` : ""}/></v:background>`
    : "";
  const backgroundXml =
    pageColor || vmlBackground
      ? `<w:background${pageColor ? ` w:color="${pageColor}"` : ""}${vmlBackground ? `>${vmlBackground}</w:background>` : "/>"}`
      : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${DOCUMENT_XMLNS}>${backgroundXml}<w:body>${sectionsXml}</w:body></w:document>`;
}

export function buildHeaderFooterXml(
  kind: "header" | "footer",
  blocks: EditorBlockNode[],
  context: DocContext,
  styles: Record<string, EditorNamedStyle> | undefined,
  watermark?: import("@/core/model.js").EditorWatermark | null,
): string {
  const tag = kind === "header" ? "hdr" : "ftr";
  const mark =
    kind === "header" && watermark?.kind === "text" && watermark.text
      ? `<w:pict xmlns:v="urn:schemas-microsoft-com:vml"><v:shape type="#_x0000_t136" style="position:absolute;margin-left:0;margin-top:0;width:468pt;height:216pt;z-index:-251654144;rotation:${watermark.rotation ?? -45}" fillcolor="${watermark.color ?? "#94a3b8"}" fillopacity="${watermark.opacity ?? 0.25}"><v:textpath on="true" string="${escapeXml(watermark.text)}" style="font-family:${escapeXml(watermark.fontFamily ?? "Arial")};font-size:${watermark.fontSize ?? 48}pt"/></v:shape></w:pict>`
      : kind === "header" &&
          watermark?.kind === "image" &&
          context.images.some((image) => image.runId === "__watermark")
        ? `<w:pict xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"><v:shape type="#_x0000_t75" style="position:absolute;margin-left:0;margin-top:0;width:468pt;height:216pt;z-index:-251654144;rotation:${watermark.rotation ?? -45}" fillcolor="${watermark.color ?? "#ffffff"}" fillopacity="${watermark.opacity ?? 0.25}" stroked="f"><v:imagedata r:id="rIdWatermark" o:title="Watermark"/></v:shape></w:pict>`
        : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:${tag} ${DOCUMENT_XMLNS}>${mark}${serializeBlocksXml(blocks, context, styles)}</w:${tag}>`;
}
