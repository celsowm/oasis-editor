import type { Element as XmlElement } from "@xmldom/xmldom";
import type { EditorTextStyle, EditorOpaqueRunData } from "@/core/model.js";
import { projectOpaqueRunElement } from "@/ooxml/word/opaqueObjects.js";
import {
  MARKUP_COMPATIBILITY_NS,
  getMarkupCompatibleChildren,
} from "../markupCompatibility.js";
import { WORD_NS, getAttributeValue } from "../xmlHelpers.js";
import { parseRunStyle } from "../runStyle.js";
import { parseRunElement } from "./runElement.js";
import { isFieldControl, type RunFields } from "./fields.js";
import { readRunText } from "./runText.js";
import type { ImportedRun, RunImportContext } from "./types.js";

type NativeRun = Awaited<ReturnType<typeof parseRunElement>>;

function appendNative(
  runs: ImportedRun[],
  native: NativeRun,
  styles?: EditorTextStyle,
  inheritedLink?: string | null,
): void {
  const { text, image, textBox, innerBookmarks, innerComments, sym } = native;
  if (sym && !styles?.fontFamily) {
    (styles ??= {}).fontFamily = sym.font;
  }
  if (inheritedLink) (styles ??= {}).link = inheritedLink;
  const markers = [
    ...(innerBookmarks ?? []).map(({ offset, marker }) => ({
      offset,
      run: { text: "", bookmark: marker },
    })),
    ...(innerComments ?? []).map(({ offset, marker }) => ({
      offset,
      run: { text: "", comment: marker },
    })),
  ];
  if (markers.length && !image && !textBox) {
    markers.sort((a, b) => a.offset - b.offset);
    let cursor = 0;
    for (const { offset, run } of markers) {
      const segment = text.slice(cursor, offset);
      if (segment) runs.push({ text: segment, ...(styles ? { styles } : {}) });
      runs.push(run);
      cursor = offset;
    }
    const tail = text.slice(cursor);
    if (tail) runs.push({ text: tail, ...(styles ? { styles } : {}) });
    return;
  }
  if (!text && !image && !textBox) return;
  runs.push({
    text,
    ...(image ? { image } : {}),
    ...(textBox ? { textBox } : {}),
    ...(sym ? { sym } : {}),
    ...(styles ? { styles } : {}),
  });
  for (const inner of innerBookmarks ?? []) {
    runs.push({ text: "", bookmark: inner.marker });
  }
}

function noteReference(
  element: XmlElement,
  styles: EditorTextStyle = {},
): ImportedRun | undefined {
  const docxId = getAttributeValue(element, "id");
  if (!docxId) return;
  const customMark = getAttributeValue(element, "customMarkFollows");
  const reference = { docxId, ...(customMark ? { customMark } : {}) };
  const footnote = element.localName === "footnoteReference";
  styles.styleId ??= footnote ? "footnoteReference" : "endnoteReference";
  if (styles.superscript === undefined) styles.superscript = true;
  return {
    text: "?",
    styles,
    ...(footnote
      ? { footnoteReference: reference }
      : { endnoteReference: reference }),
  };
}

function isStructuredChild(child: XmlElement): boolean {
  return (
    (child.namespaceURI === WORD_NS &&
      [
        "drawing",
        "pict",
        "sym",
        "customXml",
        "bookmarkStart",
        "bookmarkEnd",
        "commentRangeStart",
        "commentRangeEnd",
      ].includes(child.localName ?? "")) ||
    (child.namespaceURI === MARKUP_COMPATIBILITY_NS &&
      child.localName === "AlternateContent")
  );
}

interface ProjectedChild {
  child: XmlElement;
  opaque?: EditorOpaqueRunData;
}

function projectChildren(
  children: XmlElement[],
  inField: boolean,
): ProjectedChild[] | undefined {
  const projected = children.map((child) => ({
    child,
    opaque: projectOpaqueRunElement(child),
  }));
  if (!projected.some((entry) => entry.opaque)) return;
  if (
    children.length === 1 ||
    (!inField &&
      projected.every(
        ({ child, opaque }) =>
          opaque ||
          readRunText(child) !== undefined ||
          isStructuredChild(child),
      ))
  )
    return projected;
}

// Keep every native child in its original namespace scope and document order.
async function appendMixed(
  runs: ImportedRun[],
  element: XmlElement,
  projected: ProjectedChild[],
  context: RunImportContext,
  styles?: EditorTextStyle,
): Promise<void> {
  let text = "";
  const flush = (): void => {
    if (!text) return;
    runs.push({ text, ...(styles ? { styles: { ...styles } } : {}) });
    text = "";
  };
  for (const { child, opaque } of projected) {
    if (opaque) {
      flush();
      runs.push({
        text: "\uFFFC",
        opaque,
        ...(styles ? { styles: { ...styles } } : {}),
      });
    } else if (isStructuredChild(child)) {
      flush();
      const native = await parseRunElement(
        element,
        context.zip,
        context.relsMap,
        context.assets,
        context.parseNestedBlocks,
        [child],
      );
      appendNative(runs, native, styles ? { ...styles } : undefined);
    } else {
      text += readRunText(child) ?? "";
    }
  }
  flush();
}

export async function appendInlineRun(
  runs: ImportedRun[],
  element: XmlElement,
  context: RunImportContext,
  fields: RunFields,
  inheritedLink?: string | null,
): Promise<void> {
  const wordChildren = getMarkupCompatibleChildren(element).filter(
    (child) => child.namespaceURI === WORD_NS,
  );
  const styles = parseRunStyle(
    wordChildren.find((child) => child.localName === "rPr") ?? null,
    context.theme,
  );
  const children = Array.from(element.childNodes).filter(
    (node): node is XmlElement =>
      node.nodeType === 1 &&
      !(node.namespaceURI === WORD_NS && node.localName === "rPr"),
  );
  const projected = projectChildren(children, fields.active);
  if (projected) {
    await appendMixed(
      runs,
      element,
      projected,
      context,
      inheritedLink ? { ...styles, link: inheritedLink } : styles,
    );
    return;
  }
  if (wordChildren.some(isFieldControl)) {
    fields.appendControls(children, styles);
    return;
  }
  const note =
    wordChildren.find((child) => child.localName === "footnoteReference") ??
    wordChildren.find((child) => child.localName === "endnoteReference");
  if (note) {
    const reference = noteReference(note, styles);
    if (reference) runs.push(reference);
    return;
  }
  const native = await parseRunElement(
    element,
    context.zip,
    context.relsMap,
    context.assets,
    context.parseNestedBlocks,
  );
  appendNative(runs, native, styles, inheritedLink);
}
