import JSZip from "jszip";
import { applyPackageCoreTimestamps } from "@/ooxml/opc/coreProperties.js";
import { writePackageApplicationProperties } from "@/ooxml/opc/applicationProperties.js";
import { applyCanonicalDocumentProperties } from "@/ooxml/opc/documentProperties.js";
import type {
  EditorBlockNode,
  EditorDocument,
  EditorDocxSourcePackage,
  EditorTextBoxData,
} from "@/core/model.js";
import { getDocumentSections, resolveImageSrc } from "@/core/model.js";
import { EMU_PER_PX } from "@/core/units.js";
import { imageExtensionFromMime } from "@/utils/imageFormats.js";
import type {
  DocContext,
  ExportBuildState,
  NumberingContext,
  PartDefinition,
  SectionReferenceDefinition,
} from "./docxTypes.js";
import { escapeXml } from "./xmlUtils.js";
import { buildBookmarkExportPlan } from "./bookmarksXml.js";
import { buildPermissionRangeExportPlan } from "./permissionRangesXml.js";
import {
  buildCommentExportPlan,
  buildCommentsPartXml,
  buildCommentsExtendedPartXml,
  collectCommentBodyBlocksForExport,
} from "./commentsXml.js";
import {
  buildFootnoteIdMap,
  buildFootnotesXml,
  collectReferencedFootnotesForExport,
  type ReferencedFootnote,
} from "./footnotesXml.js";
import {
  buildEndnoteIdMap,
  buildEndnotesXml,
  collectReferencedEndnotesForExport,
  type ReferencedEndnote,
} from "./endnotesXml.js";
import { buildStylesXml } from "./stylesXml.js";
import {
  buildContentTypesXml,
  buildRootRelationshipsXml,
  buildDocumentRelationshipsXml,
  buildSettingsXml,
  buildSettingsRelationshipsXml,
  buildPartRelationshipsXml,
  buildFontTableXml,
} from "./docxPackageXml.js";
import { buildNumberingContext, buildNumberingXml } from "./docxNumbering.js";
import { visitBlocks } from "./docxBlockVisitor.js";
import { buildDocumentXml, buildHeaderFooterXml } from "./docxDocumentXml.js";
import { buildGlossaryXml } from "./glossaryXml.js";
import { buildBibliographySourcesXml } from "./bibliographySourcesXml.js";
import { renumberImageCaptionsInDocument } from "@/core/document/imageCaptions.js";
import { COMMENT_METADATA_PARTS } from "@/ooxml/word/commentMetadataParts.js";
import { buildThemeXml } from "./themeXml.js";
import { mainContentTypeForFlavor } from "@/ooxml/word/macroAndSignature.js";
import {
  inspectDocxOpaqueObjects,
  OpaqueObjectPreservationError,
} from "@/ooxml/word/opaqueObjects.js";
import { planOpaqueStoryRelocation } from "@/ooxml/word/opaqueStoryRelocation.js";
import { normalizeOpcPartPath } from "@/ooxml/opc/packageXml.js";
import {
  serializeNativeSmartArtParts,
  smartArtPartDescriptors,
} from "./nativeSmartArtXml.js";
import { serializeNativeChartXml } from "./nativeChartXml.js";
import { normalizeAuthoredChartFloating } from "@/core/nativeChartFloating.js";
import { applyDocxPrivacyRedaction } from "./privacyRedaction.js";

function buildPartContext(
  blocks: EditorBlockNode[],
  numberingContext: NumberingContext,
  state: ExportBuildState,
  document: EditorDocument,
  includeSmartArtCache = false,
): DocContext {
  const images: DocContext["images"] = [];
  const imageMap = new Map<string, string>();
  const charts: DocContext["charts"] = [];
  const chartMap = new Map<string, string>();
  const smartArts: DocContext["smartArts"] = [];
  const textBoxDocPrIds = new Map<string, number>();
  const textBoxDrawingMetadata: NonNullable<
    DocContext["textBoxDrawingMetadata"]
  > = new Map();
  const hyperlinks: Array<{ rId: string; href: string }> = [];
  const hyperlinkMap = new Map<string, string>();
  const registerHyperlink = (
    target: string | null | undefined,
  ): string | undefined => {
    if (!target || target.startsWith("#")) return undefined;
    let rId = hyperlinkMap.get(target);
    if (!rId) {
      rId = `rIdLink${hyperlinks.length + 1}`;
      hyperlinkMap.set(target, rId);
      hyperlinks.push({ rId, href: target });
    }
    return rId;
  };

  visitBlocks(blocks, (paragraph): void => {
    for (const run of paragraph.runs) {
      const link = run.styles?.link;
      registerHyperlink(link);

      if (run.kind === "textBox" && !textBoxDocPrIds.has(run.id)) {
        textBoxDocPrIds.set(run.id, state.nextTextBoxDocPrId);
        state.nextTextBoxDocPrId += 1;
      }
      if (run.kind === "textBox") {
        const textBox = run.textBox;
        const directLink = link
          ? undefined
          : textBox.hyperlink?.startsWith("#")
            ? undefined
            : textBox.hyperlink;
        if (directLink) registerHyperlink(directLink);
        const effectiveLink = link
          ? link.startsWith("#")
            ? undefined
            : link
          : directLink;
        textBoxDrawingMetadata.set(run.id, {
          ...(textBox.hidden ? { hidden: true } : {}),
          ...(textBox.decorative ? { decorative: true } : {}),
          ...(effectiveLink ? { hyperlink: effectiveLink } : {}),
          ...(textBox.relativeWidth
            ? { relativeWidth: textBox.relativeWidth }
            : {}),
          ...(textBox.relativeHeight
            ? { relativeHeight: textBox.relativeHeight }
            : {}),
          ...(textBox.textWarp ? { textWarp: textBox.textWarp } : {}),
        });
        const registerTextBoxFill = (
          box: EditorTextBoxData,
          key: string,
        ): void => {
          const fillStyle = box.shape?.fillStyle;
          if (fillStyle?.type === "picture" && !imageMap.has(key)) {
            const imageNumber = state.nextImageId;
            const rId = `rIdImg${imageNumber}`;
            const cx = Math.round(box.width * EMU_PER_PX);
            const cy = Math.round(box.height * EMU_PER_PX);
            if (fillStyle.linkedSrc) {
              images.push({
                rId,
                runId: key,
                kind: "linked",
                target: fillStyle.linkedSrc,
                cx,
                cy,
                fillMode: fillStyle.fillMode,
                fillRect: fillStyle.fillRect,
                tile: fillStyle.tile,
              });
              imageMap.set(key, rId);
              state.nextImageId += 1;
            } else {
              const resolvedSrc = resolveImageSrc(document, fillStyle.src);
              const match = resolvedSrc.match(/^data:([^;,]+);base64,(.*)$/);
              if (match) {
                const ext = imageExtensionFromMime(match[1]!);
                if (ext) {
                  images.push({
                    rId,
                    runId: key,
                    kind: "embedded",
                    target: `media/image${imageNumber}.${ext}`,
                    base64: match[2],
                    cx,
                    cy,
                    fillMode: fillStyle.fillMode,
                    fillRect: fillStyle.fillRect,
                    tile: fillStyle.tile,
                  });
                  imageMap.set(key, rId);
                  state.nextImageId += 1;
                }
              }
            }
          }
          if (box.group) {
            box.group.children.forEach((child, index) => {
              registerTextBoxFill(child.data, `${key}:${index}`);
            });
          }
        };
        registerTextBoxFill(textBox, run.id);
        // Canvas background picture fill: register under a stable non-colliding key
        // that matches the writer's `${runId}:canvas` canvas run id.
        if (
          textBox.group?.canvas?.fillStyle?.type === "picture" &&
          !imageMap.has(`${run.id}:canvas`)
        ) {
          const canvasBox: EditorTextBoxData = {
            ...textBox,
            shape: {
              ...textBox.shape,
              fillStyle: textBox.group.canvas.fillStyle,
            },
          };
          registerTextBoxFill(canvasBox, `${run.id}:canvas`);
        }
      }

      if (run.kind === "nativeChart" && !chartMap.has(run.id)) {
        let chartNumber = state.nextChartId;
        let chartPath = "";
        let rId = "";
        do {
          chartPath = `word/charts/chart${chartNumber}.xml`;
          rId = `rIdOasisChart${chartNumber}`;
          chartNumber += 1;
        } while (
          state.occupiedPartPaths?.has(chartPath) ||
          state.occupiedRelationshipIds?.has(rId)
        );
        state.nextChartId = chartNumber;
        const docPrId = state.nextChartDocPrId;
        state.nextChartDocPrId += 1;
        const chart = run.nativeChart;
        const width =
          Number.isFinite(chart.width) && chart.width > 0 ? chart.width : 480;
        const height =
          Number.isFinite(chart.height) && chart.height > 0
            ? chart.height
            : 288;
        const floating = normalizeAuthoredChartFloating(chart.floating);
        charts.push({
          rId,
          target: chartPath.slice("word/".length),
          runId: run.id,
          chartPath,
          docPrId,
          cx: Math.round(width * EMU_PER_PX),
          cy: Math.round(height * EMU_PER_PX),
          width,
          height,
          ...(floating ? { floating } : {}),
          xml: serializeNativeChartXml(chart.model),
        });
        chartMap.set(run.id, rId);
      }

      if (
        run.kind === "nativeSmartArt" &&
        !smartArts.some((entry) => entry.runId === run.id)
      ) {
        let number = state.nextSmartArtId;
        while (
          smartArtPartDescriptors(number, includeSmartArtCache).some(
            (part) =>
              state.occupiedPartPaths?.has(part.path) ||
              state.occupiedRelationshipIds?.has(part.rId),
          )
        )
          number++;
        state.nextSmartArtId = number + 1;
        const data = run.nativeSmartArt;
        const width =
          Number.isFinite(data.width) && data.width > 0 ? data.width : 480;
        const height =
          Number.isFinite(data.height) && data.height > 0 ? data.height : 288;
        smartArts.push({
          runId: run.id,
          docPrId: state.nextSmartArtDocPrId++,
          cx: Math.round(width * EMU_PER_PX),
          cy: Math.round(height * EMU_PER_PX),
          parts: serializeNativeSmartArtParts(
            data.model,
            number,
            includeSmartArtCache ? { width, height } : undefined,
          ),
        });
      }

      if (run.kind === "signatureLine") {
        const preview = run.signatureLine.preview;
        if (!preview) continue;
        const imageNumber = state.nextImageId;
        const rId = `rIdImg${imageNumber}`;
        const cx = Math.round(run.signatureLine.width * EMU_PER_PX);
        const cy = Math.round(run.signatureLine.height * EMU_PER_PX);
        if (preview.linkedSrc) {
          images.push({
            rId,
            runId: run.id,
            kind: "linked",
            target: preview.linkedSrc,
            cx,
            cy,
          });
          imageMap.set(run.id, rId);
          state.nextImageId += 1;
          continue;
        }
        if (!preview.src) continue;
        const resolvedSrc = resolveImageSrc(document, preview.src);
        const match = resolvedSrc.match(/^data:([^;,]+);base64,(.*)$/);
        if (!match) continue;
        const ext = imageExtensionFromMime(match[1]!);
        if (!ext) continue;
        images.push({
          rId,
          runId: run.id,
          kind: "embedded",
          target: `media/image${imageNumber}.${ext}`,
          base64: match[2],
          cx,
          cy,
        });
        imageMap.set(run.id, rId);
        state.nextImageId += 1;
        continue;
      }

      if (run.kind !== "image") {
        continue;
      }

      const imageNumber = state.nextImageId;
      const rId = `rIdImg${imageNumber}`;
      const directLink = link
        ? undefined
        : run.image.hyperlink?.startsWith("#")
          ? undefined
          : run.image.hyperlink;
      if (directLink) registerHyperlink(directLink);
      const effectiveLink = link
        ? link.startsWith("#")
          ? undefined
          : link
        : directLink;
      const common = {
        rId,
        runId: run.id,
        cx: Math.round(run.image.width * EMU_PER_PX),
        cy: Math.round(run.image.height * EMU_PER_PX),
        alt: run.image.alt,
        title: run.image.title,
        hidden: run.image.hidden,
        decorative: run.image.decorative,
        hyperlink: effectiveLink,
        relativeWidth: run.image.relativeWidth,
        relativeHeight: run.image.relativeHeight,
        crop: run.image.crop,
        cropShape: run.image.cropShape,
        cropFit: run.image.cropFit,
        fillMode: run.image.fillMode,
        fillRect: run.image.fillRect,
        tile: run.image.tile,
        border: run.image.border,
        rotation: run.image.rotation,
        flipH: run.image.flipH,
        flipV: run.image.flipV,
        transparency: run.image.transparency,
        floating: run.image.floating,
        wrapPolygon: run.image.wrapPolygon,
      };

      if (run.image.linkedSrc) {
        images.push({
          ...common,
          kind: "linked",
          target: run.image.linkedSrc,
        });
        imageMap.set(run.id, rId);
        state.nextImageId += 1;
        continue;
      }

      // Image src may be an "asset:<id>" reference into the document's
      // asset registry — resolve it to the actual data URL before parsing.
      const resolvedSrc = resolveImageSrc(document, run.image.src);
      const match = resolvedSrc.match(/^data:([^;,]+);base64,(.*)$/);
      if (!match) {
        continue;
      }
      const ext = imageExtensionFromMime(match[1]!);
      if (!ext) {
        // Unsupported image MIME type: skip rather than emit an invalid part.
        continue;
      }

      const base64 = match[2];
      const target = `media/image${imageNumber}.${ext}`;
      images.push({
        ...common,
        kind: "embedded",
        target,
        base64,
      });
      imageMap.set(run.id, rId);
      state.nextImageId += 1;
    }
  });

  return {
    authorizedOpaqueFragments: state.authorizedOpaqueFragments,
    numberingInfo: numberingContext.numberingInfo,
    definitions: numberingContext.definitions,
    images,
    imageMap,
    charts,
    chartMap,
    smartArts,
    textBoxDocPrIds,
    textBoxDrawingMetadata,
    hyperlinks,
    hyperlinkMap,
  };
}

function buildDocumentProtectionXml(
  protection:
    | {
        edit?: string;
        enforcement: boolean;
        formatting?: boolean;
        cryptProviderType?: string;
        hash?: string;
        salt?: string;
        spinCount?: number;
        algorithm?: string;
        sourceXml: string;
      }
    | undefined,
): string | undefined {
  if (!protection) {
    return undefined;
  }
  // When password-related attributes are modeled, rebuild w:documentProtection
  // from the model so the hash/salt/spinCount/algorithm round-trip through
  // canonical export. Otherwise fall back to the preserved source XML.
  const hasPasswordAttrs =
    protection.cryptProviderType !== undefined ||
    protection.hash !== undefined ||
    protection.salt !== undefined ||
    protection.spinCount !== undefined ||
    protection.algorithm !== undefined;
  if (!hasPasswordAttrs) {
    return protection.sourceXml;
  }
  const attrs: string[] = [];
  if (protection.edit) {
    attrs.push(`w:edit="${escapeXml(protection.edit)}"`);
  }
  attrs.push(`w:enforcement="${Number(protection.enforcement)}"`);
  if (protection.formatting !== undefined) {
    attrs.push(`w:formatting="${Number(protection.formatting)}"`);
  }
  if (protection.cryptProviderType) {
    attrs.push(
      `w:cryptProviderType="${escapeXml(protection.cryptProviderType)}"`,
    );
  }
  if (protection.hash) {
    attrs.push(`w:hash="${escapeXml(protection.hash)}"`);
  }
  if (protection.salt) {
    attrs.push(`w:salt="${escapeXml(protection.salt)}"`);
  }
  if (protection.spinCount !== undefined) {
    attrs.push(`w:spinCount="${protection.spinCount}"`);
  }
  if (protection.algorithm) {
    attrs.push(`w:cryptAlgorithmSid="${escapeXml(protection.algorithm)}"`);
  }
  return `<w:documentProtection ${attrs.join(" ")} />`;
}

function buildMailMergeXml(
  mailMerge:
    | {
        viewMergedData?: boolean;
        mainDocumentType?: string;
        dataType?: string;
        checkErrors?: string;
        destination?: string;
        sendMailMessage?: boolean;
        mailSubject?: string;
        mailAsAttachment?: boolean;
        doNotSuppressBlankLines?: boolean;
        updateFields?: boolean;
        headerSource?: string;
        dataSource?: string;
      }
    | undefined,
): string | undefined {
  if (!mailMerge) {
    return undefined;
  }
  const attrs: string[] = [];
  if (mailMerge.viewMergedData !== undefined) {
    attrs.push(`w:viewMergedData="${Number(mailMerge.viewMergedData)}"`);
  }
  if (mailMerge.mainDocumentType) {
    attrs.push(`w:mainDocumentType="${escapeXml(mailMerge.mainDocumentType)}"`);
  }
  if (mailMerge.dataType) {
    attrs.push(`w:dataType="${escapeXml(mailMerge.dataType)}"`);
  }
  if (mailMerge.checkErrors) {
    attrs.push(`w:checkErrors="${escapeXml(mailMerge.checkErrors)}"`);
  }
  if (mailMerge.destination) {
    attrs.push(`w:destination="${escapeXml(mailMerge.destination)}"`);
  }
  if (mailMerge.sendMailMessage !== undefined) {
    attrs.push(`w:sendMailMessage="${Number(mailMerge.sendMailMessage)}"`);
  }
  if (mailMerge.mailSubject) {
    attrs.push(`w:mailSubject="${escapeXml(mailMerge.mailSubject)}"`);
  }
  if (mailMerge.mailAsAttachment !== undefined) {
    attrs.push(`w:mailAsAttachment="${Number(mailMerge.mailAsAttachment)}"`);
  }
  if (mailMerge.doNotSuppressBlankLines !== undefined) {
    attrs.push(
      `w:doNotSuppressBlankLines="${Number(mailMerge.doNotSuppressBlankLines)}"`,
    );
  }
  if (mailMerge.updateFields !== undefined) {
    attrs.push(`w:updateFields="${Number(mailMerge.updateFields)}"`);
  }
  const childXml: string[] = [];
  if (mailMerge.headerSource) {
    childXml.push(
      `<w:headerSource w:val="${escapeXml(mailMerge.headerSource)}"/>`,
    );
  }
  if (mailMerge.dataSource) {
    childXml.push(`<w:dataSource w:val="${escapeXml(mailMerge.dataSource)}"/>`);
  }
  const children = childXml.length > 0 ? childXml.join("") : "";
  return `<w:mailMerge ${attrs.join(" ")}>${children}</w:mailMerge>`;
}

function pageBackgroundImageEntry(
  document: EditorDocument,
): DocContext["images"][number] | undefined {
  const picture = document.design?.pageBackgroundPicture;
  if (!picture?.src) return undefined;
  const resolved = resolveImageSrc(document, picture.src);
  const match = resolved.match(/^data:([^;,]+);base64,(.*)$/);
  if (!match) return undefined;
  const ext = imageExtensionFromMime(match[1]!);
  if (!ext) return undefined;
  return {
    rId: "rIdOasisPageBackground",
    runId: "__pageBackground",
    kind: "embedded",
    target: `media/page-background.${ext}`,
    base64: match[2],
    cx: 1,
    cy: 1,
  };
}

function watermarkImageEntry(
  document: EditorDocument,
): DocContext["images"][number] | undefined {
  const watermark = document.design?.watermark;
  if (watermark?.kind !== "image" || !watermark.src) return undefined;
  const resolved = resolveImageSrc(document, watermark.src);
  const match = resolved.match(/^data:([^;,]+);base64,(.*)$/);
  if (!match) return undefined;
  const ext = imageExtensionFromMime(match[1]!);
  if (!ext) return undefined;
  return {
    rId: "rIdWatermark",
    runId: "__watermark",
    kind: "embedded",
    target: `media/watermark.${ext}`,
    base64: match[2],
    cx: 1,
    cy: 1,
  };
}

// Writes a notes part (footnotes or endnotes) and its relationships file when
// images or hyperlinks are present. Avoids duplicating the identical block for
// footnotes and endnotes inside exportEditorDocumentToDocx.
function writeNotePart(
  zip: JSZip,
  partName: string,
  part: { xml: string; partContext: DocContext } | null,
): void {
  if (!part) return;
  zip.file(`word/${partName}.xml`, part.xml);
  if (
    part.partContext.images.length > 0 ||
    part.partContext.hyperlinks.length > 0 ||
    part.partContext.charts.length > 0 ||
    part.partContext.smartArts.length > 0
  ) {
    zip.file(
      `word/_rels/${partName}.xml.rels`,
      buildPartRelationshipsXml(
        part.partContext.images,
        part.partContext.hyperlinks,
        part.partContext.charts,
        part.partContext.smartArts,
      ),
    );
  }
}

const BIBLIOGRAPHY_ITEM_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/customXmlProps" Target="itemProps1.xml"/></Relationships>`;
const BIBLIOGRAPHY_ITEM_PROPS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><ds:datastoreItem xmlns:ds="http://schemas.openxmlformats.org/officeDocument/2006/customXml" ds:itemID="{3315B9A8-2323-4554-B8B2-1234567890AB}"><ds:schemaRefs><ds:schemaRef ds:uri="http://schemas.openxmlformats.org/officeDocument/2006/bibliography"/></ds:schemaRefs></ds:datastoreItem>`;

/** Canonical export never emits an unbound opaque XML fragment. */
export async function exportEditorDocumentToDocx(
  document: EditorDocument,
): Promise<ArrayBuffer> {
  const withProperties = await applyCanonicalDocumentProperties(
    await buildDocx(document),
    document,
  );
  return applyDocxPrivacyRedaction(
    await applyPackageCoreTimestamps(withProperties, document),
    document,
  );
}

/** Internal incomplete package: usable ONLY for original-source overlay or
 * baseline hashing. The authority comes from re-inspection of the OPC source,
 * never a caller-controlled boolean or the serialized inventory cache.
 * The final source-backed export must still audit owner, multiplicity and
 * dependency bytes. No new editable XML is accepted here. */
export async function rebuildDocxForSourceOverlay(
  document: EditorDocument,
  source: EditorDocxSourcePackage,
): Promise<ArrayBuffer> {
  const inspected = inspectDocxOpaqueObjects(source);
  const errors = inspected.diagnostics.filter((d) => d.level === "error");
  if (errors.length) throw new OpaqueObjectPreservationError(errors);
  const authorized: NonNullable<DocContext["authorizedOpaqueFragments"]> =
    new Map(
      inspected.objects.map((object) => [
        object.fragmentXml,
        {
          signature: object.signature,
          kind: object.kind,
          relationshipIds: object.relationshipIds,
        },
      ]),
    );
  const intent = document.opaqueRelocationIntent;
  if (!intent) return buildDocx(document, authorized);
  const plan = planOpaqueStoryRelocation(
    source,
    intent,
    intent.destinationOwner,
  );
  const moved = plan.destinationRun;
  return buildDocx(
    document,
    new Map([
      ...authorized,
      [
        moved.fragmentXml,
        {
          signature: moved.signature,
          kind: moved.objectKind,
          relationshipIds: moved.relationshipIds,
        },
      ],
    ]),
  );
}

async function buildDocx(
  document: EditorDocument,
  authorizedOpaqueFragments?: DocContext["authorizedOpaqueFragments"],
): Promise<ArrayBuffer> {
  document = renumberImageCaptionsInDocument(document);
  const zip = new JSZip();
  const numberingContext = buildNumberingContext(document);
  const occupiedPartPaths = new Set<string>();
  const occupiedRelationshipIds = new Set<string>();
  const source = document.sourcePackage;
  if (source) {
    for (const path of Object.keys(source.parts)) {
      occupiedPartPaths.add(normalizeOpcPartPath(path));
    }
    for (const path of Object.keys(source.contentTypes?.overrides ?? {})) {
      occupiedPartPaths.add(normalizeOpcPartPath(path));
    }
    for (const relationship of source.rootRelationships ?? []) {
      occupiedRelationshipIds.add(relationship.id);
    }
    for (const part of Object.values(source.parts)) {
      for (const relationship of part.relationships ?? []) {
        occupiedRelationshipIds.add(relationship.id);
      }
    }
  }
  const buildState: ExportBuildState = {
    authorizedOpaqueFragments,
    nextImageId: 1,
    // High base so text-box docPr ids never collide with image docPr ids.
    nextTextBoxDocPrId: 1000001,
    nextChartId: 1,
    nextSmartArtId: 1,
    nextSmartArtDocPrId: 3000001,
    nextChartDocPrId: 2000001,
    occupiedPartPaths,
    occupiedRelationshipIds,
  };
  const sections = getDocumentSections(document);
  const watermarkImage = watermarkImageEntry(document);
  const pageBackgroundImage = pageBackgroundImageEntry(document);

  // Footnotes: assign DOCX `w:id` values in reading order so reference runs
  // and body entries stay in sync. Bodies that aren't referenced are dropped.
  const referencedFootnotes: ReferencedFootnote[] =
    collectReferencedFootnotesForExport(document);
  const footnoteIdMap = buildFootnoteIdMap(referencedFootnotes);
  const hasFootnotes = referencedFootnotes.length > 0;

  // Endnotes: same id-assignment discipline as footnotes, but written to a
  // separate `word/endnotes.xml` part.
  const referencedEndnotes: ReferencedEndnote[] =
    collectReferencedEndnotesForExport(document);
  const endnoteIdMap = buildEndnoteIdMap(referencedEndnotes);
  const hasEndnotes = referencedEndnotes.length > 0;

  // Bookmarks: assign deterministic w:ids once and share the per-paragraph
  // event map across body and header/footer contexts (paragraph ids are unique).
  const bookmarkEvents = buildBookmarkExportPlan(document);
  // Comments: same id-assignment + per-paragraph event sharing as bookmarks.
  const commentPlan = buildCommentExportPlan(document);
  // Permission ranges share the annotation id space with comments.
  const commentIds = new Set(
    (commentPlan?.comments ?? []).map((entry): number => entry.wId),
  );
  const permissionRangeEvents = buildPermissionRangeExportPlan(document, {
    reservedIds: commentIds,
  });

  // Stamp the shared cross-part references (footnote/endnote id maps, bookmark
  // and comment event maps) onto a context produced by buildPartContext.
  const annotateContext = (ctx: DocContext): DocContext => {
    ctx.footnoteIdMap = footnoteIdMap;
    ctx.endnoteIdMap = endnoteIdMap;
    ctx.bookmarkEventsByParagraph = bookmarkEvents;
    ctx.permissionRangeEventsByParagraph = permissionRangeEvents;
    ctx.commentEventsByParagraph = commentPlan?.eventsByParagraph;
    return ctx;
  };

  const bodyContext = annotateContext(
    buildPartContext(
      sections.flatMap((section): EditorBlockNode[] => section.blocks),
      numberingContext,
      buildState,
      document,
      true, // MS-ODRAWXML §2.1.3: persisted drawing is related to the main Word story.
    ),
  );
  if (pageBackgroundImage) {
    bodyContext.images.push({ ...pageBackgroundImage });
  }
  const hasComments = commentPlan !== undefined;
  const commentMetadataParts = document.commentMetadataParts;
  const parts: PartDefinition[] = [];
  const sectionReferences: SectionReferenceDefinition[] = sections.map(
    (): SectionReferenceDefinition => ({}),
  );
  let nextHeaderIndex = 1;
  let nextFooterIndex = 1;

  sections.forEach((section, sectionIndex): void => {
    const addPart = (
      kind: "header" | "footer",
      type: "default" | "first" | "even",
      blocks: EditorBlockNode[] | undefined,
    ): void => {
      if (
        (!blocks || blocks.length === 0) &&
        !(kind === "header" && document.design?.watermark?.kind === "text") &&
        !(kind === "header" && watermarkImage !== undefined)
      ) {
        return;
      }
      const partBlocks = blocks ?? [];
      const partIndex = kind === "header" ? nextHeaderIndex : nextFooterIndex;
      const relPrefix = kind === "header" ? "Header" : "Footer";
      const path = `${kind}${partIndex}.xml`;
      const relId = `rId${relPrefix}${partIndex}`;
      // Footnote/endnote references in headers/footers must use the same
      // numeric ids as the body so they resolve to the correct note bodies.
      const context = annotateContext(
        buildPartContext(partBlocks, numberingContext, buildState, document),
      );
      if (kind === "header" && watermarkImage) {
        context.images.push({ ...watermarkImage });
      }
      parts.push({
        kind,
        type,
        path,
        relId,
        blocks: partBlocks,
        context,
      });
      const referenceKey = kind === "header" ? "header" : "footer";
      (sectionReferences[sectionIndex]![referenceKey] ??= {})[type] = { relId };
      if (kind === "header") {
        nextHeaderIndex += 1;
      } else {
        nextFooterIndex += 1;
      }
    };

    addPart("header", "first", section.firstPageHeader);
    addPart("header", "even", section.evenPageHeader);
    addPart("header", "default", section.header);
    addPart("footer", "first", section.firstPageFooter);
    addPart("footer", "even", section.evenPageFooter);
    addPart("footer", "default", section.footer);
  });

  const hasNumbering = numberingContext.definitions.length > 0;
  const hasEvenAndOddHeaders = sections.some(
    (section): boolean =>
      (section.evenPageHeader?.length ?? 0) > 0 ||
      (section.evenPageFooter?.length ?? 0) > 0,
  );
  const hasDocumentSettings =
    hasEvenAndOddHeaders ||
    document.settings?.documentProtection !== undefined ||
    document.settings?.hideSpellingErrors !== undefined ||
    document.settings?.hideGrammaticalErrors !== undefined ||
    document.settings?.trackRevisions !== undefined ||
    document.settings?.doNotTrackMoves !== undefined ||
    document.settings?.removePersonalInformation !== undefined ||
    document.settings?.removeDateAndTime !== undefined ||
    document.settings?.displayBackgroundShape !== undefined ||
    document.settings?.mailMerge !== undefined ||
    document.settings?.characterSpacingControl !== undefined ||
    document.settings?.drawingGridHorizontalSpacing !== undefined ||
    document.settings?.drawingGridVerticalSpacing !== undefined ||
    document.settings?.proofState !== undefined ||
    document.settings?.rsidRoot !== undefined ||
    (document.settings?.rsids !== undefined &&
      document.settings.rsids.length > 0) ||
    document.settings?.docId !== undefined ||
    document.settings?.defaultTabStop !== undefined ||
    document.settings?.zoomPercent !== undefined ||
    document.settings?.zoomFitMode !== undefined ||
    document.settings?.adjustLineHeightInTable !== undefined ||
    document.settings?.compatibilityMode !== undefined ||
    document.settings?.doNotExpandShiftReturn !== undefined ||
    document.settings?.decimalSymbol !== undefined ||
    document.settings?.listSeparator !== undefined ||
    document.settings?.allowSpaceOfSameStyleInTable !== undefined ||
    document.settings?.doNotUseHTMLParagraphAutoSpacing !== undefined ||
    document.settings?.autoHyphenation !== undefined ||
    document.settings?.consecutiveHyphenLimit !== undefined ||
    document.settings?.hyphenationZone !== undefined ||
    document.settings?.doNotHyphenateCaps !== undefined ||
    document.settings?.mirrorMargins !== undefined ||
    document.settings?.gutterAtTop !== undefined ||
    document.settings?.attachedTemplate !== undefined ||
    document.settings?.linkStyles !== undefined ||
    document.settings?.themeFontLang !== undefined ||
    document.settings?.clrSchemeMapping !== undefined ||
    document.settings?.math !== undefined ||
    document.footnotes?.settings !== undefined ||
    document.endnotes?.settings !== undefined ||
    (document.documentVariables !== undefined &&
      Object.keys(document.documentVariables).length > 0);
  // Comment bodies are their own story: build a part context so images and
  // hyperlinks inside them get rels in `word/_rels/comments.xml.rels`.
  const commentPartContext = commentPlan
    ? buildPartContext(
        collectCommentBodyBlocksForExport(commentPlan),
        numberingContext,
        buildState,
        document,
      )
    : null;
  const hasGlossary = document.glossary !== undefined;
  const glossaryPartContext = hasGlossary
    ? buildPartContext(
        (document.glossary ?? []).flatMap((entry) => entry.blocks),
        numberingContext,
        buildState,
        document,
      )
    : null;
  const allImages = [
    ...bodyContext.images,
    ...parts.flatMap((part) => part.context.images),
    ...(commentPartContext?.images ?? []),
    ...(glossaryPartContext?.images ?? []),
  ];
  // Build the footnotes part XML now so its image/hyperlink registry can be
  // merged into `allImages` (binaries are written to the same `word/media/`).
  const footnotesPart = hasFootnotes
    ? buildFootnotesXml(
        document,
        referencedFootnotes,
        numberingContext,
        buildState,
        (blocks): DocContext =>
          annotateContext(
            buildPartContext(blocks, numberingContext, buildState, document),
          ),
        document.styles,
        footnoteIdMap,
      )
    : null;
  if (footnotesPart) {
    allImages.push(...footnotesPart.partContext.images);
  }
  const endnotesPart = hasEndnotes
    ? buildEndnotesXml(
        document,
        referencedEndnotes,
        numberingContext,
        buildState,
        (blocks): DocContext =>
          annotateContext(
            buildPartContext(blocks, numberingContext, buildState, document),
          ),
        document.styles,
        endnoteIdMap,
      )
    : null;
  if (endnotesPart) {
    allImages.push(...endnotesPart.partContext.images);
  }
  const allCharts = [
    ...bodyContext.charts,
    ...parts.flatMap((part) => part.context.charts),
    ...(commentPartContext?.charts ?? []),
    ...(footnotesPart?.partContext.charts ?? []),
    ...(endnotesPart?.partContext.charts ?? []),
    ...(glossaryPartContext?.charts ?? []),
  ];
  const allSmartArts = [
    ...bodyContext.smartArts,
    ...parts.flatMap((part) => part.context.smartArts),
    ...(commentPartContext?.smartArts ?? []),
    ...(footnotesPart?.partContext.smartArts ?? []),
    ...(endnotesPart?.partContext.smartArts ?? []),
    ...(glossaryPartContext?.smartArts ?? []),
  ].flatMap((entry) => entry.parts);
  const imageExtensions = allImages
    .filter((img): boolean => img.kind === "embedded")
    .map((img): string | undefined =>
      img.target.split(".").pop()?.toLowerCase(),
    )
    .filter((ext): ext is string => Boolean(ext));

  const hasStyles =
    document.styles != null && Object.keys(document.styles).length > 0;
  const hasFontTable = (document.fontTable?.length ?? 0) > 0;
  const hasTheme = document.design !== undefined;
  const hasBibliographySources =
    (document.bibliographySources?.order?.length ?? 0) > 0;

  zip.file(
    "[Content_Types].xml",
    buildContentTypesXml(
      hasNumbering,
      imageExtensions,
      hasDocumentSettings,
      parts,
      hasFootnotes,
      hasEndnotes,
      hasStyles,
      hasComments,
      hasFontTable,
      hasTheme,
      commentMetadataParts,
      allCharts.map((chart): string => chart.chartPath),
      allSmartArts,
      document.fontTable?.some((font) => !!font.embedded),
      mainContentTypeForFlavor(
        document.packageFlavor ?? document.sourcePackage?.flavor ?? "docx",
      ),
      hasGlossary,
      hasBibliographySources,
    ),
  );
  zip.file("_rels/.rels", buildRootRelationshipsXml());
  zip.file(
    "word/document.xml",
    buildDocumentXml(
      document,
      bodyContext,
      sectionReferences,
      pageBackgroundImage !== undefined,
    ),
  );

  if (hasStyles) {
    zip.file(
      "word/styles.xml",
      buildStylesXml(
        document.styles!,
        numberingContext.styleNumbering,
        document.latentStyles,
      ),
    );
  }

  if (hasNumbering) {
    zip.file(
      "word/numbering.xml",
      buildNumberingXml(numberingContext.definitions),
    );
  }

  if (
    hasStyles ||
    hasNumbering ||
    hasDocumentSettings ||
    bodyContext.images.length > 0 ||
    bodyContext.hyperlinks.length > 0 ||
    bodyContext.charts.length > 0 ||
    bodyContext.smartArts.length > 0 ||
    parts.length > 0 ||
    hasFootnotes ||
    hasEndnotes ||
    hasComments ||
    hasFontTable ||
    hasTheme ||
    commentMetadataParts !== undefined
  ) {
    zip.file(
      "word/_rels/document.xml.rels",
      buildDocumentRelationshipsXml(
        hasNumbering,
        hasDocumentSettings,
        bodyContext.images,
        bodyContext.hyperlinks,
        parts,
        hasFootnotes,
        hasEndnotes,
        hasStyles,
        hasComments,
        hasFontTable,
        hasTheme,
        commentMetadataParts,
        bodyContext.charts,
        bodyContext.smartArts,
        hasGlossary,
        hasBibliographySources,
      ),
    );
  }

  if (commentMetadataParts) {
    for (const [kind, xml] of Object.entries(commentMetadataParts) as [
      keyof typeof commentMetadataParts,
      string | undefined,
    ][]) {
      if (xml) {
        zip.file(COMMENT_METADATA_PARTS[kind].path, xml);
      }
    }
  }

  if (hasFontTable) {
    zip.file("word/fontTable.xml", buildFontTableXml(document.fontTable!, zip));
  }

  if (hasTheme) {
    zip.file("word/theme/theme1.xml", buildThemeXml(document.design));
  }

  if (hasDocumentSettings) {
    zip.file(
      "word/settings.xml",
      buildSettingsXml(
        hasEvenAndOddHeaders,
        document.settings?.defaultTabStop,
        document.footnotes?.settings,
        document.endnotes?.settings,
        document.settings?.allowSpaceOfSameStyleInTable,
        document.settings?.doNotUseHTMLParagraphAutoSpacing,
        {
          autoHyphenation: document.settings?.autoHyphenation,
          consecutiveHyphenLimit: document.settings?.consecutiveHyphenLimit,
          hyphenationZone: document.settings?.hyphenationZone,
          doNotHyphenateCaps: document.settings?.doNotHyphenateCaps,
        },
        document.documentVariables,
        buildDocumentProtectionXml(document.settings?.documentProtection),
        buildMailMergeXml(document.settings?.mailMerge),
        document.settings?.mirrorMargins,
        document.settings?.adjustLineHeightInTable,
        document.settings?.compatibilityMode,
        document.settings?.doNotExpandShiftReturn,
        document.settings?.gutterAtTop,
        document.settings?.trackRevisions,
        document.settings?.doNotTrackMoves,
        document.settings?.hideSpellingErrors,
        document.settings?.hideGrammaticalErrors,
        document.settings?.zoomPercent,
        document.settings?.decimalSymbol,
        document.settings?.listSeparator,
        document.settings?.removePersonalInformation,
        document.settings?.removeDateAndTime,
        document.settings?.attachedTemplate,
        document.settings?.linkStyles,
        document.settings?.themeFontLang,
        document.settings?.clrSchemeMapping,
        document.settings?.zoomFitMode,
        document.settings?.math,
        document.settings?.characterSpacingControl,
        document.settings?.displayBackgroundShape,
        document.settings?.drawingGridHorizontalSpacing,
        document.settings?.drawingGridVerticalSpacing,
        document.settings?.proofState,
        document.settings?.rsidRoot,
        document.settings?.rsids,
        document.settings?.docId,
      ),
    );
    if (document.settings?.attachedTemplate) {
      zip.file(
        "word/_rels/settings.xml.rels",
        buildSettingsRelationshipsXml(document.settings.attachedTemplate),
      );
    }
  }

  for (const part of parts) {
    zip.file(
      `word/${part.path}`,
      buildHeaderFooterXml(
        part.kind,
        part.blocks,
        part.context,
        document.styles,
        document.design?.watermark,
      ),
    );
    if (
      part.context.images.length > 0 ||
      part.context.hyperlinks.length > 0 ||
      part.context.charts.length > 0 ||
      part.context.smartArts.length > 0
    ) {
      zip.file(
        `word/_rels/${part.path}.rels`,
        buildPartRelationshipsXml(
          part.context.images,
          part.context.hyperlinks,
          part.context.charts,
          part.context.smartArts,
        ),
      );
    }
  }

  writeNotePart(zip, "footnotes", footnotesPart);
  writeNotePart(zip, "endnotes", endnotesPart);

  if (commentPlan) {
    zip.file(
      "word/comments.xml",
      buildCommentsPartXml(
        commentPlan,
        commentPartContext ?? undefined,
        document.styles,
      ),
    );
    if (
      commentPartContext &&
      (commentPartContext.images.length > 0 ||
        commentPartContext.hyperlinks.length > 0 ||
        commentPartContext.charts.length > 0 ||
        commentPartContext.smartArts.length > 0)
    ) {
      zip.file(
        "word/_rels/comments.xml.rels",
        buildPartRelationshipsXml(
          commentPartContext.images,
          commentPartContext.hyperlinks,
          commentPartContext.charts,
          commentPartContext.smartArts,
        ),
      );
    }
    zip.file(
      "word/commentsExtended.xml",
      buildCommentsExtendedPartXml(commentPlan),
    );
  }

  for (const img of allImages) {
    if (img.kind === "embedded" && img.base64) {
      zip.file(`word/${img.target}`, img.base64, { base64: true });
    }
  }

  for (const chart of allCharts) {
    zip.file(chart.chartPath, chart.xml);
  }

  for (const part of allSmartArts) zip.file(part.path, part.xml);

  if (glossaryPartContext) {
    zip.file(
      "word/glossary/document.xml",
      buildGlossaryXml(document, glossaryPartContext, document.styles),
    );
    if (
      glossaryPartContext.images.length > 0 ||
      glossaryPartContext.hyperlinks.length > 0 ||
      glossaryPartContext.charts.length > 0 ||
      glossaryPartContext.smartArts.length > 0
    ) {
      zip.file(
        "word/glossary/_rels/document.xml.rels",
        buildPartRelationshipsXml(
          glossaryPartContext.images,
          glossaryPartContext.hyperlinks,
          glossaryPartContext.charts,
          glossaryPartContext.smartArts,
          "../",
        ),
      );
    }
  }

  // Bibliography sources: Word discovers the `b:Sources` data store through
  // the main part's relationships, as a default-typed custom XML part.
  if (hasBibliographySources && document.bibliographySources) {
    zip.file(
      "customXml/item1.xml",
      buildBibliographySourcesXml(document.bibliographySources),
    );
    zip.file("customXml/_rels/item1.xml.rels", BIBLIOGRAPHY_ITEM_RELS);
    zip.file("customXml/itemProps1.xml", BIBLIOGRAPHY_ITEM_PROPS);
  }

  if (!authorizedOpaqueFragments) {
    await writePackageApplicationProperties(zip, document);
  }
  return zip.generateAsync({ type: "arraybuffer" });
}

export async function exportEditorDocumentToDocxBlob(
  document: EditorDocument,
): Promise<Blob> {
  const buffer = await exportEditorDocumentToDocx(document);
  const flavor =
    document.packageFlavor ?? document.sourcePackage?.flavor ?? "docx";
  const mime =
    flavor === "docm"
      ? "application/vnd.ms-word.document.macroEnabled.12"
      : flavor === "dotx"
        ? "application/vnd.openxmlformats-officedocument.wordprocessingml.template"
        : flavor === "dotm"
          ? "application/vnd.ms-word.template.macroEnabledTemplate.12"
          : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  return new Blob([buffer], { type: mime });
}
