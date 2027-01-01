import type {
  EditorDocument,
  EditorLayoutDocument,
  EditorParagraphNode,
  EditorState,
  EditorTextRun,
} from "@/core/model.js";
import {
  getActiveSectionIndex,
  getActiveZone,
  getDocumentSections,
  getParagraphLength,
  positionToParagraphOffset,
} from "@/core/model.js";
import { createEditorParagraph, createEditorRun } from "@/core/editorState.js";
import { isSelectionCollapsed } from "@/core/selection.js";
import { insertFieldCode } from "@/core/commands/fieldCode.js";
import { refreshBodyFieldCaches } from "@/layoutProjection/bodyFieldCacheRefresh.js";
import {
  citationLocaleId,
  formatCitationField,
  parseBibliographyInstruction,
  parseCitationInstruction,
} from "@/core/document/bibliographyFormat.js";
import { scanBibliographyCitations } from "@/core/document/bibliographyFields.js";
import {
  findQualifiedBibliographyRegion,
  refreshBibliographyConvergently,
} from "@/core/document/bibliographyRefresh.js";
import { projectDocumentLayout } from "@/layoutProjection/documentLayout.js";
import { parseFieldInstruction } from "@/ooxml/word/fieldInstruction.js";
import { buildFieldStoryGraph } from "@/core/document/fieldStoryGraph.js";

export interface InsertCitationOptions {
  tag: string;
  additionalTags?: readonly string[];
  locale?: string;
  prefix?: string;
  suffix?: string;
  page?: string;
  volume?: string;
  suppressAuthor?: boolean;
  suppressYear?: boolean;
  suppressTitle?: boolean;
}

export interface InsertBibliographyOptions {
  locale?: string;
  tag?: string;
}

function control(kind: "begin" | "separate" | "end"): EditorTextRun {
  return {
    ...createEditorRun(""),
    kind: "fieldChar",
    fieldChar: { kind },
  };
}
function instruction(text: string): EditorTextRun {
  return {
    ...createEditorRun(""),
    kind: "fieldInstruction",
    fieldInstruction: text,
  };
}

const controlFree = (value: string): boolean =>
  ![...value].some((ch) => {
    const code = ch.charCodeAt(0);
    return code < 32 || code === 127;
  });

function fieldArgument(
  value: string,
  max = 512,
  allowEmpty = false,
): string | undefined {
  if (
    typeof value !== "string" ||
    value.length > max ||
    (!allowEmpty && !value.length) ||
    !controlFree(value)
  )
    return undefined;
  if (/^[^\s"\\]+$/.test(value) && !value.startsWith("\\")) return value;
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function tagArgument(tag: string): string | undefined {
  if (
    typeof tag !== "string" ||
    !tag.trim() ||
    tag.trim() !== tag ||
    tag.length > 256 ||
    !controlFree(tag)
  )
    return undefined;
  return fieldArgument(tag, 256);
}

/** Build a canonical CITATION field instruction from typed options. */
export function buildCitationInstruction(
  options: InsertCitationOptions,
): string | undefined {
  if (!options || typeof options !== "object") return undefined;
  const parts = [" CITATION"];
  const tag = tagArgument(options.tag);
  if (!tag) return undefined;
  parts.push(tag);
  if (options.locale !== undefined) {
    const id =
      typeof options.locale === "string"
        ? citationLocaleId(options.locale)
        : undefined;
    if (!id) return undefined;
    parts.push("\\l", id);
  }
  if (options.prefix !== undefined) {
    const prefix = fieldArgument(options.prefix, 512, true);
    if (prefix === undefined) return undefined;
    parts.push("\\f", prefix);
  }
  if (options.suffix !== undefined) {
    const suffix = fieldArgument(options.suffix, 512, true);
    if (suffix === undefined) return undefined;
    parts.push("\\s", suffix);
  }
  if (options.page !== undefined) {
    const page = fieldArgument(options.page, 64);
    if (!page) return undefined;
    parts.push("\\p", page);
  }
  if (options.volume !== undefined) {
    const volume = fieldArgument(options.volume, 64);
    if (!volume) return undefined;
    parts.push("\\v", volume);
  }
  if (options.suppressAuthor) parts.push("\\n");
  if (options.suppressYear) parts.push("\\y");
  if (options.suppressTitle) parts.push("\\t");
  if (options.additionalTags !== undefined) {
    if (!Array.isArray(options.additionalTags)) return undefined;
    for (const additional of options.additionalTags) {
      const token = tagArgument(additional);
      if (!token) return undefined;
      parts.push("\\m", token);
    }
  }
  const raw = parts.join(" ") + " ";
  return parseCitationInstruction(raw) ? raw : undefined;
}

/** Build a canonical BIBLIOGRAPHY field instruction from typed options. */
export function buildBibliographyInstruction(
  options: InsertBibliographyOptions = {},
): string | undefined {
  if (!options || typeof options !== "object") return undefined;
  const parts = [" BIBLIOGRAPHY"];
  if (options.locale !== undefined) {
    const id =
      typeof options.locale === "string"
        ? citationLocaleId(options.locale)
        : undefined;
    if (!id) return undefined;
    parts.push("\\l", id);
  }
  if (options.tag !== undefined) {
    const tag = tagArgument(options.tag);
    if (!tag) return undefined;
    parts.push("\\m", tag);
  }
  const raw = parts.join(" ") + " ";
  return parseBibliographyInstruction(raw) ? raw : undefined;
}

export function canInsertCitation(state: EditorState): boolean {
  const sources = state.document.bibliographySources;
  return (
    getActiveZone(state) === "main" &&
    !state.trackChangesEnabled &&
    isSelectionCollapsed(state.selection) &&
    !!sources &&
    sources.order.length > 0
  );
}

/** Insert one rendered CITATION at the active caret and renumber/refresh any
 * other citation fields in the same transaction. */
export function insertCitation(
  state: EditorState,
  options: InsertCitationOptions,
): EditorState {
  if (!canInsertCitation(state)) return state;
  const raw = buildCitationInstruction(options);
  if (!raw) return state;
  const field = parseCitationInstruction(raw);
  if (!field) return state;
  const sources = state.document.bibliographySources!;
  const scan = scanBibliographyCitations(state.document);
  const order = new Map(scan.order);
  for (const tag of [field.tag, ...field.additionalTags]) {
    if (!order.has(tag)) order.set(tag, order.size + 1);
  }
  const rendered = formatCitationField(sources, field, order);
  if (rendered === undefined) return state;
  const insertion = insertFieldCode(state, raw, rendered);
  if (insertion === state) return state;
  const refreshed = refreshBodyFieldCaches(insertion);
  if (refreshed.status === "updated" || refreshed.status === "unchanged")
    return refreshed.state;
  return state;
}

function safeBibliographyInsertContext(state: EditorState):
  | {
      index: number;
      section: ReturnType<typeof getDocumentSections>[number];
      sections: ReturnType<typeof getDocumentSections>;
      at: number;
      paragraphs: EditorParagraphNode[];
    }
  | undefined {
  if (
    getActiveZone(state) !== "main" ||
    state.trackChangesEnabled ||
    !isSelectionCollapsed(state.selection)
  )
    return undefined;
  const sections = getDocumentSections(state.document),
    index = getActiveSectionIndex(state),
    section = sections[index];
  if (!section || section.blocks.some((b) => b.type !== "paragraph"))
    return undefined;
  const paragraphs = section.blocks as EditorParagraphNode[];
  const at = paragraphs.findIndex(
      (p) => p.id === state.selection.focus.paragraphId,
    ),
    p = paragraphs[at];
  if (
    !p ||
    positionToParagraphOffset(p, state.selection.focus) !==
      getParagraphLength(p) ||
    p.sdtWrappers?.length ||
    p.list ||
    p.numberingRevision ||
    p.dropCap ||
    p.style?.propertyRevision ||
    p.runs.some(
      (r) =>
        r.revision ||
        r.revisionRangeMarker ||
        r.sdtWrappers?.length ||
        r.styles?.propertyRevision,
    )
  )
    return undefined;
  const graph = buildFieldStoryGraph(paragraphs);
  if (graph.diagnostics.length) return undefined;
  if (
    graph.spans.some((span) => {
      const raw = span.code
        .map((part) => (part.kind === "instruction" ? part.raw : ""))
        .join("");
      return (
        parseFieldInstruction(raw).command === "BIBLIOGRAPHY" ||
        /^\s*BIBLIOGRAPHY(?=\s|\\|"|$)/i.test(raw)
      );
    })
  )
    return undefined;
  return { index, section, sections, at, paragraphs };
}

export function canInsertBibliography(state: EditorState): boolean {
  const context = safeBibliographyInsertContext(state);
  if (!context) return false;
  const sources = state.document.bibliographySources;
  if (!sources || sources.order.length === 0) return false;
  for (const section of context.sections) {
    if (section.blocks.some((block) => block.type !== "paragraph"))
      return false;
    const graph = buildFieldStoryGraph(section.blocks as EditorParagraphNode[]);
    if (
      graph.diagnostics.length ||
      graph.spans.some((span) => {
        const raw = span.code
          .map((part) => (part.kind === "instruction" ? part.raw : ""))
          .join("");
        return (
          parseFieldInstruction(raw).command === "BIBLIOGRAPHY" ||
          /^\s*BIBLIOGRAPHY(?=\s|\\|"|$)/i.test(raw)
        );
      })
    )
      return false;
  }
  return true;
}

/** Insert one BIBLIOGRAPHY field after an explicit paragraph-end caret. The
 * provisional cache is regenerated before the result is published. */
export function insertBibliography(
  state: EditorState,
  options: InsertBibliographyOptions = {},
  paginate: (
    document: EditorDocument,
  ) => EditorLayoutDocument = projectDocumentLayout,
): EditorState {
  if (!canInsertBibliography(state)) return state;
  const raw = buildBibliographyInstruction(options);
  if (!raw) return state;
  const context = safeBibliographyInsertContext(state);
  if (!context) return state;
  const begin = createEditorParagraph("");
  begin.runs = [control("begin"), instruction(raw), control("separate")];
  const end = createEditorParagraph("");
  end.runs = [control("end")];
  const candidate: EditorState = {
    ...state,
    document: {
      ...state.document,
      sections: context.sections.map((section, index) =>
        index === context.index
          ? {
              ...section,
              blocks: [
                ...context.paragraphs.slice(0, context.at + 1),
                begin,
                end,
                ...context.paragraphs.slice(context.at + 1),
              ],
            }
          : section,
      ),
    },
  };
  const result = refreshBibliographyConvergently(candidate, paginate);
  return result.status === "updated" ? result.state : state;
}

export function updateBibliography(
  state: EditorState,
  paginate: (
    document: EditorDocument,
  ) => EditorLayoutDocument = projectDocumentLayout,
): EditorState {
  const result = refreshBibliographyConvergently(state, paginate);
  return result.status === "updated" ? result.state : state;
}

export function canUpdateBibliography(state: EditorState): boolean {
  if (getActiveZone(state) !== "main" || state.trackChangesEnabled)
    return false;
  const section = getDocumentSections(state.document)[
    getActiveSectionIndex(state)
  ];
  return !!section && !!findQualifiedBibliographyRegion(section.blocks);
}
