import JSZip from "jszip";
import { XMLSerializer, type Element as XmlElement } from "@xmldom/xmldom";
import type {
  EditorDropCap,
  EditorParagraphListStyle,
  EditorParagraphMark,
  EditorParagraphNode,
  EditorParagraphStyle,
  EditorRevision,
  EditorRunBase,
  EditorTextRun,
  EditorTextStyle,
} from "@/core/model.js";
import { MATH_OBJECT_REPLACEMENT } from "@/core/model.js";
import {
  createEditorNodeId,
  createEditorParagraphFromRuns,
} from "@/core/editorState.js";
import { WORD_NS, getFirstChildByTagNameNS } from "./xmlHelpers.js";
import { PAGE_BREAK_MARKER } from "./units.js";
import { type AssetRegistry } from "./assetRegistry.js";
import { type DocxImportTheme } from "./theme.js";
import { parseRunStyle, normalizeImportedRunStyle } from "./runStyle.js";
import {
  parseParagraphStyle,
  normalizeImportedParagraphStyle,
} from "./paragraphStyle.js";
import {
  type NumberingMaps,
  parseParagraphList,
  parseParagraphNumberingRevision,
} from "./numbering.js";
import { type ImportedRun, parseRunsContainer } from "./runs.js";
import type {
  ImportedBookmarkMarker,
  ImportedCommentMarker,
  ImportedPermissionMarker,
  ParseNestedBlocks,
} from "./runs/types.js";
import { parseRevisionContainer } from "./runs/markers.js";
import { parseDropCapFrame } from "./dropCap.js";
import {
  setEditorParagraphOoxmlSource,
  setEditorRunOoxmlSource,
} from "@/ooxml/word/sourceFragments.js";

interface ImportedParagraphSource {
  xml?: string;
  attributes?: string;
  paragraphPropertiesXml?: string;
  runXml?: string[];
}

function serializeShallowElementAttributes(
  element: XmlElement,
  serializer: XMLSerializer,
): string | undefined {
  const shallowXml = serializer.serializeToString(element.cloneNode(false));
  const openTagEnd = shallowXml.indexOf(">");
  if (openTagEnd < 0) {
    return undefined;
  }
  const openTag = shallowXml.slice(0, openTagEnd + 1);
  const elementName = element.tagName;
  const rawAttributes = openTag
    .slice(`<${elementName}`.length, openTag.endsWith("/>") ? -2 : -1)
    .trim();
  return rawAttributes || undefined;
}

function collectParagraphRunXml(
  paragraphNode: XmlElement,
  serializer: XMLSerializer,
): string[] {
  const result: string[] = [];

  const visit = (container: XmlElement): void => {
    for (let index = 0; index < container.childNodes.length; index += 1) {
      const node = container.childNodes[index];
      if (node?.nodeType !== node.ELEMENT_NODE) {
        continue;
      }
      const element = node as XmlElement;
      if (element.namespaceURI === WORD_NS && element.localName === "r") {
        result.push(serializer.serializeToString(element));
        continue;
      }
      if (
        element.namespaceURI === WORD_NS &&
        (element.localName === "pPr" ||
          element.localName === "p" ||
          element.localName === "tbl" ||
          element.localName === "txbxContent")
      ) {
        continue;
      }
      visit(element);
    }
  };

  visit(paragraphNode);
  return result;
}

function captureImportedParagraphSource(
  paragraphNode: XmlElement,
  paragraphProperties: XmlElement | null,
  importedRuns: ImportedRun[],
): ImportedParagraphSource | undefined {
  const serializer = new XMLSerializer();
  const attributes = serializeShallowElementAttributes(
    paragraphNode,
    serializer,
  );
  const inlineSectionProperties = paragraphProperties
    ? getFirstChildByTagNameNS(paragraphProperties, WORD_NS, "sectPr")
    : null;
  const xml = !inlineSectionProperties
    ? serializer.serializeToString(paragraphNode)
    : undefined;
  const paragraphPropertiesXml =
    paragraphProperties && !inlineSectionProperties
      ? serializer.serializeToString(paragraphProperties)
      : undefined;
  const collectedRunXml = collectParagraphRunXml(paragraphNode, serializer);
  // An opaque run's fragment is independently provenance-checked. The
  // positional source-run association is unsafe when an original w:r can
  // project into multiple runs (counts may accidentally match after skips).
  const runXml =
    !importedRuns.some((run) => run.opaque || run.ruby) &&
    collectedRunXml.length === importedRuns.length
      ? collectedRunXml
      : undefined;

  if (!xml && !attributes && !paragraphPropertiesXml && !runXml) {
    return undefined;
  }
  return {
    ...(xml ? { xml } : {}),
    ...(attributes ? { attributes } : {}),
    ...(paragraphPropertiesXml ? { paragraphPropertiesXml } : {}),
    ...(runXml ? { runXml } : {}),
  };
}

function importedRunToEditorRun(run: ImportedRun): EditorTextRun {
  const base: EditorRunBase = {
    id: createEditorNodeId("run"),
    text: run.text,
    ...(run.noteSeparator ? { noteSeparator: run.noteSeparator } : {}),
  };
  if (run.styles) {
    base.styles = { ...run.styles };
  }
  if (run.revision) {
    base.revision = { ...run.revision };
  }
  if (run.directionWrapper) {
    base.directionWrapper = { ...run.directionWrapper };
  }
  if (run.revisionRangeMarker) {
    base.revisionRangeMarker = { ...run.revisionRangeMarker };
  }
  if (run.sdtWrappers?.length) {
    base.sdtWrappers = [...run.sdtWrappers];
  }
  if (run.customXmlWrappers?.length) {
    base.customXmlWrappers = [...run.customXmlWrappers];
  }

  let editorRun: EditorTextRun;
  if (run.fieldChar) {
    editorRun = { ...base, kind: "fieldChar", fieldChar: { ...run.fieldChar } };
  } else if (run.fieldInstruction !== undefined) {
    editorRun = {
      ...base,
      kind: "fieldInstruction",
      fieldInstruction: run.fieldInstruction,
    };
  } else if (run.field) {
    editorRun = { ...base, kind: "field", field: { ...run.field } };
  } else if (run.ruby) {
    editorRun = { ...base, kind: "ruby", ruby: run.ruby };
  } else if (run.opaque) {
    editorRun = { ...base, text: "\uFFFC", kind: "opaque", opaque: run.opaque };
  } else if (run.textBox) {
    editorRun = { ...base, kind: "textBox", textBox: run.textBox };
  } else if (run.image) {
    editorRun = { ...base, kind: "image", image: run.image };
  } else if (run.horizontalRule) {
    editorRun = {
      ...base,
      text: "\uFFFC",
      kind: "horizontalRule",
      horizontalRule: run.horizontalRule,
    };
  } else if (run.signatureLine) {
    editorRun = {
      ...base,
      text: "\uFFFC",
      kind: "signatureLine",
      signatureLine: run.signatureLine,
    };
  } else if (run.sym) {
    editorRun = { ...base, kind: "sym", sym: { ...run.sym } };
  } else if (run.math) {
    editorRun = {
      ...base,
      text: MATH_OBJECT_REPLACEMENT,
      kind: "math",
      math: run.math,
    };
  } else {
    editorRun = { ...base, kind: "text" };
  }

  const withMarkers = editorRun as EditorTextRun & {
    __importedFootnoteRef?: {
      docxId: string;
      customMark?: string;
      customMarkFollows?: true;
    };
    __importedEndnoteRef?: {
      docxId: string;
      customMark?: string;
      customMarkFollows?: true;
    };
    __importedBookmark?: ImportedBookmarkMarker;
    __importedComment?: ImportedCommentMarker;
    __importedPermission?: ImportedPermissionMarker;
  };
  if (run.footnoteReference) {
    withMarkers.__importedFootnoteRef = { ...run.footnoteReference };
  }
  if (run.endnoteReference) {
    withMarkers.__importedEndnoteRef = { ...run.endnoteReference };
  }
  if (run.bookmark) {
    withMarkers.__importedBookmark = { ...run.bookmark };
  }
  if (run.comment) {
    withMarkers.__importedComment = { ...run.comment };
  }
  if (run.permission) {
    withMarkers.__importedPermission = { ...run.permission };
  }
  return withMarkers;
}

function parseParagraphMarkRevision(
  markProperties: XmlElement | null,
): EditorRevision | undefined {
  if (!markProperties) return undefined;
  for (let index = 0; index < markProperties.childNodes.length; index += 1) {
    const node = markProperties.childNodes[index];
    if (node?.nodeType !== node.ELEMENT_NODE) continue;
    const element = node as XmlElement;
    if (element.namespaceURI !== WORD_NS) continue;
    const revision = parseRevisionContainer(element);
    if (revision) return revision;
  }
  return undefined;
}

function createImportedParagraph(
  runs: ImportedRun[],
  paragraphStyle: EditorParagraphStyle | undefined,
  list: EditorParagraphListStyle | undefined,
  numberingRevision: EditorParagraphNode["numberingRevision"],
  markRunStyle?: EditorTextStyle,
  source?: ImportedParagraphSource,
  markRevision?: EditorRevision,
): EditorParagraphNode {
  const editorRuns: EditorTextRun[] =
    runs.length > 0
      ? runs.map(importedRunToEditorRun)
      : [
          {
            id: createEditorNodeId("run"),
            text: "",
            kind: "text",
            ...(markRunStyle ? { styles: { ...markRunStyle } } : {}),
          },
        ];
  const paragraph: EditorParagraphNode = {
    id: createEditorNodeId("paragraph"),
    type: "paragraph",
    runs: editorRuns,
  };
  paragraph.style = paragraphStyle ? { ...paragraphStyle } : undefined;
  for (const run of paragraph.runs) {
    run.styles = normalizeImportedRunStyle(
      run.styles,
      paragraph.style?.styleId,
    );
  }
  runs.forEach((run, index) => {
    if (run.rubySourceXml && paragraph.runs[index]) {
      setEditorRunOoxmlSource(paragraph.runs[index]!, run.rubySourceXml);
    }
  });
  paragraph.list = list ? { ...list } : undefined;
  paragraph.numberingRevision = numberingRevision
    ? { ...numberingRevision }
    : undefined;
  if (markRunStyle || markRevision) {
    const mark: EditorParagraphMark = {
      ...(markRunStyle ? { style: { ...markRunStyle } } : {}),
      ...(markRevision ? { revision: { ...markRevision } } : {}),
    };
    paragraph.mark = mark;
  }

  if (source?.runXml?.length === paragraph.runs.length) {
    for (let index = 0; index < paragraph.runs.length; index += 1) {
      setEditorRunOoxmlSource(paragraph.runs[index]!, source.runXml[index]!);
    }
  }
  if (source) {
    setEditorParagraphOoxmlSource(paragraph, source);
  }
  return paragraph;
}

function splitRunsAtPageBreaks(runs: ImportedRun[]): {
  segments: ImportedRun[][];
  hasPageBreak: boolean;
} {
  const segments: ImportedRun[][] = [[]];
  let hasPageBreak = false;

  const appendRun = (run: ImportedRun, text: string): void => {
    if (
      text.length === 0 &&
      !run.image &&
      !run.horizontalRule &&
      !run.signatureLine &&
      !run.ruby &&
      !run.textBox &&
      !run.field &&
      !run.fieldChar &&
      run.fieldInstruction === undefined &&
      !run.bookmark &&
      !run.comment &&
      !run.permission &&
      !run.revisionRangeMarker &&
      !run.sdtWrappers?.length &&
      !run.noteSeparator
    ) {
      return;
    }
    segments[segments.length - 1]!.push({
      ...run,
      text,
    });
  };

  for (const run of runs) {
    if (!run.text.includes(PAGE_BREAK_MARKER)) {
      appendRun(run, run.text);
      continue;
    }

    const parts = run.text.split(PAGE_BREAK_MARKER);
    parts.forEach((part, index): void => {
      appendRun(run, part);
      if (index < parts.length - 1) {
        hasPageBreak = true;
        segments.push([]);
      }
    });
  }

  return { segments, hasPageBreak };
}

function paragraphHasVisibleContent(runs: ImportedRun[]): boolean {
  return runs.some(
    (run) =>
      run.image ||
      run.horizontalRule ||
      run.signatureLine ||
      run.ruby ||
      run.textBox ||
      run.field ||
      run.fieldChar ||
      run.fieldInstruction !== undefined ||
      run.bookmark ||
      run.comment ||
      run.permission ||
      run.revisionRangeMarker ||
      run.noteSeparator ||
      run.text.replace(/\s/g, "").length > 0,
  );
}

/** Resolve `w:customMarkFollows` markers against the following run's text. */
function resolveImportedCustomNoteMarks(runs: ImportedRun[]): ImportedRun[] {
  for (let index = 0; index < runs.length; index += 1) {
    const run = runs[index]!;
    const ref = run.footnoteReference ?? run.endnoteReference;
    if (!ref?.customMarkFollows || ref.customMark) continue;
    const next = runs[index + 1];
    if (!next || !next.text || next.image || next.textBox || next.math)
      continue;
    const mark = next.text;
    if (mark.length === 0 || mark.length > 64) continue;
    if (run.footnoteReference) {
      run.footnoteReference = {
        ...run.footnoteReference,
        customMark: mark,
        customMarkFollows: undefined,
      };
    } else if (run.endnoteReference) {
      run.endnoteReference = {
        ...run.endnoteReference,
        customMark: mark,
        customMarkFollows: undefined,
      };
    }
    const remaining = { ...next, text: "" };
    if (
      remaining.styles === undefined &&
      remaining.revision === undefined &&
      remaining.field === undefined &&
      remaining.fieldChar === undefined &&
      remaining.fieldInstruction === undefined &&
      remaining.bookmark === undefined &&
      remaining.comment === undefined &&
      remaining.permission === undefined
    ) {
      runs.splice(index + 1, 1);
    } else {
      runs[index + 1] = remaining;
    }
  }
  return runs;
}

export async function parseParagraphNodes(
  paragraphNode: XmlElement,
  numberingMaps: NumberingMaps,
  zip: JSZip,
  relsMap: Map<string, string>,
  assets: AssetRegistry,
  theme: DocxImportTheme,
  parseNestedBlocks: ParseNestedBlocks,
  inheritedStyle?: EditorParagraphStyle,
): Promise<{
  paragraphs: EditorParagraphNode[];
  pageBreakAfter: boolean;
  dropCapFrame?: EditorDropCap;
}> {
  const paragraphProperties = getFirstChildByTagNameNS(
    paragraphNode,
    WORD_NS,
    "pPr",
  );
  const runs = resolveImportedCustomNoteMarks(
    await parseRunsContainer(
      paragraphNode,
      numberingMaps,
      zip,
      relsMap,
      assets,
      theme,
      undefined,
      parseNestedBlocks,
    ),
  );
  const parsedStyle = parseParagraphStyle(paragraphProperties, theme.colors);
  const markProperties = getFirstChildByTagNameNS(
    paragraphProperties,
    WORD_NS,
    "rPr",
  );
  const markRunStyle = parseRunStyle(markProperties, theme);
  const markRevision = parseParagraphMarkRevision(markProperties);
  const listResult = parseParagraphList(paragraphProperties, numberingMaps);
  const list = listResult?.list;
  const numberingRevision =
    parseParagraphNumberingRevision(paragraphProperties);

  let styleWithListIndent = parsedStyle;
  if (listResult?.indent) {
    const { left, hanging } = listResult.indent;
    const base = parsedStyle ?? {};
    styleWithListIndent = {
      ...base,
      ...(base.indentLeft === undefined && left !== undefined
        ? { indentLeft: left }
        : {}),
      ...(base.indentHanging === undefined && hanging !== undefined
        ? { indentHanging: hanging }
        : {}),
    };
  }

  const paragraphStyle = normalizeImportedParagraphStyle(
    inheritedStyle
      ? { ...inheritedStyle, ...(styleWithListIndent ?? {}) }
      : styleWithListIndent,
  );

  const dropCapFrame = parseDropCapFrame(paragraphProperties, runs);
  if (dropCapFrame) {
    return { paragraphs: [], pageBreakAfter: false, dropCapFrame };
  }

  const { segments, hasPageBreak } = splitRunsAtPageBreaks(runs);

  if (!hasPageBreak) {
    const source = captureImportedParagraphSource(
      paragraphNode,
      paragraphProperties,
      runs,
    );
    return {
      paragraphs: [
        createImportedParagraph(
          runs,
          paragraphStyle,
          list,
          numberingRevision,
          markRunStyle,
          source,
          markRevision,
        ),
      ],
      pageBreakAfter: false,
    };
  }

  const paragraphs: EditorParagraphNode[] = [];
  let pendingPageBreakBefore = false;
  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index]!;
    if (index > 0) {
      pendingPageBreakBefore = true;
    }
    if (!paragraphHasVisibleContent(segment)) {
      continue;
    }

    const style = pendingPageBreakBefore
      ? { ...(paragraphStyle ?? {}), pageBreakBefore: true }
      : paragraphStyle;
    paragraphs.push(
      createImportedParagraph(
        segment,
        style,
        list,
        numberingRevision,
        markRunStyle,
        undefined,
        markRevision,
      ),
    );
    pendingPageBreakBefore = false;
  }

  return {
    paragraphs,
    pageBreakAfter: pendingPageBreakBefore,
  };
}

export async function parseParagraphNode(
  paragraphNode: XmlElement,
  numberingMaps: NumberingMaps,
  zip: JSZip,
  relsMap: Map<string, string>,
  assets: AssetRegistry,
  theme: DocxImportTheme,
  parseNestedBlocks: ParseNestedBlocks,
  inheritedStyle?: EditorParagraphStyle,
): Promise<EditorParagraphNode> {
  const parsed = await parseParagraphNodes(
    paragraphNode,
    numberingMaps,
    zip,
    relsMap,
    assets,
    theme,
    parseNestedBlocks,
    inheritedStyle,
  );
  return parsed.paragraphs[0] ?? createEditorParagraphFromRuns([{ text: "" }]);
}
