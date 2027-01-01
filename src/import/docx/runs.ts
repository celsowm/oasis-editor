import type JSZip from "jszip";
import { XMLSerializer, type Element as XmlElement } from "@xmldom/xmldom";
import type { EditorSdtBlockWrapper } from "@/core/model.js";
import { createEditorNodeId } from "@/core/editorState.js";
import {
  WORD_NS,
  OFFICE_REL_NS,
  getFirstChildByTagNameNS,
  getAttributeValue,
  storyChildren,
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
  parsePermissionMarker,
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
): import("./runs/types.js").ImportedHyperlink {
  const id =
    element.getAttribute("r:id") ??
    element.getAttributeNS(OFFICE_REL_NS, "id") ??
    "";
  const href = relsMap.get(id);
  const anchor = getAttributeValue(element, "anchor");
  const tooltip = getAttributeValue(element, "tooltip") ?? undefined;
  const docLocation = getAttributeValue(element, "docLocation") ?? undefined;
  const historyRaw = getAttributeValue(element, "history");
  const history =
    historyRaw == null
      ? undefined
      : historyRaw === "1" || historyRaw === "true" || historyRaw === "on";
  return {
    href: href ?? (anchor ? `#${anchor}` : null),
    ...(tooltip ? { tooltip } : {}),
    ...(history !== undefined ? { history } : {}),
    ...(docLocation ? { docLocation } : {}),
  };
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
    inheritedLink ? { href: inheritedLink } : undefined,
  );
}

async function parseContainer(
  container: XmlElement,
  context: RunImportContext,
  inheritedLink?: import("./runs/types.js").ImportedHyperlink,
): Promise<ImportedRun[]> {
  const runs: ImportedRun[] = [];
  const fields = new RunFields(runs);

  for (const element of storyChildren(container)) {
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

    if (element.localName === "permStart" || element.localName === "permEnd") {
      const marker = parsePermissionMarker(element);
      if (!marker) {
        continue;
      }
      runs.push({ text: "", permission: marker });
      continue;
    }

    const moveRangeMarker = parseMoveRangeMarker(element);
    if (moveRangeMarker) {
      runs.push({ text: "", revisionRangeMarker: moveRangeMarker });
      continue;
    }

    if (element.localName === "dir" || element.localName === "bdo") {
      const raw = getAttributeValue(element, "val")?.trim().toLowerCase();
      const val: "ltr" | "rtl" = raw === "rtl" ? "rtl" : "ltr";
      const kind = element.localName;
      const nestedRuns = await parseContainer(element, context, inheritedLink);
      for (const nestedRun of nestedRuns) {
        runs.push({
          ...nestedRun,
          directionWrapper: nestedRun.directionWrapper ?? { kind, val },
          styles: { ...(nestedRun.styles ?? {}), rtl: val === "rtl" },
        });
      }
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
