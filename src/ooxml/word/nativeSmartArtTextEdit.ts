/** Bounded source SmartArt edit: one or more plain, non-placeholder logical
 * labels and their uniquely associated persisted text shapes. Source bytes
 * remain immutable; the two XML patch results are derived, not supplied. */
import { DOMParser, type Element as XmlElement } from "@xmldom/xmldom";
import type {
  EditorDocxSourcePackage,
  EditorDocxOpaqueObject,
  EditorOpcPart,
} from "@/core/model/types/docxSourcePackage.js";
import type { EditorOpaqueRunData } from "@/core/model/types/nodes.js";
import type { SmartArtSourceTextEdit } from "@/core/model/types/nativeSmartArt.js";
import {
  DIAGRAM_NS as DGM,
  DIAGRAM_DRAWING_NS as DSP,
  DIAGRAM_DRAWING_REL,
  DIAGRAM_DRAWING_CONTENT,
  DRAWING_NS as A,
  diagramTextXml,
} from "./smartArtDiagramData.js";
import { inspectDocxOpaqueObjects } from "./opaqueObjects.js";
import { resolveSmartArtCachedScene } from "./nativeSmartArtSource.js";

const DATA_REL =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships/diagramData";
const DATA_CONTENT =
  "application/vnd.openxmlformats-officedocument.drawingml.diagramData+xml";
const fail = (): never => {
  throw Error("Unsupported source SmartArt text edit");
};
const children = (el?: XmlElement): XmlElement[] =>
  Array.from(el?.childNodes ?? []).filter(
    (n): n is XmlElement => n.nodeType === 1,
  );
function one(
  el: XmlElement | undefined,
  ns: string,
  name: string,
): XmlElement | undefined {
  const m = children(el).filter(
    (n) => n.namespaceURI === ns && n.localName === name,
  );
  if (m.length > 1) return fail();
  return m[0];
}
function required(
  el: XmlElement | undefined,
  ns: string,
  name: string,
): XmlElement {
  return one(el, ns, name) ?? fail();
}
function only(el: XmlElement, ns: string, names: string[]): void {
  if (
    children(el).some(
      (n) => n.namespaceURI !== ns || !names.includes(n.localName ?? ""),
    )
  )
    fail();
}
function parse(data: string): XmlElement {
  if (data.length > 4_000_000 || /<!\s*(?:DOCTYPE|ENTITY)\b/i.test(data))
    return fail();
  const doc = new DOMParser({
    locator: true,
    onError: (): never => fail(),
  }).parseFromString(data, "application/xml");
  return doc.documentElement ?? fail();
}
function textTarget(body: XmlElement): XmlElement {
  only(body, A, ["bodyPr", "lstStyle", "p"]);
  const p = required(body, A, "p");
  only(p, A, ["pPr", "r", "endParaRPr"]);
  const r = required(p, A, "r");
  only(r, A, ["rPr", "t"]);
  const t = required(r, A, "t");
  if (Array.from(t.childNodes).some((n) => n.nodeType !== 3)) return fail();
  return t;
}
interface Span {
  start: number;
  end: number;
}
interface Target {
  id: string;
  text: string;
  data: Span;
  drawing: Span;
}
interface Context {
  object: EditorDocxOpaqueObject;
  data: EditorOpcPart;
  drawing: EditorOpcPart;
  targets: Target[];
}
export interface SmartArtSourceTextNode {
  id: string;
  text: string;
}
export interface SmartArtSourceTextPlan {
  original: Pick<EditorDocxOpaqueObject, "ownerPath" | "ordinal" | "signature">;
  dataPath: string;
  drawingPath: string;
  dataXml: string;
  drawingXml: string;
}
export type SmartArtSourceTextResult =
  | { kind: "planned"; plan: SmartArtSourceTextPlan }
  | { kind: "unchanged" }
  | { kind: "unsupported" };

// Use the namespace-aware DOM locator to identify exactly the text element.
// Then splice its lexical character-data range, preserving original
// whitespace, namespace aliases, XML declaration and all other source bytes.
// No regex matching node labels or model IDs; independently parse the
// patched XML and re-locate the intended element before accepting a plan.
function lineOffsets(xml: string): number[] {
  const offsets = [0];
  for (const m of xml.matchAll(/\r\n|\r|\n/g))
    offsets.push(m.index! + m[0].length);
  return offsets;
}
function span(
  xml: string,
  el: XmlElement,
  lineStarts: readonly number[],
): Span {
  const loc = el as XmlElement & { lineNumber?: number; columnNumber?: number };
  if (!loc.lineNumber || !loc.columnNumber) return fail();
  const offset =
    (lineStarts[loc.lineNumber - 1] ?? fail()) + loc.columnNumber - 1;
  const tag = "<" + el.tagName;
  if (
    !xml.startsWith(tag, offset) ||
    !/[\s>]/.test(xml[offset + tag.length] ?? "")
  )
    return fail();
  let i = offset + tag.length,
    quotes = "";
  for (; i < xml.length; i++) {
    const c = xml[i]!;
    if (quotes) {
      if (c === quotes) quotes = "";
      continue;
    }
    if (c === "'" || c === '"') {
      quotes = c;
      continue;
    }
    if (c === ">") break;
    if (c === "<") return fail();
  }
  if (i >= xml.length || xml[i - 1] === "/") return fail();
  const start = i + 1,
    end = xml.indexOf("<", start);
  const closing = "</" + el.tagName;
  if (end < start || !xml.startsWith(closing, end)) return fail();
  const closeEnd = xml.indexOf(">", end + closing.length);
  if (closeEnd < 0 || xml.slice(end + closing.length, closeEnd).trim() !== "")
    return fail();
  return { start, end };
}

function ownedPart(
  source: EditorDocxSourcePackage,
  path: string,
  contentType: string,
): EditorOpcPart {
  const part = Object.hasOwn(source.parts, path)
    ? source.parts[path]
    : undefined;
  if (
    !part ||
    part.kind !== "xml" ||
    part.encoding !== "utf8" ||
    part.contentType !== contentType ||
    part.relationships?.length
  )
    return fail();
  return part;
}
function uniquePart(
  source: EditorDocxSourcePackage,
  object: EditorDocxOpaqueObject,
  type: string,
  contentType: string,
): EditorOpcPart {
  const edges = object.edges.filter((e) => e.type === type);
  if (edges.length !== 1) return fail();
  const edge = edges[0]!;
  if (
    edge.ownerPath !== object.ownerPath ||
    edge.targetMode !== "Internal" ||
    !edge.resolvedTarget ||
    !object.partPaths.includes(edge.resolvedTarget)
  )
    return fail();
  // No aliased/shared relation from any other package part, even if it is
  // not currently represented by an opaque story fragment.
  const incoming = Object.values(source.parts).flatMap((p) =>
    (p.relationships ?? [])
      .filter((r) => r.resolvedTarget === edge.resolvedTarget)
      .map((r) => ({ p, r })),
  );
  if (
    incoming.length !== 1 ||
    incoming[0]!.p.path !== edge.ownerPath ||
    incoming[0]!.r.id !== edge.relationshipId ||
    incoming[0]!.r.type !== type ||
    incoming[0]!.r.targetMode === "External" ||
    source.rootRelationships.some(
      (r) => r.resolvedTarget === edge.resolvedTarget,
    )
  )
    return fail();
  return ownedPart(source, edge.resolvedTarget, contentType);
}
function context(
  source: EditorDocxSourcePackage | undefined,
  run: EditorOpaqueRunData,
): Context {
  if (
    !source ||
    run.objectKind !== "diagram" ||
    run.placement !== "inline" ||
    Object.keys(source.parts).some((p) =>
      p.toLowerCase().startsWith("_xmlsignatures/"),
    ) ||
    source.rootRelationships.some((r) => r.type.includes("/digital-signature/"))
  )
    return fail();
  const inventory = inspectDocxOpaqueObjects(source);
  if (inventory.diagnostics.some((d) => d.level === "error")) return fail();
  const matches = inventory.objects.filter(
    (o) => o.signature === run.signature && o.fragmentXml === run.fragmentXml,
  );
  if (matches.length !== 1) return fail();
  const object = matches[0]!;
  if (
    object.kind !== "diagram" ||
    object.ownerPath !== source.mainDocumentPart ||
    object.issues.length ||
    object.relationshipIds.length !== 4 ||
    object.partPaths.length !== 5
  )
    return fail();
  const data = uniquePart(source, object, DATA_REL, DATA_CONTENT);
  const drawing = uniquePart(
    source,
    object,
    DIAGRAM_DRAWING_REL,
    DIAGRAM_DRAWING_CONTENT,
  );
  if (
    inventory.objects.some(
      (o) =>
        o !== object &&
        (o.partPaths.includes(data.path) || o.partPaths.includes(drawing.path)),
    )
  )
    return fail();
  // Reuse the complete read-only geometry qualification: do not change text
  // inside an unsupported or ambiguous cache that cannot be previewed safely.
  const scene = resolveSmartArtCachedScene(
    { ...source, opaqueObjects: inventory.objects },
    run,
  );
  if (!scene) return fail();
  const dataRoot = parse(data.data),
    drawingRoot = parse(drawing.data);
  const points = children(required(dataRoot, DGM, "ptLst"));
  const edges = children(required(dataRoot, DGM, "cxnLst"));
  // resolveSmartArtCachedScene has already qualified the complete group tree,
  // including transforms and nesting limits. Walk the same depth-first leaf
  // order so nested labels splice their own txBody without touching groups.
  const shapes: XmlElement[] = [];
  const collect = (group: XmlElement): void => {
    for (const item of children(group)) {
      if (item.namespaceURI !== DSP) continue;
      if (item.localName === "sp") shapes.push(item);
      else if (item.localName === "grpSp") collect(item);
    }
  };
  collect(required(drawingRoot, DSP, "spTree"));
  const dataLines = lineOffsets(data.data),
    drawingLines = lineOffsets(drawing.data);
  const targets: Target[] = [];
  for (const point of points) {
    const id = point.getAttribute("modelId"),
      type = point.getAttribute("type") || "node";
    if (!id || type !== "node") continue;
    try {
      const prop = one(point, DGM, "prSet");
      if (["1", "true"].includes(prop?.getAttribute("phldr") ?? "")) continue;
      const logicalText = textTarget(required(point, DGM, "t"));
      const presentation = points.filter(
        (p) =>
          p.getAttribute("type") === "pres" &&
          one(p, DGM, "prSet")?.getAttribute("presAssocID") === id,
      );
      if (presentation.length !== 1) continue;
      const pres = presentation[0]!,
        presId = pres.getAttribute("modelId");
      if (!presId) continue;
      // A separate nonempty presentation label would require a wider
      // mutation contract. Empty presentation text bodies are common in Word.
      if (one(pres, DGM, "t")?.textContent?.trim()) continue;
      const mappings = edges.filter(
        (e) =>
          e.namespaceURI === DGM &&
          e.localName === "cxn" &&
          e.getAttribute("type") === "presOf" &&
          (e.getAttribute("destId") === presId ||
            e.getAttribute("srcId") === id),
      );
      if (
        mappings.length !== 1 ||
        mappings[0]!.getAttribute("srcId") !== id ||
        mappings[0]!.getAttribute("destId") !== presId
      )
        continue;
      const mapped = scene.shapes.filter((s) => s.logicalId === id);
      const cached = shapes.filter((s) => s.getAttribute("modelId") === presId);
      if (
        mapped.length !== 1 ||
        mapped[0]!.modelId !== presId ||
        cached.length !== 1
      )
        continue;
      const cacheText = textTarget(required(cached[0], DSP, "txBody"));
      const text = logicalText.textContent ?? "";
      if (
        cacheText.textContent !== text ||
        mapped[0]!.text?.paragraphs.length !== 1 ||
        mapped[0]!.text?.paragraphs[0]?.text !== text
      )
        continue;
      targets.push({
        id,
        text,
        data: span(data.data, logicalText, dataLines),
        drawing: span(drawing.data, cacheText, drawingLines),
      });
    } catch {
      continue;
    }
  }
  return { object, data, drawing, targets };
}
export function listSourceSmartArtTextNodes(
  source: EditorDocxSourcePackage | undefined,
  run: EditorOpaqueRunData,
): SmartArtSourceTextNode[] {
  try {
    return context(source, run).targets.map(({ id, text }) => ({ id, text }));
  } catch {
    return [];
  }
}
export function isAllowedSourceSmartArtText(text: unknown): text is string {
  if (
    typeof text !== "string" ||
    text.length > 4096 ||
    /[\r\n\t]/.test(text) ||
    text.trim() !== text
  )
    return false;
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    if (!(
      (cp >= 0x20 && cp <= 0xd7ff) ||
      (cp >= 0xe000 && cp <= 0xfffd) ||
      (cp >= 0x10000 && cp <= 0x10ffff)
    ))
      return false;
  }
  return true;
}
function patch(xml: string, splices: { span: Span; text: string }[]): string {
  let end = xml.length;
  for (const s of [...splices].sort((a, b) => b.span.start - a.span.start)) {
    if (s.span.end > end || s.span.start > s.span.end) return fail();
    xml =
      xml.slice(0, s.span.start) +
      diagramTextXml(s.text) +
      xml.slice(s.span.end);
    end = s.span.start;
  }
  return xml;
}

/** The immutable source and logical IDs are the only authority; untrusted
 * intent payloads cannot name arbitrary OPC paths or supply XML. */
export function planSourceSmartArtTextEdit(
  source: EditorDocxSourcePackage | undefined,
  run: EditorOpaqueRunData,
  edits: readonly SmartArtSourceTextEdit[],
): SmartArtSourceTextResult {
  try {
    const c = context(source, run);
    if (!Array.isArray(edits) || !edits.length || edits.length > 1000)
      return { kind: "unsupported" };
    const ids = new Set<string>(),
      dataSplices = [],
      drawingSplices = [];
    for (const edit of edits) {
      if (
        !edit ||
        typeof edit.nodeId !== "string" ||
        ids.has(edit.nodeId) ||
        !isAllowedSourceSmartArtText(edit.text)
      )
        return { kind: "unsupported" };
      ids.add(edit.nodeId);
      const target = c.targets.find((t) => t.id === edit.nodeId);
      if (!target) return { kind: "unsupported" };
      if (target.text === edit.text) continue;
      dataSplices.push({ span: target.data, text: edit.text });
      drawingSplices.push({ span: target.drawing, text: edit.text });
    }
    if (!dataSplices.length) return { kind: "unchanged" };
    const plan = {
      original: {
        ownerPath: c.object.ownerPath,
        ordinal: c.object.ordinal,
        signature: c.object.signature,
      },
      dataPath: c.data.path,
      drawingPath: c.drawing.path,
      dataXml: patch(c.data.data, dataSplices),
      drawingXml: patch(c.drawing.data, drawingSplices),
    };
    // Independently recalculate mapping and decoded text on the edited
    // bytes. In particular, malformed/ambiguous locator offsets fail closed.
    const projected = projectSourceSmartArtTextPlan(source!, plan);
    const after = context(projected, run);
    for (const edit of edits)
      if (after.targets.find((t) => t.id === edit.nodeId)?.text !== edit.text)
        return { kind: "unsupported" };
    return { kind: "planned", plan };
  } catch {
    return { kind: "unsupported" };
  }
}

export function projectSourceSmartArtTextPlan(
  source: EditorDocxSourcePackage,
  plan: SmartArtSourceTextPlan,
): EditorDocxSourcePackage {
  return {
    ...source,
    parts: {
      ...source.parts,
      [plan.dataPath]: { ...source.parts[plan.dataPath]!, data: plan.dataXml },
      [plan.drawingPath]: {
        ...source.parts[plan.drawingPath]!,
        data: plan.drawingXml,
      },
    },
  };
}
