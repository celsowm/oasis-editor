import type { EditorNamedStyle } from "./types/styles.js";
import type { EditorDocument } from "./types/document.js";
import type { EditorBlockNode, EditorParagraphNode } from "./types/nodes.js";
import type { EditorParagraphListStyle } from "./types/primitives.js";
import { getDocumentParagraphs } from "./documentIndex.js";
import { getDocumentSections } from "./documentSections.js";
import { collectSectionParagraphs } from "./paragraphWalker.js";
import { assertNever } from "../assertNever.js";
import { formatNumberValue } from "@/core/format/numberFormat.js";
import { resolveNumberingLocale } from "@/core/format/resolveNumberingLocale.js";
import { getEditorListOoxmlNumberingMetadata } from "@/ooxml/word/numberingMetadata.js";

const BULLET_GLYPHS = ["•", "○", "▪", "•", "○", "▪"];
const ORDERED_DEFAULT_FORMATS: NonNullable<
  EditorParagraphListStyle["format"]
>[] = [
  "decimal",
  "lowerLetter",
  "lowerRoman",
  "decimal",
  "lowerLetter",
  "lowerRoman",
];

const PUA_BULLET_MAP: Record<number, string> = {
  0xf0b7: "•",
  0xf06c: "·",
  0xf0a7: "▪",
  0xf0d8: "➢",
  0xf077: "✓",
  0xf0fc: "✓",
  0xf0e7: "⚡",
  0xf020: " ",
};

function normalizeBulletGlyph(glyph: string): string {
  const code = glyph.codePointAt(0);
  return code !== undefined && code >= 0xe000 && code <= 0xf8ff
    ? (PUA_BULLET_MAP[code] ?? "•")
    : glyph;
}

export interface ListNumberContext {
  listKey: string;
  level: number;
  values: number[];
  started: boolean[];
  labels: Array<string | undefined>;
  shows: number[][];
  prefixed: boolean[];
}

interface ListCounterState {
  section: number;
  counters: number[];
  started: boolean[];
  levelPatterns: string[];
  levelPrefixed: boolean[];
  /** Pending first value for a level reset by a parent or start override. */
  first: Array<number | undefined>;
  /** Which levels each num instance has already used (startOverride fires once). */
  seenByInstance: Map<string, Set<number>>;
  /** First start values seen per level for editor-created lists. */
  startValues: Map<number, number>;
  formats: Array<EditorParagraphListStyle["format"]>;
  /** `w:lvlRestart/@w:val` per level for lists without a source level table. */
  restartAfter: Map<number, number>;
}

const MAX_LIST_LEVEL = 8;

function collectNumberingParagraphs(
  document: EditorDocument,
): EditorParagraphNode[] {
  const result: EditorParagraphNode[] = [];
  const collectTextBoxes = (paragraph: EditorParagraphNode): void => {
    for (const run of paragraph.runs) {
      if (run.kind === "textBox") collectBlocks(run.textBox.blocks);
    }
  };
  const collectBlocks = (blocks: EditorBlockNode[]): void => {
    for (const block of blocks) {
      switch (block.type) {
        case "paragraph":
          result.push(block);
          collectTextBoxes(block);
          break;
        case "table":
          for (const row of block.rows) {
            for (const cell of row.cells) collectBlocks(cell.blocks);
          }
          break;
        default:
          assertNever(block, "block");
      }
    }
  };
  for (const paragraph of getDocumentParagraphs(document)) {
    result.push(paragraph);
    collectTextBoxes(paragraph);
  }
  return result;
}

function resolveStyleList(
  styleId: string | undefined,
  styles: Record<string, EditorNamedStyle> | undefined,
  seen: Set<string> = new Set(),
): EditorParagraphListStyle | undefined {
  if (!styleId || !styles || seen.has(styleId)) return undefined;
  seen.add(styleId);
  const style =
    styles[styleId] ??
    Object.values(styles).find((candidate) => candidate.id === styleId);
  if (!style || style.paragraphStyle?.suppressNumbering) return undefined;
  return (
    style.paragraphStyle?.list ?? resolveStyleList(style.basedOn, styles, seen)
  );
}

/** Direct `w:numPr` wins; a paragraph style may supply the list instead. */
export function resolveParagraphList(
  paragraph: EditorParagraphNode,
  styles?: Record<string, EditorNamedStyle>,
): EditorParagraphListStyle | undefined {
  if (paragraph.list) return paragraph.list;
  if (paragraph.style?.suppressNumbering) return undefined;
  return resolveStyleList(paragraph.style?.styleId, styles);
}

function buildListLabelsInternal(
  document: EditorDocument,
  locale: string | undefined,
  contexts?: Map<string, ListNumberContext>,
): Map<string, string> {
  const labels = new Map<string, string>();
  const states = new Map<string, ListCounterState>();
  const effectiveLocale = locale ?? resolveNumberingLocale(document);
  const sections = getDocumentSections(document);
  const sectionStarts = new Set<EditorParagraphNode>();
  for (const section of sections.slice(1)) {
    const first = collectSectionParagraphs(section)[0];
    if (first) sectionStarts.add(first);
  }
  let sectionIndex = 0;

  for (const paragraph of collectNumberingParagraphs(document)) {
    if (sectionStarts.has(paragraph)) sectionIndex++;
    const list = resolveParagraphList(paragraph, document.styles);
    if (!list) continue;
    const level = Math.max(0, list.level ?? 0);
    if (list.kind === "bullet") {
      // A picture bullet is drawn as an image, not as a text glyph.
      labels.set(
        paragraph.id,
        list.bulletPicture
          ? ""
          : list.bulletGlyph
            ? normalizeBulletGlyph(list.bulletGlyph)
            : BULLET_GLYPHS[level % BULLET_GLYPHS.length]!,
      );
      continue;
    }

    const metadata = getEditorListOoxmlNumberingMetadata(list);
    // Imported lists pointing at the same abstract definition share counters,
    // matching Word; editor-created lists keep instance-based counters.
    const key =
      metadata?.counterKey ??
      (metadata?.sourceAbstractNumId !== undefined
        ? `abstract:${metadata.sourceAbstractNumId}`
        : list.instanceId
          ? `instance:${list.instanceId}`
          : "legacy");
    const state = states.get(key) ?? {
      section: sectionIndex,
      counters: [],
      started: [],
      levelPatterns: [],
      levelPrefixed: [],
      first: [],
      seenByInstance: new Map<string, Set<number>>(),
      startValues: new Map<number, number>(),
      formats: [],
      restartAfter: new Map<number, number>(),
    };
    states.set(key, state);

    if (metadata?.restartAfterBreak && state.section !== sectionIndex) {
      state.section = sectionIndex;
      state.counters = [];
      state.started = [];
      state.first = [];
    }

    if (metadata?.restartAfterLevel !== undefined) {
      state.restartAfter.set(level, metadata.restartAfterLevel);
    } else if (level > 0 && !state.restartAfter.has(level)) {
      // OOXML default: a level restarts whenever a higher level is used.
      state.restartAfter.set(level, level);
    }

    const instanceKey = list.instanceId ?? "legacy";
    let seenLevels = state.seenByInstance.get(instanceKey);
    if (!seenLevels) {
      seenLevels = new Set<number>();
      state.seenByInstance.set(instanceKey, seenLevels);
    }

    const initialStartFor = (index: number): number => {
      const abstractStart = metadata?.abstractLevelStarts?.[index];
      if (abstractStart !== undefined) return abstractStart;
      return state.startValues.get(index) ?? 1;
    };
    const restartStartFor = (index: number): number => {
      const restartStart = metadata?.levelRestartStarts?.[index];
      if (restartStart !== undefined) return restartStart;
      return state.startValues.get(index) ?? 1;
    };

    const editedStartAt = metadata
      ? list.startAt !== metadata.importedStartAt
      : false;
    const sourceStartOverride = metadata?.levelStartOverrides?.[level];
    const explicitStartOverride = metadata
      ? editedStartAt
        ? list.startAt
        : sourceStartOverride
      : list.startAt;
    const isSourceStartOverride =
      metadata !== undefined &&
      !editedStartAt &&
      sourceStartOverride !== undefined;
    if (explicitStartOverride !== undefined) {
      state.startValues.set(level, explicitStartOverride);
    }

    // A deeper first item counts its unstarted parent levels once, so the
    // next parent item continues from the following number.
    for (let parent = 0; parent < level; parent += 1) {
      if (state.started[parent]) continue;
      let implicitStart: number | undefined;
      if (!seenLevels.has(parent)) {
        seenLevels.add(parent);
        implicitStart = metadata?.levelStartOverrides?.[parent];
      }
      state.counters[parent] =
        implicitStart ?? state.first[parent] ?? initialStartFor(parent);
      state.started[parent] = true;
      state.first[parent] = undefined;
    }

    const firstUseOfLevel = !seenLevels.has(level);
    seenLevels.add(level);
    // A source `w:startOverride` applies once when this num/level is first
    // used; an editor edit to `startAt` restarts whenever it is present.
    if (
      explicitStartOverride !== undefined &&
      (!isSourceStartOverride || firstUseOfLevel)
    ) {
      state.counters[level] = 0;
      state.started[level] = false;
      state.first[level] = explicitStartOverride;
    }

    state.counters[level] = state.started[level]
      ? (state.counters[level] ?? 0) + 1
      : (state.first[level] ?? initialStartFor(level));
    state.started[level] = true;
    state.first[level] = undefined;

    // Each deeper level restarts according to its own `w:lvlRestart`: zero
    // means never, otherwise only after a level above that trigger.
    for (let deeper = level + 1; deeper <= MAX_LIST_LEVEL; deeper += 1) {
      const configured = metadata?.levelRestartAfter
        ? metadata.levelRestartAfter[deeper]
        : state.restartAfter.get(deeper);
      const restarts =
        configured === undefined ? true : configured > 0 && level < configured;
      if (!restarts) continue;
      state.counters[deeper] = 0;
      state.started[deeper] = false;
      state.first[deeper] = restartStartFor(deeper);
    }

    if (list.levelFormats) {
      list.levelFormats.forEach((format, index): void => {
        if (format) state.formats[index] = format;
      });
    }
    state.formats[level] =
      list.format ??
      state.formats[level] ??
      ORDERED_DEFAULT_FORMATS[level % ORDERED_DEFAULT_FORMATS.length];

    const pattern = list.levelText ?? `%${level + 1}.`;
    state.levelPatterns[level] = pattern;
    state.levelPrefixed[level] = !/^%[1-9]/.test(pattern.trim());
    const renderPattern = (patternText: string): string =>
      patternText.replace(/%([1-9])/g, (token, rawLevel: string): string => {
        const referencedLevel = Number(rawLevel) - 1;
        const value = state.started[referencedLevel]
          ? state.counters[referencedLevel]
          : (state.first[referencedLevel] ?? initialStartFor(referencedLevel));
        if (value === undefined) return token;
        const format = list.legal
          ? "decimal"
          : (state.formats[referencedLevel] ?? "decimal");
        return formatNumberValue(value, format, effectiveLocale);
      });
    const label = renderPattern(pattern);
    // `w:lvlText/@w:null` is a null character, which renders as no visible
    // label while the counter still advances.
    labels.set(paragraph.id, list.nullText ? "" : label);
    if (contexts) {
      const values: number[] = [];
      const started: boolean[] = [];
      const levelLabels: Array<string | undefined> = [];
      const shows: number[][] = [];
      const prefixed: boolean[] = [];
      for (let k = 0; k <= level; k += 1) {
        values.push(state.counters[k] ?? 0);
        started.push(state.started[k] ?? false);
        const levelPattern =
          k === level ? pattern : (state.levelPatterns[k] ?? `%${k + 1}.`);
        levelLabels.push(
          k === level && list.nullText ? "" : renderPattern(levelPattern),
        );
        shows.push(
          Array.from(
            levelPattern.matchAll(/%([1-9])/g),
            (match) => Number(match[1]) - 1,
          ).filter((referenced) => referenced >= 0 && referenced <= 8),
        );
        prefixed.push(
          k === level
            ? state.levelPrefixed[level]!
            : (state.levelPrefixed[k] ?? !/^%[1-9]/.test(levelPattern.trim())),
        );
      }
      contexts.set(paragraph.id, {
        listKey: key,
        level,
        values,
        started,
        labels: levelLabels,
        shows,
        prefixed,
      });
    }
  }
  return labels;
}

export function buildListLabels(
  document: EditorDocument,
  locale?: string,
): Map<string, string> {
  return buildListLabelsInternal(document, locale);
}

export function buildListNumberContexts(
  document: EditorDocument,
  locale?: string,
): Map<string, ListNumberContext> {
  const contexts = new Map<string, ListNumberContext>();
  buildListLabelsInternal(document, locale, contexts);
  return contexts;
}

export function resolveListLabel(
  paragraph: EditorParagraphNode,
  labels: Map<string, string>,
): string {
  return labels.get(paragraph.id) ?? "";
}
