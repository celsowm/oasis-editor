import type { DocContext } from "@/export/docx/docxTypes.js";
import { escapeXml, OFFICE_REL_NS } from "@/export/docx/xmlUtils.js";
import { OOXML_PERCENT_DENOMINATOR } from "./constants.js";
import {
  buildDrawingXml,
  buildImageLnXml,
  buildSrcRect,
  buildXfrmAttrs,
} from "./drawingContainerXml.js";

function buildImageGeometryXml(
  shape: DocContext["images"][number]["cropShape"],
): string {
  if (!shape) return '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>';
  if (shape.rawXml && !shape.adjustments) return shape.rawXml;
  const adjustments = Object.entries(shape.adjustments ?? {})
    .map(
      ([name, value]): string =>
        `<a:gd name="${escapeXml(name)}" fmla="val ${Number.isFinite(value) ? value : 0}"/>`,
    )
    .join("");
  const adjustmentList = adjustments
    ? `<a:avLst>${adjustments}</a:avLst>`
    : "<a:avLst/>";
  return `<a:prstGeom prst="${escapeXml(shape.preset)}">${adjustmentList}</a:prstGeom>`;
}
export function serializeImageRun(
  runId: string,
  rId: string,
  context: DocContext,
  rPrXml: string,
): string | null {
  const img = context.images.find((i): boolean => i.rId === rId);
  if (!img) {
    return null;
  }

  const docPrId = (parseInt(rId.replace(/\D+/g, ""), 10) || 0) + 1;
  const altAttr = `${
    img.alt !== undefined ? ` descr="${escapeXml(img.alt)}"` : ""
  }${
    img.title !== undefined
      ? ` title="${escapeXml(img.title)}"`
      : img.alt !== undefined
        ? ` title="${escapeXml(img.alt)}"`
        : ""
  }`;
  const xfrmAttrs = buildXfrmAttrs(img);
  const srcRect = buildSrcRect(img.crop);
  const lnXml = buildImageLnXml(img.border);
  const fill =
    img.fillMode === "tile"
      ? "<a:tile/>"
      : "<a:stretch><a:fillRect/></a:stretch>";
  const blipRelAttr =
    img.kind === "linked" ? `r:link="${rId}"` : `r:embed="${rId}"`;
  const alphaMod =
    img.transparency !== undefined && img.transparency > 0
      ? `<a:alphaModFix amt="${Math.round(
          (1 - Math.max(0, Math.min(1, img.transparency))) *
            OOXML_PERCENT_DENOMINATOR,
        )}"/>`
      : "";
  const geometry = buildImageGeometryXml(img.cropShape);
  const picXml = `<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="0" name="Picture"${altAttr}/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip ${blipRelAttr} xmlns:r="${OFFICE_REL_NS}">${alphaMod}</a:blip>${srcRect}${fill}</pic:blipFill><pic:spPr><a:xfrm${xfrmAttrs}><a:off x="0" y="0"/><a:ext cx="${img.cx}" cy="${img.cy}"/></a:xfrm>${geometry}${lnXml}</pic:spPr></pic:pic></a:graphicData></a:graphic>`;
  const linkRId = img.hyperlink
    ? context.hyperlinkMap.get(img.hyperlink)
    : undefined;
  const drawing = buildDrawingXml(img, docPrId, altAttr, picXml, linkRId);
  return `<w:r>${rPrXml}${drawing}</w:r>`;
}
