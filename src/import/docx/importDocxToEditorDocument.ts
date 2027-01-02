import { loadDocxZip } from "@/ooxml/opc/flatOpc.js";
import { normalizeStrictPackage } from "./opc/strictNamespaces.js";
import { readPackageCoreTimestamps } from "@/ooxml/opc/coreProperties.js";
import { readPackageDocumentProperties } from "@/ooxml/opc/documentProperties.js";
import { DOMParser, type Element as XmlElement } from "@xmldom/xmldom";
import type {
  EditorBlockNode,
  EditorDocument,
  EditorDropCap,
  EditorSection,
  EditorTextRun,
} from "@/core/model.js";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
} from "@/core/editorState.js";
import {
  getRunEndnoteReference,
  getRunFootnoteReference,
  normalizePageSettings,
} from "@/core/model.js";
import {
  OFFICE_REL_NS,
  WORD_NS,
  getFirstChildByTagNameNS,
  storyChildren,
  yieldToEventLoop,
} from "./xmlHelpers.js";
import { createAssetRegistry } from "./assetRegistry.js";
import { loadEmbeddedImage } from "./runs/relationships.js";
import { withResolvedPictureBullet } from "@/ooxml/word/pictureBullets.js";
import {
  parseRelationshipsXml,
  loadPartRelationships,
} from "./relationships.js";
import { resolveOpcRelationshipTarget } from "@/ooxml/opc/packageXml.js";
import { parseDocxTheme } from "./theme.js";
import { setThemeColorMapping } from "./themeColors.js";
import { parseSettings } from "./settings.js";
import { readDocumentVariables } from "@/ooxml/word/documentVariables.js";
import { parseNumbering } from "./numbering.js";
import { parseImportedStyles, parseLatentStyles } from "./stylesXml.js";
import {
  importedBodyChunks,
  readAlternativeChunk,
} from "./alternativeChunk.js";
import { parseFontTable, loadEmbeddedFonts } from "./fontTable.js";
import {
  type SectionProperties,
  parseSectionProperties,
  parsePageSettings,
  applyDocGridLinePitch,
} from "./sectionProperties.js";
import { parseParagraphNodes } from "./paragraphs.js";
import { parseTableNode } from "./tables.js";
import {
  createNestedBlockParser,
  parseBlockLevelChild,
  parseSdtBlockNode,
} from "./nestedBlocks.js";
import { parseCustomXmlWrapper } from "./customXmlWrappers.js";
import { parseHeaderFooterXml } from "./headerFooter.js";
import { parseFootnotesXml } from "./footnotes.js";
import { parseEndnotesXml } from "./endnotes.js";
import { collectFootnoteReferences } from "@/core/footnotes.js";
import { collectEndnoteReferences } from "@/core/endnotes.js";
import {
  renumberEndnotesForDocument,
  renumberFootnotesForDocument,
} from "@/core/document/noteRenumberLayout.js";
import { extractBookmarksFromSections } from "./bookmarks.js";
import { extractCommentRangesFromSections } from "./comments.js";
import { extractPermissionRangesFromSections } from "./permissionRanges.js";
import { parseBibliographySources } from "./bibliographySources.js";
import { parseCommentsXml } from "./commentsXml.js";
import { parseGlossaryDocument } from "./glossary.js";
import { readCommentMetadataParts } from "@/ooxml/word/commentMetadataParts.js";
import { createEditorCommentId } from "@/core/editorState.js";
import type { EditorComments } from "@/core/model.js";

const VML_NS = "urn:schemas-microsoft-com:vml";
const OFFICE_VML_NS = "urn:schemas-microsoft-com:office:office";

export type DocxImportStage =
  "opening-docx" | "parsing-document" | "parsing-headers-footers";

export interface ImportDocxToEditorDocumentOptions {
  onProgress?: (stage: DocxImportStage, progress?: number) => void;
  /** Password used to open a password-encrypted DOCX package. */
  password?: string;
}

export async function importDocxToEditorDocument(
  buffer: ArrayBuffer,
  options: ImportDocxToEditorDocumentOptions = {},
  chunkDepth = 0,
): Promise<EditorDocument> {
  options.onProgress?.("opening-docx");
  const zip = await loadDocxZip(buffer, options.password);
  await normalizeStrictPackage(zip);
  const coreTimestamps = await readPackageCoreTimestamps(zip);
  const documentProperties = await readPackageDocumentProperties(zip);
  const documentXml = await zip.file("word/document.xml")?.async("string");
  if (!documentXml) {
    throw new Error("Missing word/document.xml");
  }

  const relsXml = await zip
    .file("word/_rels/document.xml.rels")
    ?.async("string");
  const relsMap = parseRelationshipsXml(relsXml);
  const commentMetadataParts = await readCommentMetadataParts(
    relsXml,
    async (path): Promise<string | null> =>
      (await zip.file(path)?.async("string")) ?? null,
  );

  const stylesXml =
    (await zip.file("word/styles.xml")?.async("string")) ?? null;
  const numberingXml =
    (await zip.file("word/numbering.xml")?.async("string")) ?? null;
  const numberingMaps = parseNumbering(numberingXml, stylesXml);
  const settingsXml =
    (await zip.file("word/settings.xml")?.async("string")) ?? null;
  const settingsRelationships = await loadPartRelationships(
    zip,
    "word/settings.xml",
  );
  const docSettings = parseSettings(settingsXml, settingsRelationships);
  const documentVariables = readDocumentVariables(settingsXml);

  // Bibliography sources: Word's source store lives in a `b:Sources` custom
  // XML package part (`customXml/item1.xml`) discovered from the main part's
  // relationships. Parse it into the document-level registry.
  const sourcesXml =
    (await zip.file("customXml/item1.xml")?.async("string")) ?? null;
  const editorBibliographySources = parseBibliographySources(sourcesXml);
  const fontTableXml =
    (await zip.file("word/fontTable.xml")?.async("string")) ?? null;
  const fontTable = parseFontTable(fontTableXml);
  const embeddedFontAliases = fontTable
    ? await loadEmbeddedFonts(zip, fontTableXml, fontTable)
    : undefined;
  const themeXml =
    (await zip.file("word/theme/theme1.xml")?.async("string")) ?? null;
  const importedThemePresent = themeXml !== null;
  const theme = {
    ...parseDocxTheme(themeXml),
    embeddedFontAliases,
    themeFontLang: docSettings.themeFontLang,
  };
  setThemeColorMapping(theme.colors, docSettings.clrSchemeMapping);
  const importedStyles = parseImportedStyles(stylesXml, theme, numberingMaps);
  const importedLatentStyles = parseLatentStyles(stylesXml);
  options.onProgress?.("parsing-document");
  const document = new DOMParser().parseFromString(
    documentXml,
    "application/xml",
  );
  const background = document.documentElement
    ? getFirstChildByTagNameNS(
        document.documentElement as XmlElement,
        WORD_NS,
        "background",
      )
    : null;
  const importedPageColor =
    background?.getAttribute("w:color") ??
    background?.getAttributeNS(WORD_NS, "color") ??
    null;
  const body = document.getElementsByTagNameNS(WORD_NS, "body")[0];

  if (!body) {
    return {
      ...createEditorDocument([createEditorParagraphFromRuns([{ text: "" }])]),
      ...(coreTimestamps ? { coreTimestamps } : {}),
      ...(documentVariables ? { documentVariables } : {}),
      ...(documentProperties ? { documentProperties } : {}),
      ...(commentMetadataParts ? { commentMetadataParts } : {}),
    };
  }

  // Single registry shared across body, headers and footers so identical
  // images referenced from multiple places dedupe to one stored payload.
  const assets = createAssetRegistry(
    chunkDepth < 5
      ? (bytes): Promise<EditorDocument> =>
          importDocxToEditorDocument(bytes, {}, chunkDepth + 1)
      : undefined,
  );
  assets.parentStyles = importedStyles;

  let importedPageBackgroundPicture:
    import("@/core/model.js").EditorPageBackgroundPicture | undefined;
  const vmlBackground = background
    ? getFirstChildByTagNameNS(background, VML_NS, "background")
    : null;
  const vmlFill = vmlBackground
    ? getFirstChildByTagNameNS(vmlBackground, VML_NS, "fill")
    : null;
  if (vmlFill) {
    const relationshipId =
      vmlFill.getAttributeNS(OFFICE_REL_NS, "id") ??
      vmlFill.getAttribute("r:id") ??
      vmlFill.getAttributeNS(OFFICE_REL_NS, "embed") ??
      undefined;
    const target = relationshipId ? relsMap.get(relationshipId) : undefined;
    const resolvedPath = target
      ? resolveOpcRelationshipTarget("word/document.xml", target)
      : null;
    if (resolvedPath) {
      const src = await loadEmbeddedImage(zip, assets, resolvedPath);
      if (src) {
        const fillType =
          vmlFill.getAttributeNS(VML_NS, "type") ??
          vmlFill.getAttribute("type") ??
          undefined;
        const title =
          vmlFill.getAttributeNS(OFFICE_VML_NS, "title") ??
          vmlFill.getAttribute("o:title") ??
          undefined;
        importedPageBackgroundPicture = {
          src,
          fillMode: fillType === "tile" ? "tile" : "stretch",
          ...(title ? { title } : {}),
        };
      }
    }
  }

  // Picture bullets live in numbering.xml and use that part's own rels.
  // Resolve them into the shared asset registry before parsing paragraphs.
  const numberingRelsXml =
    (await zip.file("word/_rels/numbering.xml.rels")?.async("string")) ?? null;
  const numberingRels = parseRelationshipsXml(numberingRelsXml);
  for (const [id, bullet] of numberingMaps.parsedPictureBullets) {
    const target = bullet.relationshipId
      ? numberingRels.get(bullet.relationshipId)
      : undefined;
    if (!target) continue;
    const src = await loadEmbeddedImage(zip, assets, target);
    if (!src) continue;
    numberingMaps.pictureBullets.set(
      id,
      withResolvedPictureBullet(bullet, src),
    );
  }

  let importedWatermark: import("@/core/model.js").EditorWatermark | null =
    null;

  // Parse body into sections separated by sectPr elements
  const sectionProps: SectionProperties[] = [];
  const sectionBlocks: EditorBlockNode[][] = [[]];
  let pendingPageBreakBefore = false;
  let pendingDropCap: EditorDropCap | null = null;

  const appendBodyBlock = (block: EditorBlockNode): void => {
    if (pendingPageBreakBefore) {
      block.style = { ...(block.style ?? {}), pageBreakBefore: true };
      pendingPageBreakBefore = false;
    }
    if (pendingDropCap && block.type === "paragraph") {
      block.dropCap = pendingDropCap;
      pendingDropCap = null;
    }
    sectionBlocks[sectionBlocks.length - 1]!.push(block);
  };

  // Count total body work items for progress tracking
  let totalBodyWorkItems = 0;
  for (const element of storyChildren(body)) {
    if (element.namespaceURI === WORD_NS && element.localName !== "sectPr") {
      totalBodyWorkItems += 1;
    }
  }
  let completedBodyWorkItems = 0;

  const reportBodyProgress = (): void => {
    completedBodyWorkItems += 1;
    if (totalBodyWorkItems > 0) {
      options.onProgress?.(
        "parsing-document",
        completedBodyWorkItems / totalBodyWorkItems,
      );
    }
  };

  const parseNestedBlocks = createNestedBlockParser(
    numberingMaps,
    zip,
    relsMap,
    assets,
    theme,
  );

  for (const element of storyChildren(body)) {
    if (element.namespaceURI !== WORD_NS) {
      continue;
    }

    if (element.localName === "sectPr") {
      // sectPr marks the end of a section
      sectionProps.push(parseSectionProperties(element));
      sectionBlocks.push([]);
      pendingPageBreakBefore = false;
    } else if (element.localName === "p") {
      const parsedParagraph = await parseParagraphNodes(
        element,
        numberingMaps,
        zip,
        relsMap,
        assets,
        theme,
        parseNestedBlocks,
      );
      for (const paragraph of parsedParagraph.paragraphs) {
        appendBodyBlock(paragraph);
      }
      if (parsedParagraph.dropCapFrame) {
        pendingDropCap = parsedParagraph.dropCapFrame;
      }
      if (parsedParagraph.pageBreakAfter) {
        pendingPageBreakBefore = true;
      }
      // A paragraph may carry its own w:sectPr inside w:pPr. This is how Word
      // writes intermediate section breaks (the final section's sectPr is a
      // direct child of w:body, but every earlier section ends with a sectPr
      // nested in the last paragraph's pPr). Detect it here so multi-section
      // documents don't collapse into a single section.
      const paragraphProperties = getFirstChildByTagNameNS(
        element,
        WORD_NS,
        "pPr",
      );
      const inlineSectPr = paragraphProperties
        ? getFirstChildByTagNameNS(paragraphProperties, WORD_NS, "sectPr")
        : null;
      if (inlineSectPr) {
        sectionProps.push(parseSectionProperties(inlineSectPr));
        sectionBlocks.push([]);
        pendingPageBreakBefore = false;
      }
      reportBodyProgress();
    } else if (element.localName === "altChunk") {
      const relationshipId = element.getAttributeNS(OFFICE_REL_NS, "id");
      for (const block of await readAlternativeChunk(
        element,
        zip,
        relsMap,
        assets,
      )) {
        if (relationshipId) importedBodyChunks.set(block, relationshipId);
        appendBodyBlock(block);
      }
    } else if (element.localName === "tbl") {
      appendBodyBlock(
        await parseTableNode(
          element,
          numberingMaps,
          zip,
          relsMap,
          assets,
          theme,
          parseNestedBlocks,
          importedStyles,
        ),
      );
      reportBodyProgress();
    } else if (element.localName === "sdt") {
      // Block-level content control: unwrap its content into the body flow while
      // preserving the `w:sdt` wrapper on each block for round-trip re-wrapping.
      for (const block of await parseSdtBlockNode(
        element,
        numberingMaps,
        zip,
        relsMap,
        assets,
        theme,
        parseNestedBlocks,
      )) {
        appendBodyBlock(block);
      }
      reportBodyProgress();
    } else if (element.localName === "customXml") {
      const wrapper = parseCustomXmlWrapper(element);
      for (const child of storyChildren(element)) {
        for (const block of await parseBlockLevelChild(
          child,
          numberingMaps,
          zip,
          relsMap,
          assets,
          theme,
          parseNestedBlocks,
        )) {
          block.customXmlWrappers = [
            wrapper,
            ...(block.customXmlWrappers ?? []),
          ];
          appendBodyBlock(block);
        }
      }
      reportBodyProgress();
    }

    // Yield to event loop every 50 items so progress messages are delivered
    await yieldToEventLoop(50, completedBodyWorkItems);
  }

  // Ensure at least one section
  if (sectionProps.length === 0) {
    const defaultSectionProperties = getFirstChildByTagNameNS(
      body,
      WORD_NS,
      "sectPr",
    );
    sectionProps.push(
      defaultSectionProperties
        ? parseSectionProperties(defaultSectionProperties)
        : {
            pageSettings: parsePageSettings(body),
            headerRIds: {},
            footerRIds: {},
          },
    );
  }

  // Build sections with headers/footers
  options.onProgress?.("parsing-headers-footers");
  const sections: EditorSection[] = [];
  const hasHeaderFooterReferences = (props: SectionProperties): boolean =>
    Object.keys(props.headerRIds).length > 0 ||
    Object.keys(props.footerRIds).length > 0;
  const totalSectionsWithHeaders = sectionProps.filter(
    hasHeaderFooterReferences,
  ).length;
  let processedSections = 0;

  const reportHeaderFooterProgress = (): void => {
    processedSections += 1;
    if (totalSectionsWithHeaders > 0) {
      options.onProgress?.(
        "parsing-headers-footers",
        processedSections / totalSectionsWithHeaders,
      );
    }
  };

  const inheritedHeader: {
    default?: EditorBlockNode[];
    first?: EditorBlockNode[];
    even?: EditorBlockNode[];
  } = {};
  const inheritedFooter: {
    default?: EditorBlockNode[];
    first?: EditorBlockNode[];
    even?: EditorBlockNode[];
  } = {};
  for (let i = 0; i < sectionProps.length; i += 1) {
    const props = sectionProps[i]!;
    const blocks = sectionBlocks[i] ?? [];
    applyDocGridLinePitch(blocks, props, docSettings);

    const loadHeaderFooterBlocks = async (
      rId: string | undefined,
      inherited: EditorBlockNode[] | undefined,
    ): Promise<EditorBlockNode[]> => {
      if (!rId) {
        return inherited ? inherited.map((block) => block) : [];
      }
      const target = relsMap.get(rId);
      if (!target) {
        return [];
      }
      let zipPath = target.startsWith("/") ? target.slice(1) : target;
      if (!zipPath.startsWith("word/")) zipPath = `word/${target}`;
      const xml = await zip.file(zipPath)?.async("string");
      const partRelsMap = await loadPartRelationships(zip, zipPath);
      if (!importedWatermark && xml) {
        const textMatch = xml.match(/<v:textpath[^>]*string="([^"]+)"/i);
        const shapeMatch = xml.match(/<v:shape\b([^>]*)>/i);
        const shapeAttrs = shapeMatch?.[1] ?? "";
        const readAttr = (name: string): string | undefined =>
          shapeAttrs.match(new RegExp(`${name}="([^"]+)"`, "i"))?.[1];
        const decodeXmlText = (value: string): string =>
          value
            .replace(/&quot;/g, '"')
            .replace(/&apos;/g, "'")
            .replace(/&lt;/g, "<")
            .replace(/&gt;/g, ">")
            .replace(/&amp;/g, "&");
        if (textMatch?.[1]) {
          importedWatermark = {
            kind: "text",
            text: decodeXmlText(textMatch[1]),
            color: readAttr("fillcolor"),
            opacity: Number(readAttr("fillopacity")) || undefined,
            rotation: Number(readAttr("rotation")) || undefined,
          };
        } else {
          const imageRel = xml.match(
            /<v:imagedata[^>]*(?:r:id|id)="([^"]+)"/i,
          )?.[1];
          const imageTarget = imageRel ? partRelsMap.get(imageRel) : undefined;
          if (imageTarget) {
            const resolvedImageTarget = imageTarget.startsWith("../")
              ? `word/${imageTarget.slice(3)}`
              : imageTarget;
            const src = await loadEmbeddedImage(
              zip,
              assets,
              resolvedImageTarget,
            );
            if (src) {
              importedWatermark = {
                kind: "image",
                src,
                color: readAttr("fillcolor"),
                opacity: Number(readAttr("fillopacity")) || undefined,
                rotation: Number(readAttr("rotation")) || undefined,
              };
            }
          }
        }
      }
      const partBlocks = await parseHeaderFooterXml(
        xml ?? null,
        numberingMaps,
        zip,
        partRelsMap,
        assets,
        theme,
        importedStyles,
      );
      applyDocGridLinePitch(partBlocks, props, docSettings);
      return partBlocks;
    };

    const header = await loadHeaderFooterBlocks(
      props.headerRIds.default,
      inheritedHeader.default,
    );
    const firstPageHeader = await loadHeaderFooterBlocks(
      props.headerRIds.first,
      inheritedHeader.first,
    );
    const evenPageHeader = await loadHeaderFooterBlocks(
      props.headerRIds.even,
      inheritedHeader.even,
    );
    const footer = await loadHeaderFooterBlocks(
      props.footerRIds.default,
      inheritedFooter.default,
    );
    const firstPageFooter = await loadHeaderFooterBlocks(
      props.footerRIds.first,
      inheritedFooter.first,
    );
    const evenPageFooter = await loadHeaderFooterBlocks(
      props.footerRIds.even,
      inheritedFooter.even,
    );
    inheritedHeader.default = header;
    inheritedHeader.first = firstPageHeader;
    inheritedHeader.even = evenPageHeader;
    inheritedFooter.default = footer;
    inheritedFooter.first = firstPageFooter;
    inheritedFooter.even = evenPageFooter;

    if (hasHeaderFooterReferences(props)) {
      reportHeaderFooterProgress();
    }

    // Yield to event loop every 2 sections so progress messages are delivered
    await yieldToEventLoop(2, processedSections);

    const rawPageSettings = props.pageSettings ?? {
      width: 816,
      height: 1056,
      orientation: "portrait" as const,
      margins: {
        top: 96,
        right: 96,
        bottom: 96,
        left: 96,
        header: 48,
        footer: 48,
        gutter: 0,
      },
    };
    const pageSettings = normalizePageSettings(rawPageSettings);

    // w:type lives on the sectPr of the section it describes and says how that
    // section starts relative to the previous one (ECMA-376 17.6.22; Word writes
    // `continuous` on the later section). The first section always begins on a
    // new page, so its breakType is left undefined.
    const breakType = i > 0 ? sectionProps[i]?.breakType : undefined;
    const pageNumbering = props.pageNumbering;
    const lineNumbering = props.lineNumbering;
    const endnotePosition = props.endnotePosition;
    const footnoteSettings = props.footnoteSettings;
    const endnoteSettings = props.endnoteSettings;
    const noEndnote = props.noEndnote;
    const footnoteColumns = props.footnoteColumns;
    const lineGrid =
      props.docGridMode && props.docGridLinePitchPx
        ? {
            pitch: props.docGridLinePitchPx,
            type: props.docGridType,
            charSpace: props.docGridCharSpace,
          }
        : undefined;
    const verticalAlignment = props.verticalAlignment;
    const bidi = props.bidi;
    const paperTray = props.paperTray;
    const formProtected = props.formProtected;
    const propertyRevision = props.propertyRevision
      ? {
          ...props.propertyRevision,
          previous: {
            ...props.propertyRevision.previous,
            pageSettings: normalizePageSettings(
              props.propertyRevision.previous.pageSettings,
            ),
          },
        }
      : undefined;

    sections.push({
      id: `section:${i + 1}`,
      blocks:
        blocks.length > 0
          ? blocks
          : [createEditorParagraphFromRuns([{ text: "" }])],
      pageSettings,
      ...(props.pageBorder ? { pageBorder: props.pageBorder } : {}),
      header: header.length > 0 ? header : undefined,
      firstPageHeader: firstPageHeader.length > 0 ? firstPageHeader : undefined,
      evenPageHeader: evenPageHeader.length > 0 ? evenPageHeader : undefined,
      footer: footer.length > 0 ? footer : undefined,
      firstPageFooter: firstPageFooter.length > 0 ? firstPageFooter : undefined,
      evenPageFooter: evenPageFooter.length > 0 ? evenPageFooter : undefined,
      ...(breakType ? { breakType } : {}),
      ...(pageNumbering ? { pageNumbering } : {}),
      ...(lineNumbering ? { lineNumbering } : {}),
      ...(endnotePosition ? { endnotePosition } : {}),
      ...(footnoteSettings ? { footnoteSettings } : {}),
      ...(endnoteSettings ? { endnoteSettings } : {}),
      ...(noEndnote !== undefined ? { noEndnote } : {}),
      ...(footnoteColumns !== undefined ? { footnoteColumns } : {}),
      ...(lineGrid ? { lineGrid } : {}),
      ...(verticalAlignment ? { verticalAlignment } : {}),
      ...(props.textDirection ? { textDirection: props.textDirection } : {}),
      ...(bidi ? { bidi } : {}),
      ...(paperTray ? { paperTray } : {}),
      ...(formProtected !== undefined ? { formProtected } : {}),
      ...(propertyRevision ? { propertyRevision } : {}),
    });
  }

  // Footnotes: parse `word/footnotes.xml` (if present) and remap inline
  // references inside the body/header/footer paragraphs from the transient
  // `__importedFootnoteRef` marker to the editor's `run.footnoteReference`.
  const footnotesXml =
    (await zip.file("word/footnotes.xml")?.async("string")) ?? null;
  const footnotesPartRels = footnotesXml
    ? await loadPartRelationships(zip, "word/footnotes.xml")
    : new Map<string, string>();
  const parsedFootnotes = await parseFootnotesXml(
    footnotesXml,
    numberingMaps,
    zip,
    footnotesPartRels,
    assets,
    theme,
    importedStyles,
  );
  if (docSettings.footnoteSettings) {
    parsedFootnotes.footnotes.settings = docSettings.footnoteSettings;
  }
  const editorFootnotes =
    Object.keys(parsedFootnotes.footnotes.items).length > 0 ||
    parsedFootnotes.footnotes.separator ||
    parsedFootnotes.footnotes.continuationSeparator ||
    parsedFootnotes.footnotes.continuationNotice ||
    parsedFootnotes.footnotes.settings
      ? parsedFootnotes.footnotes
      : undefined;

  remapImportedFootnoteRefsInSections(sections, parsedFootnotes.byDocxId);

  // Endnotes: parse `word/endnotes.xml` (if present) and remap inline
  // references from the transient `__importedEndnoteRef` marker to the
  // editor's `run.endnoteReference`.
  const endnotesXml =
    (await zip.file("word/endnotes.xml")?.async("string")) ?? null;
  const endnotesPartRels = endnotesXml
    ? await loadPartRelationships(zip, "word/endnotes.xml")
    : new Map<string, string>();
  const parsedEndnotes = await parseEndnotesXml(
    endnotesXml,
    numberingMaps,
    zip,
    endnotesPartRels,
    assets,
    theme,
    importedStyles,
  );
  if (docSettings.endnoteSettings) {
    parsedEndnotes.endnotes.settings = docSettings.endnoteSettings;
  }
  const editorEndnotes =
    Object.keys(parsedEndnotes.endnotes.items).length > 0 ||
    parsedEndnotes.endnotes.separator ||
    parsedEndnotes.endnotes.continuationSeparator ||
    parsedEndnotes.endnotes.continuationNotice ||
    parsedEndnotes.endnotes.settings
      ? parsedEndnotes.endnotes
      : undefined;

  remapImportedEndnoteRefsInSections(sections, parsedEndnotes.byDocxId);

  // Bookmarks: extract the transient `__importedBookmark` markers into a
  // document-level registry and strip the zero-length marker runs. Must run
  // after section paragraphs exist (anchors reference paragraph ids).
  const editorBookmarks = extractBookmarksFromSections(sections);

  // Comments: pair the `__importedComment` range markers (start/end anchors)
  // with the comment bodies in `word/comments.xml` (+ resolved flags in
  // `word/commentsExtended.xml`) into a document-level registry. Anchors may
  // live in body, headers/footers, notes or text boxes.
  const noteStories: Array<EditorBlockNode[] | undefined> = [
    ...Object.values(editorFootnotes?.items ?? {}).map((note) => note.blocks),
    editorFootnotes?.separator,
    editorFootnotes?.continuationSeparator,
    editorFootnotes?.continuationNotice,
    ...Object.values(editorEndnotes?.items ?? {}).map((note) => note.blocks),
    editorEndnotes?.separator,
    editorEndnotes?.continuationSeparator,
    editorEndnotes?.continuationNotice,
  ];
  const commentRanges = extractCommentRangesFromSections(sections, noteStories);
  // Permission ranges share the same marker-stream lifetime as bookmarks and
  // comments; extract after notes exist so note-story anchors resolve too.
  const editorPermissionRanges = extractPermissionRangesFromSections(
    sections,
    noteStories,
  );
  const commentsXml =
    (await zip.file("word/comments.xml")?.async("string")) ?? null;
  const commentsExtendedXml =
    (await zip.file("word/commentsExtended.xml")?.async("string")) ?? null;
  const commentRelsMap = await loadPartRelationships(zip, "word/comments.xml");
  const parseCommentBlocks = createNestedBlockParser(
    numberingMaps,
    zip,
    commentRelsMap,
    assets,
    theme,
  );
  const commentBodies = await parseCommentsXml(
    commentsXml,
    commentsExtendedXml,
    parseCommentBlocks,
  );
  const editorComments = buildEditorComments(commentRanges, commentBodies);

  let importedGlossary:
    import("@/core/model.js").EditorBuildingBlock[] | undefined;
  const glossaryPath = Object.keys(zip.files).find(
    (path): boolean =>
      !zip.files[path]?.dir &&
      /(^|\/)glossary(\/|.*)document\.xml$/i.test(path),
  );
  if (glossaryPath) {
    const glossaryXml = await zip.file(glossaryPath)?.async("string");
    if (glossaryXml) {
      const glossaryRels = await loadPartRelationships(zip, glossaryPath);
      importedGlossary = await parseGlossaryDocument(
        glossaryXml,
        numberingMaps,
        zip,
        glossaryRels,
        assets,
        theme,
      );
    }
  }

  const shouldPreserveSections =
    sections.length > 1 ||
    sections.some(
      (section): boolean =>
        (section.header?.length ?? 0) > 0 ||
        (section.firstPageHeader?.length ?? 0) > 0 ||
        (section.evenPageHeader?.length ?? 0) > 0 ||
        (section.footer?.length ?? 0) > 0 ||
        (section.firstPageFooter?.length ?? 0) > 0 ||
        (section.evenPageFooter?.length ?? 0) > 0 ||
        section.breakType !== undefined ||
        section.pageNumbering !== undefined ||
        section.lineNumbering !== undefined ||
        section.endnotePosition !== undefined ||
        section.footnoteSettings !== undefined ||
        section.endnoteSettings !== undefined ||
        section.noEndnote !== undefined ||
        section.footnoteColumns !== undefined ||
        section.lineGrid !== undefined ||
        section.verticalAlignment !== undefined ||
        section.textDirection !== undefined ||
        section.bidi !== undefined ||
        section.paperTray !== undefined ||
        section.formProtected !== undefined ||
        section.pageBorder !== undefined,
    );

  const trimLeadingCustomMark = (
    blocks: EditorBlockNode[],
    customMark: string,
  ): EditorBlockNode[] => {
    const first = blocks[0];
    if (first?.type !== "paragraph") return blocks;
    let remaining = customMark;
    let changed = false;
    const runs = first.runs.map((run) => {
      if (!remaining || !run.text) return run;
      if (run.text.startsWith(remaining)) {
        changed = true;
        const nextText = run.text.slice(remaining.length);
        remaining = "";
        return nextText === run.text ? run : { ...run, text: nextText };
      }
      if (remaining.startsWith(run.text)) {
        changed = true;
        remaining = remaining.slice(run.text.length);
        return { ...run, text: "" };
      }
      return run;
    });
    return changed ? [{ ...first, runs }, ...blocks.slice(1)] : blocks;
  };
  const normalizeCustomNoteMarks = (
    document: EditorDocument,
  ): EditorDocument => {
    const marks = new Map<string, string>();
    for (const { run } of collectFootnoteReferences(document)) {
      const ref = getRunFootnoteReference(run);
      if (ref?.customMark)
        marks.set(`footnote:${ref.footnoteId}`, ref.customMark);
    }
    for (const { run } of collectEndnoteReferences(document)) {
      const ref = getRunEndnoteReference(run);
      if (ref?.customMark)
        marks.set(`endnote:${ref.endnoteId}`, ref.customMark);
    }
    if (marks.size === 0) return document;
    let footnotesChanged = false;
    let endnotesChanged = false;
    const footnotes = document.footnotes
      ? {
          ...document.footnotes,
          items: Object.fromEntries(
            Object.entries(document.footnotes.items).map(([id, note]) => {
              const mark = marks.get(`footnote:${id}`);
              if (!mark) return [id, note];
              const blocks = trimLeadingCustomMark(note.blocks, mark);
              if (blocks === note.blocks) return [id, note];
              footnotesChanged = true;
              return [id, { ...note, blocks }];
            }),
          ),
        }
      : undefined;
    const endnotes = document.endnotes
      ? {
          ...document.endnotes,
          items: Object.fromEntries(
            Object.entries(document.endnotes.items).map(([id, note]) => {
              const mark = marks.get(`endnote:${id}`);
              if (!mark) return [id, note];
              const blocks = trimLeadingCustomMark(note.blocks, mark);
              if (blocks === note.blocks) return [id, note];
              endnotesChanged = true;
              return [id, { ...note, blocks }];
            }),
          ),
        }
      : undefined;
    if (!footnotesChanged && !endnotesChanged) return document;
    return {
      ...document,
      ...(footnotesChanged ? { footnotes } : {}),
      ...(endnotesChanged ? { endnotes } : {}),
    };
  };

  const hasAssets = Object.keys(assets.assets).length > 0;

  const finalize = (doc: EditorDocument): EditorDocument => {
    if (importedThemePresent) {
      const themeName = theme.data?.name?.toLowerCase() ?? "";
      const knownTheme = (
        ["oasis", "office", "facet", "integral", "ion", "retrospect"] as const
      ).find((id) => themeName.includes(id));
      doc.design = {
        ...(doc.design ?? {}),
        ...(knownTheme ? { themeId: knownTheme } : {}),
        ...(theme.data ? { themeData: theme.data } : {}),
      };
    }
    if (importedPageColor || importedPageBackgroundPicture) {
      doc.design = {
        ...(doc.design ?? {}),
        ...(importedPageColor
          ? { pageColor: `#${importedPageColor.replace(/^#/, "")}` }
          : {}),
        ...(importedPageBackgroundPicture
          ? { pageBackgroundPicture: importedPageBackgroundPicture }
          : {}),
      };
    }
    if (importedWatermark) {
      doc.design = { ...(doc.design ?? {}), watermark: importedWatermark };
    }
    const settingsPatch: NonNullable<EditorDocument["settings"]> = {};
    if (docSettings.hideSpellingErrors !== undefined)
      settingsPatch.hideSpellingErrors = docSettings.hideSpellingErrors;
    if (docSettings.hideGrammaticalErrors !== undefined)
      settingsPatch.hideGrammaticalErrors = docSettings.hideGrammaticalErrors;
    if (docSettings.trackRevisions !== undefined)
      settingsPatch.trackRevisions = docSettings.trackRevisions;
    if (docSettings.doNotTrackMoves !== undefined)
      settingsPatch.doNotTrackMoves = docSettings.doNotTrackMoves;
    if (docSettings.removePersonalInformation !== undefined)
      settingsPatch.removePersonalInformation =
        docSettings.removePersonalInformation;
    if (docSettings.removeDateAndTime !== undefined)
      settingsPatch.removeDateAndTime = docSettings.removeDateAndTime;
    if (docSettings.documentProtection)
      settingsPatch.documentProtection = docSettings.documentProtection;
    if (docSettings.mailMerge) settingsPatch.mailMerge = docSettings.mailMerge;
    if (docSettings.displayBackgroundShape !== undefined)
      settingsPatch.displayBackgroundShape = docSettings.displayBackgroundShape;
    if (docSettings.defaultTabStop !== undefined)
      settingsPatch.defaultTabStop = docSettings.defaultTabStop;
    if (docSettings.zoomPercent !== undefined)
      settingsPatch.zoomPercent = docSettings.zoomPercent;
    if (docSettings.zoomFitMode !== undefined)
      settingsPatch.zoomFitMode = docSettings.zoomFitMode;
    if (!docSettings.adjustLineHeightInTable)
      settingsPatch.adjustLineHeightInTable = false;
    if (docSettings.doNotExpandShiftReturn !== undefined)
      settingsPatch.doNotExpandShiftReturn = docSettings.doNotExpandShiftReturn;
    if (docSettings.decimalSymbol !== undefined)
      settingsPatch.decimalSymbol = docSettings.decimalSymbol;
    if (docSettings.listSeparator !== undefined)
      settingsPatch.listSeparator = docSettings.listSeparator;
    if (docSettings.allowSpaceOfSameStyleInTable)
      settingsPatch.allowSpaceOfSameStyleInTable = true;
    if (docSettings.doNotUseHTMLParagraphAutoSpacing !== undefined)
      settingsPatch.doNotUseHTMLParagraphAutoSpacing =
        docSettings.doNotUseHTMLParagraphAutoSpacing;
    if (docSettings.autoHyphenation) settingsPatch.autoHyphenation = true;
    if (docSettings.doNotHyphenateCaps) settingsPatch.doNotHyphenateCaps = true;
    if (docSettings.mirrorMargins) settingsPatch.mirrorMargins = true;
    if (docSettings.gutterAtTop !== undefined)
      settingsPatch.gutterAtTop = docSettings.gutterAtTop;
    if (docSettings.attachedTemplate !== undefined)
      settingsPatch.attachedTemplate = docSettings.attachedTemplate;
    if (docSettings.linkStyles !== undefined)
      settingsPatch.linkStyles = docSettings.linkStyles;
    if (docSettings.compatibilityMode !== undefined)
      settingsPatch.compatibilityMode = docSettings.compatibilityMode;
    if (docSettings.themeFontLang !== undefined)
      settingsPatch.themeFontLang = docSettings.themeFontLang;
    if (docSettings.clrSchemeMapping !== undefined)
      settingsPatch.clrSchemeMapping = docSettings.clrSchemeMapping;
    if (docSettings.math !== undefined) settingsPatch.math = docSettings.math;
    if (docSettings.characterSpacingControl !== undefined)
      settingsPatch.characterSpacingControl =
        docSettings.characterSpacingControl;
    if (docSettings.drawingGridHorizontalSpacing !== undefined)
      settingsPatch.drawingGridHorizontalSpacing =
        docSettings.drawingGridHorizontalSpacing;
    if (docSettings.drawingGridVerticalSpacing !== undefined)
      settingsPatch.drawingGridVerticalSpacing =
        docSettings.drawingGridVerticalSpacing;
    if (docSettings.proofState)
      settingsPatch.proofState = docSettings.proofState;
    if (docSettings.rsidRoot) settingsPatch.rsidRoot = docSettings.rsidRoot;
    if (docSettings.rsids) settingsPatch.rsids = docSettings.rsids;
    if (docSettings.docId) settingsPatch.docId = docSettings.docId;
    if (docSettings.consecutiveHyphenLimit !== undefined)
      settingsPatch.consecutiveHyphenLimit = docSettings.consecutiveHyphenLimit;
    if (docSettings.hyphenationZone !== undefined)
      settingsPatch.hyphenationZone = docSettings.hyphenationZone;
    if (Object.keys(settingsPatch).length > 0) {
      doc.settings = { ...(doc.settings ?? {}), ...settingsPatch };
    }
    if (fontTable) {
      doc.fontTable = fontTable;
    }
    if (coreTimestamps) doc.coreTimestamps = coreTimestamps;
    if (documentProperties) doc.documentProperties = documentProperties;
    if (documentVariables) doc.documentVariables = documentVariables;
    if (Object.keys(assets.chunkStyles).length) {
      doc.styles = { ...doc.styles, ...assets.chunkStyles };
    }
    let result = doc;
    const mergeNoteStories = <T extends { items: Record<string, unknown> }>(
      parent: T | undefined,
      chunk: T | undefined,
    ): T | undefined => {
      if (!parent && !chunk) return undefined;
      return {
        ...(chunk ?? {}),
        ...(parent ?? {}),
        items: { ...(chunk?.items ?? {}), ...(parent?.items ?? {}) },
      } as T;
    };
    const mergedFootnotes = mergeNoteStories(
      editorFootnotes,
      assets.chunkFootnotes,
    );
    const mergedEndnotes = mergeNoteStories(
      editorEndnotes,
      assets.chunkEndnotes,
    );
    if (mergedFootnotes) {
      result.footnotes = mergedFootnotes;
    }
    if (mergedEndnotes) {
      result.endnotes = mergedEndnotes;
    }
    if (mergedFootnotes) {
      // Materialize markers ("1", "2", ...) from references in document order
      // and prune any footnote body that ends up unreferenced.
      result = renumberFootnotesForDocument(result);
    }
    if (mergedEndnotes) {
      result = renumberEndnotesForDocument(result);
    }
    result = normalizeCustomNoteMarks(result);
    if (editorBookmarks) {
      result.bookmarks = editorBookmarks;
    }
    if (editorPermissionRanges) {
      result.permissionRanges = editorPermissionRanges;
    }
    if (editorBibliographySources) {
      result.bibliographySources = editorBibliographySources;
    }
    if (editorComments || assets.chunkComments) {
      const chunkComments = assets.chunkComments;
      const parentComments = editorComments;
      result.comments = {
        items: {
          ...(chunkComments?.items ?? {}),
          ...(parentComments?.items ?? {}),
        },
        order: [
          ...new Set([
            ...(parentComments?.order ?? []),
            ...(chunkComments?.order ?? []),
          ]),
        ],
      };
    }
    if (commentMetadataParts) {
      result.commentMetadataParts = commentMetadataParts;
    }
    if (importedGlossary !== undefined) {
      result.glossary = importedGlossary;
    }
    return result;
  };

  if (shouldPreserveSections) {
    const doc = createEditorDocument([]);
    doc.sections = sections;
    if (sections.length === 1) {
      doc.pageSettings = sections[0]!.pageSettings;
    }
    if (importedStyles) {
      doc.styles = importedStyles;
    }
    if (importedLatentStyles) {
      doc.latentStyles = importedLatentStyles;
    }
    if (hasAssets) {
      doc.assets = assets.assets;
    }
    return finalize(doc);
  }

  // Single section: use flat blocks for compatibility
  const singleSection = sections[0];
  const doc = createEditorDocument(
    singleSection?.blocks.length > 0
      ? singleSection.blocks
      : [createEditorParagraphFromRuns([{ text: "" }])],
    singleSection?.pageSettings,
  );
  if (hasAssets) {
    doc.assets = assets.assets;
  }
  if (importedStyles) {
    doc.styles = importedStyles;
  }
  if (importedLatentStyles) {
    doc.latentStyles = importedLatentStyles;
  }
  return finalize(doc);
}

/**
 * Join comment range anchors (keyed by DOCX id) with the parsed comment bodies
 * into a document-level {@link EditorComments} registry. Comments are emitted in
 * DOCX-id numeric order for a deterministic registry. A comment with neither a
 * range nor a body is skipped; one with a body but no range is still kept so its
 * text survives the round-trip (Word tolerates a body-only comment).
 */
function buildEditorComments(
  ranges: Map<string, import("./comments.js").CommentRange>,
  bodies: Map<string, import("./commentsXml.js").ParsedCommentBody>,
): EditorComments | undefined {
  const docxIds = new Set<string>([...ranges.keys(), ...bodies.keys()]);
  if (docxIds.size === 0) {
    return undefined;
  }
  const sorted = [...docxIds].sort((a, b): number => {
    const na = Number.parseInt(a, 10);
    const nb = Number.parseInt(b, 10);
    if (Number.isNaN(na) || Number.isNaN(nb)) {
      return a.localeCompare(b);
    }
    return na - nb;
  });

  const localIdByDocxId = new Map<string, string>();
  for (const docxId of sorted) {
    localIdByDocxId.set(docxId, createEditorCommentId());
  }
  const localIdByParaId = new Map<string, string>();
  for (const [docxId, body] of bodies) {
    const localId = localIdByDocxId.get(docxId);
    if (localId && body.paraId) {
      localIdByParaId.set(body.paraId, localId);
    }
  }

  const items: EditorComments["items"] = {};
  const order: string[] = [];
  for (const docxId of sorted) {
    const range = ranges.get(docxId);
    const body = bodies.get(docxId);
    if (!range && !body) {
      continue;
    }
    const id = localIdByDocxId.get(docxId)!;
    const parentId = body?.parentParaId
      ? localIdByParaId.get(body.parentParaId)
      : undefined;
    const docxIdNum = Number.parseInt(docxId, 10);
    items[id] = {
      id,
      author: body?.author ?? "",
      ...(body?.initials ? { initials: body.initials } : {}),
      ...(body?.date !== undefined ? { date: body.date } : {}),
      ...(body?.dateUtc !== undefined ? { dateUtc: body.dateUtc } : {}),
      ...(body?.resolved ? { resolved: body.resolved } : {}),
      ...(parentId ? { parentId } : {}),
      text: body?.text ?? "",
      ...(body?.blocks ? { blocks: body.blocks } : {}),
      ...(range?.start ? { start: range.start } : {}),
      ...(range?.end ? { end: range.end } : {}),
      ...(Number.isNaN(docxIdNum) ? {} : { docxIdHint: docxIdNum }),
    };
    order.push(id);
  }

  return order.length > 0 ? { items, order } : undefined;
}

// Calls `visit` for every top-level block in every zone of every section.
// Used by the footnote/endnote remap passes which each need to reach every
// block without duplicating the zone-iteration boilerplate.
function walkSectionBlocks(
  sections: EditorSection[],
  visit: (block: EditorBlockNode) => void,
): void {
  for (const section of sections) {
    section.blocks.forEach(visit);
    section.header?.forEach(visit);
    section.firstPageHeader?.forEach(visit);
    section.evenPageHeader?.forEach(visit);
    section.footer?.forEach(visit);
    section.firstPageFooter?.forEach(visit);
    section.evenPageFooter?.forEach(visit);
  }
}

/**
 * Walk every paragraph in the sections and convert the transient
 * `__importedFootnoteRef` markers (left by `paragraphs.ts`) into proper
 * `run.footnoteReference` fields pointing to the local footnote ids.
 *
 * Runs that reference an unknown docxId are stripped of the marker so they
 * don't leak as fake references in the model.
 */
function remapImportedFootnoteRefsInSections(
  sections: EditorSection[],
  byDocxId: Map<string, import("@/core/model.js").EditorFootnote>,
): void {
  const remapBlock = (block: EditorBlockNode): void => {
    if (block.type === "paragraph") {
      block.runs.forEach((run, index): void => {
        const runWithRef = run as EditorTextRun & {
          __importedFootnoteRef?: { docxId: string; customMark?: string };
        };
        const transient = runWithRef.__importedFootnoteRef;
        if (!transient) return;
        delete runWithRef.__importedFootnoteRef;
        const footnote = byDocxId.get(transient.docxId);
        if (!footnote) {
          // Dangling reference (unknown id). Drop the marker but keep the
          // (probably empty) run text so we don't blow up the paragraph.
          return;
        }
        // Replace the transient text run with a proper footnoteReference member.
        block.runs[index] = {
          id: run.id,
          text: run.text,
          styles: run.styles,
          revision: run.revision,
          kind: "footnoteReference",
          footnoteReference: {
            footnoteId: footnote.id,
            ...(transient.customMark
              ? { customMark: transient.customMark }
              : {}),
          },
        };
      });
      return;
    }
    for (const row of block.rows) {
      for (const cell of row.cells) {
        for (const p of cell.blocks) {
          remapBlock(p);
        }
      }
    }
  };
  walkSectionBlocks(sections, remapBlock);
}

/**
 * Endnote counterpart of {@link remapImportedFootnoteRefsInSections}: converts
 * the transient `__importedEndnoteRef` markers into proper
 * `run.endnoteReference` fields pointing to the local endnote ids.
 */
function remapImportedEndnoteRefsInSections(
  sections: EditorSection[],
  byDocxId: Map<string, import("@/core/model.js").EditorEndnote>,
): void {
  const remapBlock = (block: EditorBlockNode): void => {
    if (block.type === "paragraph") {
      block.runs.forEach((run, index): void => {
        const runWithRef = run as EditorTextRun & {
          __importedEndnoteRef?: { docxId: string; customMark?: string };
        };
        const transient = runWithRef.__importedEndnoteRef;
        if (!transient) return;
        delete runWithRef.__importedEndnoteRef;
        const endnote = byDocxId.get(transient.docxId);
        if (!endnote) {
          // Dangling reference (unknown id). Drop the marker.
          return;
        }
        // Replace the transient text run with a proper endnoteReference member.
        block.runs[index] = {
          id: run.id,
          text: run.text,
          styles: run.styles,
          revision: run.revision,
          kind: "endnoteReference",
          endnoteReference: {
            endnoteId: endnote.id,
            ...(transient.customMark
              ? { customMark: transient.customMark }
              : {}),
          },
        };
      });
      return;
    }
    for (const row of block.rows) {
      for (const cell of row.cells) {
        for (const p of cell.blocks) {
          remapBlock(p);
        }
      }
    }
  };
  walkSectionBlocks(sections, remapBlock);
}
