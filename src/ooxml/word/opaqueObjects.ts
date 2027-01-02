import {
  DIAGRAM_DRAWING_NS as DIAGRAM_CACHE,
  DIAGRAM_DRAWING_REL,
  DIAGRAM_DRAWING_CONTENT,
} from "./smartArtDiagramData.js";
import type { EditorOpaqueRunData } from "@/core/model/types/nodes.js";
import {
  DOMParser,
  XMLSerializer,
  type Element as XmlElement,
} from "@xmldom/xmldom";
import type { EditorDocument } from "@/core/model/types/document.js";
import type {
  EditorDocxDiagnostic,
  EditorDocxOpaqueObject,
  EditorDocxSourcePackage,
} from "@/core/model/types/docxSourcePackage.js";
import { findVmlHorizontalRuleRect } from "./vmlHorizontalRule.js";
import { findVmlSignatureLineShape } from "./vmlSignatureLine.js";
import {
  findVmlFreeform,
  findVmlGroup,
  findVmlSimpleShape,
} from "./vmlShape.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const WP =
  "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const STRICT_R = "http://purl.oclc.org/ooxml/officeDocument/relationships";
const MC = "http://schemas.openxmlformats.org/markup-compatibility/2006";
const XMLNS = "http://www.w3.org/2000/xmlns/";
const OFFICE = "urn:schemas-microsoft-com:office:office";
const VML = "urn:schemas-microsoft-com:vml";
const PICTURE = "http://schemas.openxmlformats.org/drawingml/2006/picture";
const WPS = "http://schemas.microsoft.com/office/word/2010/wordprocessingShape";
const GROUP =
  "http://schemas.microsoft.com/office/word/2010/wordprocessingGroup";
const CANVAS =
  "http://schemas.microsoft.com/office/word/2010/wordprocessingCanvas";
const LOCKED_CANVAS =
  "http://schemas.openxmlformats.org/drawingml/2006/lockedCanvas";
const CHART = "http://schemas.openxmlformats.org/drawingml/2006/chart";
const CHART_EX = "http://schemas.microsoft.com/office/drawing/2014/chartex";
const DIAGRAM = "http://schemas.openxmlformats.org/drawingml/2006/diagram";

const children = (e: XmlElement): XmlElement[] =>
  Array.from(e.childNodes).filter((n): n is XmlElement => n.nodeType === 1);
const descendants = (e: XmlElement, ns: string, name: string): XmlElement[] =>
  Array.from(e.getElementsByTagNameNS(ns, name));
const is = (e: XmlElement, ns: string, name: string): boolean =>
  e.namespaceURI === ns && e.localName === name;
const compare = (a: string, b: string): 1 | 0 | -1 =>
  a < b ? -1 : a > b ? 1 : 0;
const unique = (xs: string[]): string[] => [...new Set(xs)].sort(compare);
const own = (o: Record<string, unknown>, k: string): boolean =>
  Object.hasOwn(o, k);
function kindOf(e: XmlElement): EditorDocxOpaqueObject["kind"] | undefined {
  if (is(e, W, "object")) return "embedded";
  if (is(e, W, "pict")) {
    if (descendants(e, OFFICE, "OLEObject").length) return "embedded";
    if (findVmlSignatureLineShape(e)) return undefined;
    if (descendants(e, VML, "imagedata").length) return undefined;
    if (
      descendants(e, VML, "textbox").length > 0 &&
      descendants(e, W, "txbxContent").length > 0 &&
      descendants(e, W, "object").length === 0 &&
      descendants(e, W, "drawing").length === 0
    ) {
      return undefined;
    }
    if (findVmlHorizontalRuleRect(e)) return undefined;
    if (findVmlSimpleShape(e)) return undefined;
    if (findVmlFreeform(e)) return undefined;
    if (findVmlGroup(e)) return undefined;
    return "vml";
  }
  if (!is(e, W, "drawing")) return undefined;
  const data = descendants(e, A, "graphicData");
  if (!data.length) return "drawing";
  for (const g of data) {
    const uri = g.getAttribute("uri");
    if (
      uri === CHART ||
      uri === CHART_EX ||
      descendants(g, CHART, "chart").length ||
      descendants(g, CHART_EX, "chart").length
    )
      return "chart";
    if (uri === DIAGRAM || descendants(g, DIAGRAM, "relIds").length)
      return "diagram";
    if (uri && /ink/i.test(uri)) return "ink";
    // Native pictures, WordprocessingShape, WordprocessingGroup, drawing
    // canvases and locked canvases are the supported projection paths. Other
    // graphicData URIs and future payloads are opaque even when they contain
    // a picture or text-box descendant.
    if (
      uri !== PICTURE &&
      uri !== WPS &&
      uri !== GROUP &&
      uri !== CANVAS &&
      uri !== LOCKED_CANVAS
    )
      return "drawing";
  }
  return undefined;
}
function relationshipIds(root: XmlElement): string[] {
  const ids: string[] = [],
    stack = [root];
  while (stack.length) {
    const e = stack.pop()!;
    for (const a of Array.from(e.attributes)) {
      if (
        (a.namespaceURI === R ||
          a.namespaceURI === STRICT_R ||
          (a.namespaceURI === OFFICE && a.localName === "relid")) &&
        a.value
      )
        ids.push(a.value);
    }
    stack.push(...children(e));
  }
  return unique(ids);
}
function namespaceAt(e: XmlElement, prefix: string): string {
  const name = prefix ? "xmlns:" + prefix : "xmlns";
  for (
    let p: XmlElement | null = e;
    p;
    p = p.parentNode?.nodeType === 1 ? (p.parentNode as XmlElement) : null
  ) {
    if (p.hasAttribute(name)) return p.getAttribute(name) ?? "";
  }
  return prefix === "xml" ? "http://www.w3.org/XML/1998/namespace" : "";
}
function signature(e: XmlElement): unknown {
  const attrs = Array.from(e.attributes)
    .filter(
      (a) =>
        a.namespaceURI !== XMLNS && a.name !== "xmlns" && a.prefix !== "xmlns",
    )
    .map((a) => {
      // MC lexical QName values depend on namespace bindings. Preserve that
      // identity as well as the value; harmless prefix changes may still fail
      // this deliberately conservative check.
      const mc =
        a.namespaceURI === MC ||
        (is(e, MC, "Choice") && a.localName === "Requires");
      const bindings = mc
        ? a.value
            .trim()
            .split(/\s+/)
            .filter(Boolean)
            .map((v) => [v, namespaceAt(e, v.split(":")[0]!)])
        : undefined;
      return [a.namespaceURI ?? "", a.localName ?? a.name, a.value, bindings];
    })
    .sort((a, b) => compare(JSON.stringify(a), JSON.stringify(b)));
  return [
    e.namespaceURI ?? "",
    e.localName,
    attrs,
    Array.from(e.childNodes).map((n) =>
      n.nodeType === 1 ? signature(n as XmlElement) : [n.nodeType, n.nodeValue],
    ),
  ];
}
function standalone(e: XmlElement): string {
  const copy = e.cloneNode(true) as XmlElement;
  const bindings = new Map<string, string>();
  for (
    let p: XmlElement | null = e;
    p;
    p = p.parentNode?.nodeType === 1 ? (p.parentNode as XmlElement) : null
  ) {
    for (const a of Array.from(p.attributes)) {
      if (
        a.namespaceURI === XMLNS ||
        a.name === "xmlns" ||
        a.prefix === "xmlns"
      ) {
        if (!bindings.has(a.name)) bindings.set(a.name, a.value);
      }
    }
  }
  for (const [name, value] of bindings)
    if (!copy.hasAttribute(name)) copy.setAttributeNS(XMLNS, name, value);
  return new XMLSerializer().serializeToString(copy);
}
function geometry(e: XmlElement): EditorDocxOpaqueObject["geometry"] {
  const box =
    descendants(e, WP, "anchor")[0] ?? descendants(e, WP, "inline")[0];
  if (!box) return undefined;
  const extent = children(box).find((c) => is(c, WP, "extent"));
  const positive = (name: string): number | undefined => {
    const raw = extent?.getAttribute(name);
    const v = raw ? Number(raw) : NaN;
    return Number.isSafeInteger(v) && v > 0 ? v : undefined;
  };
  const wrap = children(box).find(
    (c) => c.namespaceURI === WP && c.localName?.startsWith("wrap"),
  )?.localName;
  return {
    placement: box.localName === "anchor" ? "anchor" : "inline",
    widthEmu: positive("cx"),
    heightEmu: positive("cy"),
    wrap: wrap ?? undefined,
    relativeHeight: box.getAttribute("relativeHeight") || undefined,
  };
}

export function resolveOpaqueClosure(
  source: EditorDocxSourcePackage,
  ownerPath: string,
  ids: string[],
): {
  edges: EditorDocxOpaqueObject["edges"];
  partPaths: string[];
  issues: EditorDocxDiagnostic[];
} {
  const edges: EditorDocxOpaqueObject["edges"] = [],
    issues: EditorDocxDiagnostic[] = [],
    parts = new Set<string>(),
    visited = new Set<string>();
  const queue = ids.map((id) => ({ ownerPath, id }));
  const issue = (
    code: string,
    message: string,
    partPath: string,
    relationshipId: string,
  ): number =>
    issues.push({ level: "error", code, message, partPath, relationshipId });
  for (let index = 0; index < queue.length; index++) {
    const item = queue[index]!,
      key = JSON.stringify([item.ownerPath, item.id]);
    if (visited.has(key)) continue;
    visited.add(key);
    const owner = own(source.parts, item.ownerPath)
      ? source.parts[item.ownerPath]
      : undefined;
    const matches = (owner?.relationships ?? []).filter(
      (r) => r.id === item.id,
    );
    if (matches.length !== 1) {
      issue(
        matches.length
          ? "opaque-relationship-ambiguous"
          : "opaque-relationship-missing",
        "Cannot resolve unique opaque object relationship.",
        item.ownerPath,
        item.id,
      );
      continue;
    }
    const r = matches[0]!;
    const targetMode = r.targetMode ?? "Internal";
    edges.push({
      ownerPath: item.ownerPath,
      relationshipId: r.id,
      type: r.type,
      target: r.target,
      targetMode,
      resolvedTarget: r.resolvedTarget,
    });
    if (targetMode === "External") continue; // No network, decoding or activation.
    if (!r.resolvedTarget || !own(source.parts, r.resolvedTarget)) {
      issue(
        "opaque-target-missing",
        "Opaque object internal target is absent or unsafe.",
        item.ownerPath,
        item.id,
      );
      continue;
    }
    const target = r.resolvedTarget;
    if (parts.has(target)) continue;
    parts.add(target);
    // MS-ODRAWXML §1.3.4 and §2.1.3: the DSP drawing cache relationship
    // is named inside the Diagram Data part's plain relId extension, but
    // lives on the story owner (a sibling of its four DiagramML parts).
    // The literal drawing fragment has no fifth r:* attribute. Follow this
    // internal edge explicitly so an audit cannot ignore cached geometry.
    const targetPart = source.parts[target]!;
    if (
      r.type === R + "/diagramData" &&
      targetPart.kind === "xml" &&
      targetPart.data.includes(DIAGRAM_CACHE)
    ) {
      try {
        if (
          targetPart.data.length > 4_000_000 ||
          /<!\s*(?:DOCTYPE|ENTITY)\b/i.test(targetPart.data)
        )
          throw Error("Unsafe diagram data XML");
        const xml = new DOMParser({
          onError: (): never => {
            throw Error("Invalid diagram data XML");
          },
        }).parseFromString(targetPart.data, "application/xml");
        const extensions = Array.from(
          xml.getElementsByTagNameNS(DIAGRAM_CACHE, "dataModelExt"),
        );
        if (extensions.length > 1)
          throw Error("Ambiguous diagram cache extension");
        const cacheId = extensions[0]?.getAttribute("relId");
        if (cacheId) {
          const cacheOwners = [item.ownerPath, target].filter(
            (path, i, all) => all.indexOf(path) === i,
          );
          const matches = cacheOwners.flatMap((path) =>
            (source.parts[path]?.relationships ?? [])
              .filter((rel) => rel.id === cacheId)
              .map((rel) => ({ path, rel })),
          );
          if (!matches.length) {
            // Microsoft documents the cached drawing as optional. A stale
            // relId survives in some Word-produced/minimized samples; no
            // bytes exist to preserve and the logical model is still usable.
            issues.push({
              level: "warning",
              code: "opaque-diagram-cache-absent",
              message: "Optional diagram drawing cache is not present.",
              partPath: item.ownerPath,
              relationshipId: cacheId,
            });
          } else if (matches.length !== 1) {
            issue(
              "opaque-diagram-cache-relationship",
              "Diagram drawing cache relationship ambiguous.",
              item.ownerPath,
              cacheId,
            );
          } else {
            const { path, rel } = matches[0]!;
            const part =
              rel.resolvedTarget &&
              own(source.parts, rel.resolvedTarget) &&
              source.parts[rel.resolvedTarget];
            if (
              rel.type !== DIAGRAM_DRAWING_REL ||
              rel.targetMode === "External" ||
              !part ||
              part.contentType !== DIAGRAM_DRAWING_CONTENT ||
              part.kind !== "xml"
            ) {
              issue(
                "opaque-diagram-cache-target",
                "Diagram drawing cache target is not a qualified internal part.",
                path,
                cacheId,
              );
            } else queue.push({ ownerPath: path, id: cacheId });
          }
        }
      } catch (error) {
        issue(
          "opaque-diagram-cache-invalid",
          error instanceof Error
            ? error.message
            : "Invalid diagram cache extension.",
          target,
          item.id,
        );
      }
    }
    for (const next of source.parts[target]!.relationships ?? [])
      queue.push({ ownerPath: target, id: next.id });
  }
  return {
    edges: edges.sort((a, b) =>
      compare(
        JSON.stringify([a.ownerPath, a.relationshipId]),
        JSON.stringify([b.ownerPath, b.relationshipId]),
      ),
    ),
    partPaths: [...parts].sort(compare),
    issues,
  };
}
function storyPart(source: EditorDocxSourcePackage, path: string): boolean {
  if (path === source.mainDocumentPart) return true;
  const type = source.parts[path]?.contentType ?? "";
  return /wordprocessingml\.(?:header|footer|footnotes|endnotes|comments|document\.glossary)\+xml$/.test(
    type,
  );
}

/**
 * Word writes a supported WPS text box as a Choice and its legacy VML text
 * box as a Fallback. The latter is an alternate rendering, not a second
 * unsupported object. Suppress only this known pairing; charts, OLE, other
 * fallback branches and unfamiliar Choices remain subject to the opaque
 * preservation audit.
 */
function opaqueTraversalChildren(el: XmlElement): XmlElement[] {
  const direct = children(el);
  if (!is(el, MC, "AlternateContent")) return direct;
  const choices = direct.filter((e) => is(e, MC, "Choice"));
  const supportedTextBox = choices.some((choice) =>
    descendants(choice, A, "graphicData").some(
      (g) =>
        g.getAttribute("uri") === WPS &&
        descendants(g, WPS, "wsp").length > 0 &&
        descendants(g, W, "txbxContent").length > 0,
    ),
  );
  if (!supportedTextBox) return direct;
  return direct.filter((branch) => {
    if (!is(branch, MC, "Fallback")) return true;
    const content = children(branch);
    // Only a single VML text-box fallback is redundant. Do not discard
    // embedded objects, distinct drawings or additional fallback content.
    if (content.length !== 1 || !is(content[0]!, W, "pict")) return true;
    const pict = content[0]!;
    return !(
      descendants(pict, VML, "textbox").length > 0 &&
      descendants(pict, W, "txbxContent").length > 0 &&
      descendants(pict, OFFICE, "OLEObject").length === 0 &&
      descendants(pict, W, "object").length === 0 &&
      descendants(pict, W, "drawing").length === 0
    );
  });
}
function classifyOpaqueElement(
  el: XmlElement,
): EditorDocxOpaqueObject["kind"] | undefined {
  if (is(el, MC, "AlternateContent")) {
    return opaqueTraversalChildren(el)
      .flatMap((branch) =>
        ["drawing", "pict", "object"].flatMap((name) =>
          descendants(branch, W, name),
        ),
      )
      .map(kindOf)
      .find((k) => k !== undefined);
  }
  return kindOf(el);
}

/** One object replacement character. Keep all original MC branches. */
export function projectOpaqueRunElement(
  el: XmlElement,
): EditorOpaqueRunData | undefined {
  const kind = classifyOpaqueElement(el);
  if (!kind) return undefined;
  const g = geometry(el);
  const px = (emu: number | undefined, fallback: number): number =>
    emu === undefined ? fallback : Math.max(1, Math.min(4096, emu / 9525));
  return {
    objectKind: kind,
    fragmentXml: standalone(el),
    signature: JSON.stringify(signature(el)),
    relationshipIds: relationshipIds(el),
    width: px(g?.widthEmu, 180),
    height: px(g?.heightEmu, 90),
    placement: g?.placement,
  };
}

export function inspectDocxOpaqueObjects(source: EditorDocxSourcePackage): {
  objects: EditorDocxOpaqueObject[];
  diagnostics: EditorDocxDiagnostic[];
} {
  const objects: EditorDocxOpaqueObject[] = [],
    diagnostics: EditorDocxDiagnostic[] = [];
  for (const path of Object.keys(source.parts).sort(compare)) {
    const part = source.parts[path]!;
    if (!storyPart(source, path) || part.kind !== "xml") continue;
    // Skip obviously unrelated stories without parsing an extra DOM. This is
    // only an optimization: candidate tag spellings are prefix-independent.
    if (!/<(?:[\w.-]+:)?(?:drawing|pict|object)(?=[\s/>])/.test(part.data))
      continue;
    try {
      if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(part.data))
        throw Error("DTD/entity declaration unsupported");
      const root = new DOMParser().parseFromString(
        part.data,
        "application/xml",
      ).documentElement;
      if (!root) throw Error("Missing story root");
      const stack: XmlElement[] = [root];
      let ordinal = 0;
      while (stack.length) {
        const el = stack.pop()!;
        const kind = classifyOpaqueElement(el);
        if (!kind) {
          stack.push(...opaqueTraversalChildren(el).reverse());
          continue;
        }
        const ids = relationshipIds(el),
          closure = resolveOpaqueClosure(source, path, ids);
        const object: EditorDocxOpaqueObject = {
          kind,
          ownerPath: path,
          ordinal: ordinal++,
          fragmentXml: standalone(el),
          signature: JSON.stringify(signature(el)),
          geometry: geometry(el),
          relationshipIds: ids,
          ...closure,
        };
        objects.push(object);
        diagnostics.push(
          {
            level: "warning",
            code: "opaque-object-not-editable",
            partPath: path,
            message:
              "Unsupported " +
              kind +
              " object retained in the source inventory; editable projection and preservation after mutation are not guaranteed.",
          },
          ...closure.issues,
        );
      }
    } catch (error) {
      diagnostics.push({
        level: "error",
        code: "opaque-scan-failed",
        partPath: path,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return { objects, diagnostics };
}

/** Conservative loss detector. Exact XML structure and the complete internal
 * closure must survive in the same owning story. Only narrowly authorized main-story deletion is allowed;
 * relocation and copies still fail closed.
 */
export function auditOpaqueObjectPreservation(
  source: EditorDocxSourcePackage,
  output: EditorDocxSourcePackage,
  intents: NonNullable<EditorDocument["opaqueDeletionIntents"]> = [],
  relocation?: {
    original: Pick<
      EditorDocxOpaqueObject,
      "ownerPath" | "ordinal" | "signature"
    >;
    expected: EditorDocxOpaqueObject;
  },
  resize?: {
    original: Pick<
      EditorDocxOpaqueObject,
      "ownerPath" | "ordinal" | "signature"
    >;
    expected: EditorDocxOpaqueObject;
  },
  data?: {
    original: Pick<
      EditorDocxOpaqueObject,
      "ownerPath" | "ordinal" | "signature"
    >;
    chartPath: string;
    workbookPath?: string;
  },
  authoredDiagrams?: {
    package: EditorDocxSourcePackage;
    objects: readonly EditorDocxOpaqueObject[];
  },
): EditorDocxDiagnostic[] {
  const before = inspectDocxOpaqueObjects(source),
    after = inspectDocxOpaqueObjects(output);
  const issues = [...before.diagnostics, ...after.diagnostics].filter(
    (d) => d.level === "error",
  );
  const deleted = new Set<EditorDocxOpaqueObject>();
  for (const intent of intents) {
    const matches = before.objects.filter(
      (o) => o.signature === intent.signature,
    );
    const object = matches.length === 1 ? matches[0] : undefined;
    if (
      !object ||
      object.ownerPath !== source.mainDocumentPart ||
      object.ownerPath !== intent.ownerPath ||
      object.ordinal !== intent.ordinal ||
      object.issues.length ||
      deleted.has(object)
    ) {
      issues.push({
        level: "error",
        code: "opaque-deletion-intent-invalid",
        partPath: intent.ownerPath,
        message:
          "Deletion intent does not identify exactly one undeleted original main-story opaque object.",
      });
      continue;
    }
    deleted.add(object);
  }
  const original =
    relocation &&
    before.objects.find(
      (o) =>
        o.ownerPath === relocation.original.ownerPath &&
        o.ordinal === relocation.original.ordinal &&
        o.signature === relocation.original.signature,
    );
  if (relocation && (!original || intents.length)) {
    issues.push({
      level: "error",
      code: "opaque-relocation-intent-invalid",
      message:
        "Relocation must identify one original object and cannot be combined with deletion.",
    });
  }
  const resized =
    resize &&
    before.objects.find(
      (o) =>
        o.ownerPath === resize.original.ownerPath &&
        o.ordinal === resize.original.ordinal &&
        o.signature === resize.original.signature,
    );
  if (
    resize &&
    (!resized ||
      resized.kind !== "chart" ||
      resized.ownerPath !== source.mainDocumentPart ||
      resize.expected.ownerPath !== resized.ownerPath ||
      resize.expected.ordinal !== resized.ordinal ||
      resize.expected.kind !== "chart" ||
      relocation ||
      intents.length)
  ) {
    issues.push({
      level: "error",
      code: "native-chart-resize-intent-invalid",
      message: "Resize must identify one original main-story chart.",
    });
  }
  const dataTarget =
    data &&
    before.objects.find(
      (o) =>
        o.ownerPath === data.original.ownerPath &&
        o.ordinal === data.original.ordinal &&
        o.signature === data.original.signature,
    );
  if (
    data &&
    (!dataTarget ||
      dataTarget.kind !== "chart" ||
      dataTarget.ownerPath !== source.mainDocumentPart ||
      dataTarget.issues.length ||
      !dataTarget.partPaths.includes(data.chartPath) ||
      (data.workbookPath !== undefined &&
        !dataTarget.partPaths.includes(data.workbookPath)) ||
      resize ||
      relocation ||
      intents.length)
  ) {
    issues.push({
      level: "error",
      code: "native-chart-data-intent-invalid",
      message: "Chart data edit must identify one original main-story chart.",
    });
  }
  const dataAuthorized = Boolean(data && dataTarget);
  const dataPathAuthorized = (path: string): boolean =>
    dataAuthorized &&
    dataTarget !== undefined &&
    data !== undefined &&
    (path === data.chartPath ||
      (data.workbookPath !== undefined && path === data.workbookPath));
  const used = new Set<number>();
  for (const prior of before.objects) {
    const object =
      relocation && prior === original
        ? relocation.expected
        : resize && prior === resized
          ? resize.expected
          : prior;
    // Authorized removals must actually disappear. The unmatched-output
    // check below rejects resurrection as well as duplicates and relocation.
    if (deleted.has(prior)) continue;
    const index = after.objects.findIndex(
      (other, i) =>
        !used.has(i) &&
        other.ownerPath === object.ownerPath &&
        other.kind === object.kind &&
        other.signature === object.signature &&
        (!resize || prior !== resized || other.ordinal === object.ordinal),
    );
    if (index < 0) {
      issues.push({
        level: "error",
        code: "opaque-object-changed-or-missing",
        partPath: object.ownerPath,
        message:
          "Original " +
          object.kind +
          " object #" +
          object.ordinal +
          " was changed or removed.",
      });
      continue;
    }
    used.add(index);
    const other = after.objects[index]!;
    if (
      JSON.stringify(object.edges) !== JSON.stringify(other.edges) ||
      JSON.stringify(object.partPaths) !== JSON.stringify(other.partPaths)
    ) {
      issues.push({
        level: "error",
        code: "opaque-relationship-closure-changed",
        partPath: object.ownerPath,
        message: "Opaque object relationships changed.",
      });
      continue;
    }
    for (const path of object.partPaths) {
      const a = source.parts[path],
        b = output.parts[path];
      if (
        !a ||
        !b ||
        a.kind !== b.kind ||
        a.contentType !== b.contentType ||
        a.encoding !== b.encoding ||
        (a.data !== b.data &&
          !(prior === dataTarget && dataPathAuthorized(path)))
      ) {
        issues.push({
          level: "error",
          code: "opaque-target-content-changed",
          partPath: path,
          message: "Opaque object dependency content or type changed.",
        });
      }
    }
  }
  // Only compare authored additions to the actual canonical rebuild, not to
  // caller-supplied raw XML or relationship names in the final package.
  for (const expected of authoredDiagrams?.objects ?? []) {
    const match = after.objects.findIndex(
      (object, index) =>
        !used.has(index) &&
        object.kind === "diagram" &&
        object.ownerPath === expected.ownerPath &&
        object.signature === expected.signature &&
        JSON.stringify(object.edges) === JSON.stringify(expected.edges) &&
        JSON.stringify(object.partPaths) ===
          JSON.stringify(expected.partPaths) &&
        expected.partPaths.every((path) => {
          const a = authoredDiagrams?.package.parts[path];
          const b = output.parts[path];
          return (
            !Object.hasOwn(source.parts, path) &&
            a &&
            b &&
            a.kind === b.kind &&
            a.contentType === b.contentType &&
            a.encoding === b.encoding &&
            a.data === b.data
          );
        }),
    );
    if (match < 0) {
      issues.push({
        level: "error",
        code: "authored-diagram-changed-or-missing",
        partPath: expected.ownerPath,
        message:
          "Authored diagram or its generated dependency changed during source overlay.",
      });
    } else used.add(match);
  }
  after.objects.forEach((object, index) => {
    if (!used.has(index))
      issues.push({
        level: "error",
        code: "opaque-object-introduced",
        partPath: object.ownerPath,
        message:
          "An opaque object was introduced, copied or relocated without a proven source relationship mapping.",
      });
  });
  return issues;
}

export class OpaqueObjectPreservationError extends Error {
  constructor(public readonly diagnostics: EditorDocxDiagnostic[]) {
    super(
      "DOCX export blocked: opaque object preservation could not be established (" +
        diagnostics.length +
        " diagnostics).",
    );
    this.name = "OpaqueObjectPreservationError";
  }
}
