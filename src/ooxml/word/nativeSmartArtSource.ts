import { DOMParser, type Element as XmlElement } from "@xmldom/xmldom";
import type { EditorThemeData } from "@/core/model/types/document.js";
import type { EditorNativeSmartArtData } from "@/core/model/types/nativeSmartArt.js";
import type { EditorOpaqueRunData } from "@/core/model/types/nodes.js";
import type {
  EditorDocxOpaqueObject,
  EditorDocxSourcePackage,
  EditorOpcPart,
} from "@/core/model/types/docxSourcePackage.js";
import {
  DIAGRAM_NS,
  DIAGRAM_DRAWING_REL,
  DIAGRAM_DRAWING_NS,
  DIAGRAM_DRAWING_CONTENT,
  DRAWING_NS,
  serializeDiagramData,
} from "./smartArtDiagramData.js";
import {
  layoutDefinition,
  styleDefinition,
  colorDefinition,
} from "./smartArtDiagramDefinitions.js";
import { parseSmartArtData } from "./smartArtModel.js";
import { serializeSmartArtDrawingCache } from "./smartArtDrawingCache.js";
import {
  projectSmartArtCachedScene,
  projectSmartArtCacheTheme,
  type CachedSmartArtScene,
} from "./smartArtCachedScene.js";

const REL_NS =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const MIME = "application/vnd.openxmlformats-officedocument.drawingml.";
const references = [
  ["dm", "diagramData", "diagramData", "dataModel"],
  ["lo", "diagramLayout", "diagramLayout", "layoutDef"],
  ["qs", "diagramQuickStyle", "diagramStyle", "styleDef"],
  ["cs", "diagramColors", "diagramColors", "colorsDef"],
] as const;

function safeXml(xml: string): XmlElement {
  if (xml.length > 4_000_000 || /<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml))
    throw Error("unsafe-diagram-xml");
  const document = new DOMParser({
    onError: (): never => {
      throw Error("invalid-diagram-xml");
    },
  }).parseFromString(xml, "application/xml");
  if (!document.documentElement) throw Error("missing-diagram-root");
  return document.documentElement;
}

function ownedPart(
  source: EditorDocxSourcePackage,
  path: string,
): EditorOpcPart | undefined {
  return Object.hasOwn(source.parts, path) ? source.parts[path] : undefined;
}

/**
 * Project one imported inline diagram only if its owner-local required data
 * and layout relationships (and any present style/colors) are unambiguous. This is a read-only approximate visual view:
 * the source graph, layout, style and cached drawing bytes remain untouched.
 * Unsupported/ambiguous diagrams deliberately retain the opaque placeholder.
 */
interface ResolvedSmartArt {
  diagram: EditorNativeSmartArtData;
  object: EditorDocxOpaqueObject;
  parts: Map<string, EditorOpcPart>;
}

function resolveSource(
  source: EditorDocxSourcePackage | undefined,
  run: EditorOpaqueRunData,
): ResolvedSmartArt | undefined {
  if (
    !source ||
    run.objectKind !== "diagram" ||
    run.placement !== "inline" ||
    !Number.isFinite(run.width) ||
    !Number.isFinite(run.height) ||
    run.width <= 0 ||
    run.height <= 0
  )
    return undefined;
  const matches = (source.opaqueObjects ?? []).filter(
    (object) =>
      object.kind === "diagram" &&
      object.signature === run.signature &&
      object.fragmentXml === run.fragmentXml,
  );
  if (
    matches.length !== 1 ||
    matches[0]!.issues.some((issue) => issue.level === "error")
  )
    return undefined;
  const object = matches[0]!;
  try {
    const drawing = safeXml(object.fragmentXml);
    const refs = drawing.getElementsByTagNameNS(DIAGRAM_NS, "relIds");
    if (refs.length !== 1) return undefined;
    const reference = refs[0]!;
    const seen = new Set<string>();
    const parts = new Map<string, EditorOpcPart>();
    const roots = new Map<string, XmlElement>();
    for (const [attribute, type, mime, rootName] of references) {
      const id = reference.getAttributeNS(REL_NS, attribute);
      if (!id && (attribute === "qs" || attribute === "cs")) continue;
      if (!id || seen.has(id) || !object.relationshipIds.includes(id))
        return undefined;
      seen.add(id);
      const rels = (
        ownedPart(source, object.ownerPath)?.relationships ?? []
      ).filter((rel) => rel.id === id);
      if (rels.length !== 1) return undefined;
      const rel = rels[0]!;
      if (
        rel.type !== REL_NS + "/" + type ||
        rel.targetMode === "External" ||
        !rel.resolvedTarget ||
        !object.partPaths.includes(rel.resolvedTarget)
      )
        return undefined;
      const part = ownedPart(source, rel.resolvedTarget);
      if (
        !part ||
        part.kind !== "xml" ||
        part.encoding !== "utf8" ||
        part.contentType !== MIME + mime + "+xml"
      )
        return undefined;
      const root = safeXml(part.data);
      if (root.namespaceURI !== DIAGRAM_NS || root.localName !== rootName)
        return undefined;
      parts.set(attribute, part);
      roots.set(attribute, root);
    }
    // The actual data model must identify the document point; do not accept
    // the legacy pseudo-DiagramML reader as an imported OOXML projection.
    const dataRoot = roots.get("dm")!;
    const points = Array.from(
      dataRoot.getElementsByTagNameNS(DIAGRAM_NS, "pt"),
    );
    const documentPoints = points.filter(
      (point) => point.getAttribute("type") === "doc",
    );
    if (
      documentPoints.length !== 1 ||
      !documentPoints[0]!.getAttribute("modelId")
    )
      return undefined;
    const properties = documentPoints[0]!.getElementsByTagNameNS(
      DIAGRAM_NS,
      "prSet",
    )[0];
    // If a layout identifier is provided, it may not disagree with the
    // actual related layout definition.
    const layoutId = properties?.getAttribute("loTypeId");
    const actualId = roots.get("lo")!.getAttribute("uniqueId");
    if (layoutId && actualId && layoutId !== actualId) return undefined;
    const model = parseSmartArtData(parts.get("dm")!.data);
    if (!model) return undefined;
    return {
      diagram: { model, width: run.width, height: run.height },
      object,
      parts,
    };
  } catch {
    return undefined;
  }
}

export function resolveNativeSmartArtRun(
  source: EditorDocxSourcePackage | undefined,
  run: EditorOpaqueRunData,
): EditorNativeSmartArtData | undefined {
  const diagram = resolveSource(source, run)?.diagram;
  return diagram?.model.layout === "unknown" ? undefined : diagram;
}

function relatedXml(
  source: EditorDocxSourcePackage,
  owner: string,
  type: string,
  mime: string,
): XmlElement | undefined {
  const rels = (ownedPart(source, owner)?.relationships ?? []).filter(
    (r) => r.type === REL_NS + "/" + type,
  );
  if (!rels.length) return undefined;
  if (
    rels.length !== 1 ||
    rels[0]?.targetMode === "External" ||
    !rels[0]?.resolvedTarget
  )
    throw Error("Ambiguous document resource");
  const part = ownedPart(source, rels[0].resolvedTarget);
  if (
    !part ||
    part.kind !== "xml" ||
    part.encoding !== "utf8" ||
    part.contentType !== mime
  )
    throw Error("Invalid document resource");
  return safeXml(part.data);
}

/** The persisted drawing is a visual witness, never an editable source
 * projection. Verify the extension's owner-local relationship and closure
 * before interpreting any geometry or style. An unsupported drawing falls back
 * atomically to the existing logical preview (or opaque placeholder). */
export function resolveSmartArtCachedScene(
  source: EditorDocxSourcePackage | undefined,
  run: EditorOpaqueRunData,
  themeOverride?: EditorThemeData,
): CachedSmartArtScene | undefined {
  const resolved = resolveSource(source, run);
  if (!source || !resolved) return undefined;
  const { object, parts } = resolved;
  try {
    const edges = object.edges.filter(
      (edge) => edge.type === DIAGRAM_DRAWING_REL,
    );
    if (edges.length !== 1) return undefined;
    const edge = edges[0]!;
    const data = parts.get("dm")!;
    if (
      edge.targetMode !== "Internal" ||
      !edge.resolvedTarget ||
      ![object.ownerPath, data.path].includes(edge.ownerPath) ||
      !object.partPaths.includes(edge.resolvedTarget)
    )
      return undefined;
    const rels = (
      ownedPart(source, edge.ownerPath)?.relationships ?? []
    ).filter((r) => r.id === edge.relationshipId);
    if (
      rels.length !== 1 ||
      rels[0]!.type !== DIAGRAM_DRAWING_REL ||
      rels[0]!.targetMode === "External" ||
      rels[0]!.resolvedTarget !== edge.resolvedTarget
    )
      return undefined;
    const root = safeXml(data.data);
    const extensions = root.getElementsByTagNameNS(
      DIAGRAM_DRAWING_NS,
      "dataModelExt",
    );
    if (
      extensions.length !== 1 ||
      extensions[0]!.getAttribute("relId") !== edge.relationshipId
    )
      return undefined;
    const extension = extensions[0]!;
    const parent = extension.parentNode as XmlElement | null;
    const list = parent?.parentNode as XmlElement | null;
    if (
      parent?.namespaceURI !== DRAWING_NS ||
      parent.localName !== "ext" ||
      parent.getAttribute("uri") !== DIAGRAM_DRAWING_NS ||
      list?.namespaceURI !== DIAGRAM_NS ||
      list.localName !== "extLst" ||
      list.parentNode !== root ||
      (extension.getAttribute("minVer") &&
        extension.getAttribute("minVer") !== DIAGRAM_NS)
    )
      return undefined;
    const drawing = ownedPart(source, edge.resolvedTarget);
    if (
      !drawing ||
      drawing.kind !== "xml" ||
      drawing.encoding !== "utf8" ||
      drawing.contentType !== DIAGRAM_DRAWING_CONTENT ||
      drawing.relationships?.length
    )
      return undefined;
    const theme = projectSmartArtCacheTheme(
      relatedXml(
        source,
        source.mainDocumentPart,
        "theme",
        "application/vnd.openxmlformats-officedocument.theme+xml",
      ),
    );
    if (themeOverride?.colors)
      Object.assign(theme.colors, themeOverride.colors);
    theme.major =
      themeOverride?.fonts?.major?.majorHAnsi ??
      themeOverride?.fonts?.major?.latin ??
      theme.major;
    theme.minor =
      themeOverride?.fonts?.minor?.minorHAnsi ??
      themeOverride?.fonts?.minor?.latin ??
      theme.minor;
    // Word settings may remap logical theme tokens. Keep direct lt/dk slots
    // concrete and map accent/alias slots through the actual related settings.
    const settings = relatedXml(
      source,
      source.mainDocumentPart,
      "settings",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml",
    );
    const map = settings?.getElementsByTagNameNS(WORD, "clrSchemeMapping");
    if (map && map.length > 1) return undefined;
    if (map?.length === 1) {
      const aliases: Record<string, string> = {
        light1: "lt1",
        dark1: "dk1",
        light2: "lt2",
        dark2: "dk2",
        hyperlink: "hlink",
        followedHyperlink: "folHlink",
      };
      const original = { ...theme.colors };
      for (const [from, to] of Object.entries({
        bg1: "bg1",
        tx1: "t1",
        bg2: "bg2",
        tx2: "t2",
        accent1: "accent1",
        accent2: "accent2",
        accent3: "accent3",
        accent4: "accent4",
        accent5: "accent5",
        accent6: "accent6",
        hlink: "hyperlink",
        folHlink: "followedHyperlink",
      })) {
        const key = map[0]!.getAttributeNS(WORD, to);
        if (key) theme.colors[from] = original[aliases[key] ?? key] ?? "";
      }
    }
    return projectSmartArtCachedScene(
      safeXml(drawing.data),
      root,
      run.width,
      run.height,
      theme,
      object.geometry?.widthEmu,
      object.geometry?.heightEmu,
    );
  } catch {
    return undefined;
  }
}

const WORD = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const WP =
  "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";

function simpleElement(
  element: XmlElement,
  namespace: string,
  name: string,
  attributes: Readonly<Record<string, string>>,
  children: readonly string[],
): boolean {
  if (element.namespaceURI !== namespace || element.localName !== name)
    return false;
  const actual = Array.from(element.attributes).filter(
    (a) => a.namespaceURI !== "http://www.w3.org/2000/xmlns/",
  );
  if (
    actual.length !== Object.keys(attributes).length ||
    !actual.every((a) => attributes[a.name] === a.value)
  )
    return false;
  const nodes = Array.from(element.childNodes);
  return (
    nodes.length === children.length &&
    nodes.every(
      (node, i) =>
        node.nodeType === 1 && (node as XmlElement).localName === children[i],
    )
  );
}

/** Only the exact Oasis-authored, default inline format can be promoted to
 * an editable run. Word-resaved/foreign definitions remain source-backed;
 * dropping their formatting, caches, metadata or custom geometry is unsafe. */
export function resolveConvertibleSmartArt(
  source: EditorDocxSourcePackage | undefined,
  run: EditorOpaqueRunData,
):
  | { diagram: EditorNativeSmartArtData; object: EditorDocxOpaqueObject }
  | undefined {
  const resolved = resolveSource(source, run);
  if (
    !resolved ||
    !source ||
    resolved.diagram.model.layout === "unknown" ||
    resolved.object.ownerPath !== source.mainDocumentPart ||
    resolved.object.issues.length !== 0 ||
    resolved.object.relationshipIds.length !== 4 ||
    ![4, 5].includes(resolved.object.partPaths.length)
  )
    return undefined;
  const { diagram, object, parts } = resolved;
  try {
    let dataXml = serializeDiagramData(diagram.model);
    if (object.partPaths.length === 5) {
      const edges = object.edges.filter(
        (edge) => edge.type === DIAGRAM_DRAWING_REL,
      );
      if (edges.length !== 1) return undefined;
      const edge = edges[0]!;
      if (
        edge.ownerPath !== object.ownerPath ||
        edge.targetMode !== "Internal" ||
        !edge.resolvedTarget
      )
        return undefined;
      const drawingPart = ownedPart(source, edge.resolvedTarget);
      if (
        !drawingPart ||
        drawingPart.contentType !== DIAGRAM_DRAWING_CONTENT ||
        drawingPart.kind !== "xml" ||
        drawingPart.relationships?.length
      )
        return undefined;
      const generated = serializeSmartArtDrawingCache(
        diagram.model,
        diagram.width,
        diagram.height,
        edge.relationshipId,
      );
      if (drawingPart.data !== generated.drawing) return undefined;
      dataXml = generated.data;
    }
    if (
      parts.get("dm")?.data !== dataXml ||
      parts.get("lo")?.data !== layoutDefinition(diagram.model.layout) ||
      parts.get("qs")?.data !== styleDefinition() ||
      parts.get("cs")?.data !== colorDefinition(diagram.model.palette) ||
      Array.from(parts.values()).some((part) => part.relationships?.length)
    )
      return undefined;
    const drawing = safeXml(object.fragmentXml);
    if (!simpleElement(drawing, WORD, "drawing", {}, ["inline"]))
      return undefined;
    const inline = drawing.firstChild as XmlElement;
    if (
      !simpleElement(
        inline,
        WP,
        "inline",
        { distT: "0", distB: "0", distL: "0", distR: "0" },
        ["extent", "effectExtent", "docPr", "graphic"],
      )
    )
      return undefined;
    const [extent, effect, docPr, graphic] = Array.from(
      inline.childNodes,
    ) as XmlElement[];
    if (
      !simpleElement(
        extent!,
        WP,
        "extent",
        {
          cx: String(Math.round(diagram.width * 9525)),
          cy: String(Math.round(diagram.height * 9525)),
        },
        [],
      ) ||
      !simpleElement(
        effect!,
        WP,
        "effectExtent",
        { l: "0", t: "0", r: "0", b: "0" },
        [],
      ) ||
      !simpleElement(
        docPr!,
        WP,
        "docPr",
        { id: docPr!.getAttribute("id") ?? "", name: "SmartArt" },
        [],
      ) ||
      !simpleElement(graphic!, DRAWING_NS, "graphic", {}, ["graphicData"])
    )
      return undefined;
    const data = graphic!.firstChild as XmlElement;
    if (
      !simpleElement(data, DRAWING_NS, "graphicData", { uri: DIAGRAM_NS }, [
        "relIds",
      ])
    )
      return undefined;
    const ref = data.firstChild as XmlElement;
    if (
      ref.namespaceURI !== DIAGRAM_NS ||
      ref.localName !== "relIds" ||
      ref.childNodes.length ||
      Array.from(ref.attributes).filter(
        (a) => a.namespaceURI !== "http://www.w3.org/2000/xmlns/",
      ).length !== 4
    )
      return undefined;
    return { diagram, object };
  } catch {
    return undefined;
  }
}
