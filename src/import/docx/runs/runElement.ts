import type JSZip from "jszip";
import type { Element as XmlElement } from "@xmldom/xmldom";
import type { EditorImageRunData, EditorTextBoxData } from "@/core/model.js";
import type {
  EditorHorizontalRuleRunData,
  EditorSignatureLineRunData,
} from "@/core/model.js";
import type { AssetRegistry } from "../assetRegistry.js";
import type { DocxImportTheme } from "../theme.js";
import { WORD_NS, getAttributeValue } from "../xmlHelpers.js";
import { parseDrawingImage } from "./drawingImage.js";
import { parseVmlHorizontalRule } from "./vmlHorizontalRule.js";
import { parseVmlSignatureLine } from "./vmlSignatureLine.js";
import { parseVmlShape } from "./vmlShape.js";
import { parseVmlImage } from "./vmlImage.js";
import { loadEmbeddedImage } from "./relationships.js";
import { resolveOpcRelationshipTarget } from "@/ooxml/opc/packageXml.js";
import {
  parseTextBox,
  parseVmlTextBox,
  resolveAlternateContentDrawing,
} from "./textBox.js";
import {
  parseBookmarkMarker,
  parseCommentMarker,
  parsePermissionMarker,
} from "./markers.js";
import { readRunText } from "./runText.js";
import type {
  ImportedBookmarkMarker,
  ImportedCommentMarker,
  ImportedPermissionMarker,
  ParseNestedBlocks,
} from "./types.js";

export async function parseRunElement(
  runElement: XmlElement,
  zip: JSZip,
  relsMap: Map<string, string>,
  assets: AssetRegistry,
  parseNestedBlocks?: ParseNestedBlocks,
  selectedChildren?: readonly XmlElement[],
  theme?: DocxImportTheme,
): Promise<{
  text: string;
  image?: EditorImageRunData;
  textBox?: EditorTextBoxData;
  horizontalRule?: EditorHorizontalRuleRunData;
  signatureLine?: EditorSignatureLineRunData;
  innerBookmarks?: Array<{ offset: number; marker: ImportedBookmarkMarker }>;
  innerComments?: Array<{ offset: number; marker: ImportedCommentMarker }>;
  innerPermissions?: Array<{
    offset: number;
    marker: ImportedPermissionMarker;
  }>;
  sym?: { font: string; char: string };
  noteSeparator?: "separator" | "continuationSeparator";
}> {
  const resolveTextBoxImage = async (
    relationshipId: string,
    linked: boolean,
  ): Promise<{ src?: string; linkedSrc?: string } | undefined> => {
    const target = relsMap.get(relationshipId);
    if (!target) return undefined;
    if (linked || /^[a-z][a-z0-9+.-]*:/i.test(target)) {
      return { linkedSrc: target };
    }
    const path = resolveOpcRelationshipTarget("word/document.xml", target);
    if (!path) return undefined;
    const src = await loadEmbeddedImage(zip, assets, path);
    return src ? { src } : undefined;
  };
  const textParts: string[] = [];
  let image: EditorImageRunData | undefined;
  let textBox: EditorTextBoxData | undefined;
  let horizontalRule: EditorHorizontalRuleRunData | undefined;
  let signatureLine: EditorSignatureLineRunData | undefined;
  let sym: { font: string; char: string } | undefined;
  let noteSeparator: "separator" | "continuationSeparator" | undefined;
  let textLength = 0;
  const innerBookmarks: Array<{
    offset: number;
    marker: ImportedBookmarkMarker;
  }> = [];
  const innerComments: Array<{
    offset: number;
    marker: ImportedCommentMarker;
  }> = [];
  const innerPermissions: Array<{
    offset: number;
    marker: ImportedPermissionMarker;
  }> = [];
  const pushText = (value: string): void => {
    textParts.push(value);
    textLength += value.length;
  };

  const children = selectedChildren ?? runElement.childNodes;
  for (let index = 0; index < children.length; index += 1) {
    const node = children[index];
    if (node?.nodeType !== node.ELEMENT_NODE) {
      continue;
    }

    const element = node as XmlElement;
    if (element.namespaceURI === WORD_NS) {
      const value = readRunText(element);
      if (value !== undefined) {
        pushText(value);
      } else if (
        element.localName === "bookmarkStart" ||
        element.localName === "bookmarkEnd"
      ) {
        const marker = parseBookmarkMarker(element);
        if (marker) {
          innerBookmarks.push({ offset: textLength, marker });
        }
        continue;
      } else if (
        element.localName === "commentRangeStart" ||
        element.localName === "commentRangeEnd"
      ) {
        const marker = parseCommentMarker(element);
        if (marker) {
          innerComments.push({ offset: textLength, marker });
        }
        continue;
      } else if (
        element.localName === "permStart" ||
        element.localName === "permEnd"
      ) {
        const marker = parsePermissionMarker(element);
        if (marker) {
          innerPermissions.push({ offset: textLength, marker });
        }
        continue;
      } else if (
        element.localName === "proofErr" ||
        element.localName === "commentReference"
      ) {
        continue;
      } else if (element.localName === "drawing") {
        const drawingResult = await parseDrawingImage(
          element,
          zip,
          relsMap,
          assets,
        );
        if (drawingResult.image) {
          pushText(drawingResult.text);
          image = drawingResult.image;
        } else {
          const parsedTextBox = await parseTextBox(
            element,
            parseNestedBlocks,
            relsMap,
            theme,
            resolveTextBoxImage,
          );
          if (parsedTextBox) {
            pushText("\uFFFC");
            textBox = parsedTextBox;
          }
        }
      } else if (element.localName === "pict") {
        const vmlSignatureLine = await parseVmlSignatureLine(
          element,
          zip,
          relsMap,
          assets,
        );
        if (vmlSignatureLine) {
          pushText("\uFFFC");
          signatureLine = vmlSignatureLine;
        } else {
          const vmlResult = await parseVmlImage(element, zip, relsMap, assets);
          if (vmlResult) {
            pushText("\uFFFC");
            image = vmlResult;
          } else {
            const vmlTextBox = await parseVmlTextBox(
              element,
              parseNestedBlocks,
            );
            if (vmlTextBox) {
              pushText("\uFFFC");
              textBox = vmlTextBox;
            } else {
              const vmlRule = parseVmlHorizontalRule(element);
              if (vmlRule) {
                pushText("\uFFFC");
                horizontalRule = vmlRule;
              } else {
                const vmlShape = parseVmlShape(element);
                if (vmlShape) {
                  pushText("\uFFFC");
                  textBox = vmlShape;
                }
              }
            }
          }
        }
      } else if (
        element.localName === "separator" ||
        element.localName === "continuationSeparator"
      ) {
        noteSeparator = element.localName;
      } else if (element.localName === "sym") {
        const font = getAttributeValue(element, "font") ?? "";
        const charHex = getAttributeValue(element, "char") ?? "";
        const codePoint = parseInt(charHex, 16);
        const ch =
          Number.isFinite(codePoint) && codePoint > 0
            ? String.fromCodePoint(codePoint)
            : "?";
        pushText(ch);
        sym = { font, char: charHex };
      }
    } else if (element.localName === "AlternateContent") {
      const drawing = resolveAlternateContentDrawing(element);
      if (drawing) {
        const parsedTextBox = await parseTextBox(
          drawing,
          parseNestedBlocks,
          relsMap,
          theme,
          resolveTextBoxImage,
        );
        if (parsedTextBox) {
          pushText("\uFFFC");
          textBox = parsedTextBox;
        }
      }
    }
  }

  return {
    text: textParts.join(""),
    image,
    ...(textBox ? { textBox } : {}),
    ...(horizontalRule ? { horizontalRule } : {}),
    ...(signatureLine ? { signatureLine } : {}),
    ...(innerBookmarks.length > 0 ? { innerBookmarks } : {}),
    ...(innerComments.length > 0 ? { innerComments } : {}),
    ...(innerPermissions.length > 0 ? { innerPermissions } : {}),
    ...(sym ? { sym } : {}),
    ...(noteSeparator ? { noteSeparator } : {}),
  };
}
