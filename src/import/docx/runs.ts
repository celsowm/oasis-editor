import type JSZip from "jszip";
import { XMLSerializer, type Element as XmlElement } from "@xmldom/xmldom";
import type { EditorSdtBlockWrapper } from "@/core/model.js";
import { createEditorNodeId } from "@/core/editorState.js";
import {
  WORD_NS,
  OFFICE_REL_NS,
  getFirstChildByTagNameNS,
  getAttributeValue,
} from "./xmlHelpers.js";
import { MATH_NS, parseMathExpression } from "./math.js";
import type { AssetRegistry } from "./assetRegistry.js";
import type { DocxImportTheme } from "./theme.js";
import { parseSdtPr } from "./contentControls.js";
import { parseCustomXmlWrapper } from "./customXmlWrappers.js";
import type { NumberingMaps } from "./numbering.js";
import { appendInlineRun } from "./runs/inlineRun.js";
import {
  parseBookmarkMarker,
  parseCommentMarker,
  parseMoveRangeMarker,
  parseRevisionContainer,
} from "./runs/markers.js";
import { RunFields } from "./runs/fields.js";
import type {
  ImportedRun,
  ParseNestedBlocks,
  RunImportContext,
} from "./runs/types.js";

export type { ImportedRun, ParseNestedBlocks } from "./runs/types.js";
export { getRunInstructionText } from "./runs/fields.js";
export { parseRunElement } from "./runs/runElement.js";

function hyperlinkTarget(
  element: XmlElement,
  relsMap: Map<string, string>,
): string | null {
  const id =
    element.getAttribute("r:id") ??
    element.getAttributeNS(OFFICE_REL_NS, "id") ??
    "";
  const href = relsMap.get(id);
  if (href) return href;
  const anchor = getAttributeValue(element, "anchor");
  return anchor ? `#${anchor}` : (href ?? null);
}

// Keep the positional import API used by the paragraph parser.
export async function parseRunsContainer(
  container: XmlElement,
  _numberingMaps: NumberingMaps,
  zip: JSZip,
  relsMap: Map<string, string>,
  assets: AssetRegistry,
  theme: DocxImportTheme,
  inheritedLink?: string | null,
  parseNestedBlocks?: ParseNestedBlocks,
): Promise<ImportedRun[]> {
  return parseContainer(
    container,
    { zip, relsMap, assets, theme, parseNestedBlocks },
    inheritedLink,
  );
}

async function parseContainer(
  container: XmlElement,
  context: RunImportContext,
  inheritedLink?: string | null,
): Promise<ImportedRun[]> {
  const runs: ImportedRun[] = [];
  const fields = new RunFields(runs);

  for (let index = 0; index < container.childNodes.length; index += 1) {
    const node = container.childNodes[index];
    if (node?.nodeType !== node.ELEMENT_NODE) {
      continue;
    }

    const element = node as XmlElement;
    if (
      element.namespaceURI === MATH_NS &&
      (element.localName === "oMath" || element.localName === "oMathPara")
    ) {
      runs.push({ text: "\uFFFC", math: parseMathExpression(element) });
      continue;
    }
    if (element.namespaceURI !== WORD_NS) {
      continue;
    }

    if (
      element.localName === "bookmarkStart" ||
      element.localName === "bookmarkEnd"
    ) {
      const marker = parseBookmarkMarker(element);
      if (!marker) {
        continue;
      }
      runs.push({ text: "", bookmark: marker });
      continue;
    }

    if (
      element.localName === "commentRangeStart" ||
      element.localName === "commentRangeEnd"
    ) {
      const marker = parseCommentMarker(element);
      if (!marker) {
        continue;
      }
      runs.push({ text: "", comment: marker });
      continue;
    }

    const moveRangeMarker = parseMoveRangeMarker(element);
    if (moveRangeMarker) {
      runs.push({ text: "", revisionRangeMarker: moveRangeMarker });
      continue;
    }

    const revision = parseRevisionContainer(element);
    if (revision) {
      const nestedRuns = await parseContainer(element, context, inheritedLink);
      for (const nestedRun of nestedRuns) {
        runs.push({
          ...nestedRun,
          revision: nestedRun.revision ?? revision,
        });
      }
      continue;
    }

    if (element.localName === "sdt") {
      const sdtContent = getFirstChildByTagNameNS(
        element,
        WORD_NS,
        "sdtContent",
      );
      if (!sdtContent) {
        continue;
      }
      const sdtPr = getFirstChildByTagNameNS(element, WORD_NS, "sdtPr");
      const sdtEndPr = getFirstChildByTagNameNS(element, WORD_NS, "sdtEndPr");
      const wrapper: EditorSdtBlockWrapper = {
        groupId: createEditorNodeId("sdt"),
        sdtPr: parseSdtPr(sdtPr),
        ...(sdtEndPr
          ? { sdtEndPrXml: new XMLSerializer().serializeToString(sdtEndPr) }
          : {}),
      };
      const nestedRuns = await parseContainer(
        sdtContent,
        context,
        inheritedLink,
      );
      if (
        !nestedRuns.length &&
        (wrapper.sdtPr.dataBinding || wrapper.sdtPr.lock)
      ) {
        nestedRuns.push({ text: "" });
      }
      for (const nestedRun of nestedRuns) {
        runs.push({
          ...nestedRun,
          sdtWrappers: [wrapper, ...(nestedRun.sdtWrappers ?? [])],
        });
      }
      continue;
    }

    if (element.localName === "customXml") {
      const wrapper = parseCustomXmlWrapper(element);
      const nestedRuns = await parseContainer(element, context, inheritedLink);
      for (const nestedRun of nestedRuns) {
        runs.push({
          ...nestedRun,
          customXmlWrappers: [wrapper, ...(nestedRun.customXmlWrappers ?? [])],
        });
      }
      continue;
    }

    if (element.localName === "r") {
      await appendInlineRun(runs, element, context, fields, inheritedLink);
      continue;
    }

    if (element.localName === "fldSimple") {
      const result = await parseContainer(element, context, inheritedLink);
      fields.appendSimple(element, result);
      continue;
    }

    if (element.localName === "hyperlink") {
      const href = hyperlinkTarget(element, context.relsMap);
      runs.push(...(await parseContainer(element, context, href)));
    }
  }

  return runs;
}
