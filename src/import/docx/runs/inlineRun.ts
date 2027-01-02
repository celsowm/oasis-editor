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
import { parseRubyRun } from "./ruby.js";
import type {
  ImportedHyperlink,
  ImportedRun,
  RunImportContext,
} from "./types.js";

type NativeRun = Awaited<ReturnType<typeof parseRunElement>>;

function applyInheritedHyperlink(
  styles: EditorTextStyle | undefined,
  link: ImportedHyperlink | undefined,
): EditorTextStyle | undefined {
  if (!link) return styles;
  const next = { ...(styles ?? {}) };
  if (link.href) next.link = link.href;
  if (link.tooltip !== undefined) next.linkTooltip = link.tooltip;
  if (link.history !== undefined) next.linkHistory = link.history;
  if (link.docLocation !== undefined) next.linkDocLocation = link.docLocation;
  return next;
}

function appendNative(
  runs: ImportedRun[],
  native: NativeRun,
  styles?: EditorTextStyle,
  inheritedLink?: ImportedHyperlink,
): void {
  const {
    text,
    image,
    textBox,
    horizontalRule,
    signatureLine,
    innerBookmarks,
    innerComments,
    innerPermissions,
    sym,
    noteSeparator,
  } = native;
  if (sym && !styles?.fontFamily) {
    (styles ??= {}).fontFamily = sym.font;
  }
  styles = applyInheritedHyperlink(styles, inheritedLink);
  if (styles?.link) {
    // An enclosing `w:hyperlink` around the run wins over a drawing's own click.
    if (image?.hyperlink) delete image.hyperlink;
    if (textBox?.hyperlink) delete textBox.hyperlink;
  }
  const markers = [
    ...(innerBookmarks ?? []).map(({ offset, marker }) => ({
      offset,
      run: { text: "", bookmark: marker },
    })),
    ...(innerComments ?? []).map(({ offset, marker }) => ({
      offset,
      run: { text: "", comment: marker },
    })),
    ...(innerPermissions ?? []).map(({ offset, marker }) => ({
      offset,
      run: { text: "", permission: marker },
    })),
  ];
  if (
    markers.length &&
    !image &&
    !textBox &&
    !horizontalRule &&
    !signatureLine
  ) {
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
  if (
    !text &&
    !image &&
    !textBox &&
    !horizontalRule &&
    !signatureLine &&
    !noteSeparator
  )
    return;
  runs.push({
    text,
    ...(image ? { image } : {}),
    ...(textBox ? { textBox } : {}),
    ...(horizontalRule ? { horizontalRule } : {}),
    ...(signatureLine ? { signatureLine } : {}),
    ...(sym ? { sym } : {}),
    ...(noteSeparator ? { noteSeparator } : {}),
    ...(styles ? { styles } : {}),
  });
  for (const inner of innerBookmarks ?? []) {
    runs.push({ text: "", bookmark: inner.marker });
  }
  for (const inner of innerPermissions ?? []) {
    runs.push({ text: "", permission: inner.marker });
  }
}

function noteReference(
  element: XmlElement,
  styles: EditorTextStyle = {},
  customMark?: string,
): ImportedRun | undefined {
  const docxId = getAttributeValue(element, "id");
  if (!docxId) return;
  const customMarkFollows = getAttributeValue(element, "customMarkFollows");
  const reference = {
    docxId,
    ...(customMark ? { customMark } : {}),
    ...(customMarkFollows && !customMark
      ? { customMarkFollows: true as const }
      : {}),
  };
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
        "permStart",
        "permEnd",
      ].includes(child.localName ?? "")) ||
    (child.namespaceURI === MARKUP_COMPATIBILITY_NS &&
      child.localName === "AlternateContent")
  );
}

function isPositionalTab(child: XmlElement): boolean {
  return child.namespaceURI === WORD_NS && child.localName === "ptab";
}

function isLegacyPageNumber(child: XmlElement): boolean {
  return child.namespaceURI === WORD_NS && child.localName === "pgNum";
}

function isRuby(child: XmlElement): boolean {
  return child.namespaceURI === WORD_NS && child.localName === "ruby";
}

function parsePositionalTab(
  child: XmlElement,
): EditorTextStyle["positionalTab"] {
  const alignment = getAttributeValue(child, "alignment");
  const relativeTo = getAttributeValue(child, "relativeTo");
  if (alignment !== "left" && alignment !== "center" && alignment !== "right")
    return;
  if (relativeTo !== "margin" && relativeTo !== "indent") return;
  const leader = getAttributeValue(child, "leader");
  return {
    alignment,
    relativeTo,
    leader:
      leader === "dot" ||
      leader === "hyphen" ||
      leader === "underscore" ||
      leader === "middleDot"
        ? leader
        : "none",
  };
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
  const containsRuby = projected.some(({ child }) => isRuby(child));
  if (
    !projected.some(
      ({ child, opaque }) =>
        opaque ||
        isPositionalTab(child) ||
        isLegacyPageNumber(child) ||
        isRuby(child),
    )
  )
    return;
  if (
    children.length === 1 ||
    ((!inField || containsRuby) &&
      projected.every(
        ({ child, opaque }) =>
          opaque ||
          isRuby(child) ||
          (containsRuby && isFieldControl(child)) ||
          isLegacyPageNumber(child) ||
          isPositionalTab(child) ||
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
  fields: RunFields,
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
    } else if (isFieldControl(child)) {
      flush();
      fields.appendControls([child], styles);
    } else if (isRuby(child)) {
      flush();
      runs.push(parseRubyRun(child, element, context, styles));
    } else if (isLegacyPageNumber(child)) {
      flush();
      runs.push({ text: "1", field: { type: "PAGE" }, styles });
    } else if (isPositionalTab(child)) {
      flush();
      const positionalTab = parsePositionalTab(child);
      runs.push({
        text: "\t",
        styles: positionalTab ? { ...styles, positionalTab } : styles,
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
        context.theme,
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
  inheritedLink?: ImportedHyperlink,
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
      fields,
      applyInheritedHyperlink(styles, inheritedLink),
    );
    return;
  }
  if (children.some(isRuby)) {
    throw new Error(
      "Cannot safely import a ruby guide mixed with unsupported run content.",
    );
  }
  if (wordChildren.some(isFieldControl)) {
    fields.appendControls(children, styles);
    return;
  }
  const note =
    wordChildren.find((child) => child.localName === "footnoteReference") ??
    wordChildren.find((child) => child.localName === "endnoteReference");
  if (note) {
    const follows = getAttributeValue(note, "customMarkFollows");
    const sameRunMark = follows
      ? children
          .filter(
            (child) =>
              child !== note &&
              !(child.namespaceURI === WORD_NS && child.localName === "rPr"),
          )
          .map((child) => readRunText(child) ?? "")
          .join("")
      : "";
    const reference = noteReference(
      note,
      styles,
      sameRunMark.length > 0 ? sameRunMark : undefined,
    );
    if (reference) runs.push(reference);
    return;
  }
  const native = await parseRunElement(
    element,
    context.zip,
    context.relsMap,
    context.assets,
    context.parseNestedBlocks,
    undefined,
    context.theme,
  );
  appendNative(runs, native, styles, inheritedLink);
}
