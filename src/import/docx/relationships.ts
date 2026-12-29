import { resolveOpcRelationshipTarget } from "@/ooxml/opc/packageXml.js";
import JSZip from "jszip";
import { DOMParser, type Element as XmlElement } from "@xmldom/xmldom";

/** Parsed OPC relationship details discarded by the legacy `Map<id, target>` view. */
export interface RelationshipMetadata {
  id: string;
  /** Full relationship type URI (`Type` attribute). */
  type: string;
  /** Raw target as written in the `.rels` part. */
  target: string;
  /** True for `TargetMode="External"` relationships. */
  external: boolean;
  /**
   * Package path for internal relationships (relative to the package root,
   * without a leading slash), or the raw target for external relationships.
   */
  resolvedTarget: string;
}

const relationshipMetadataByMap = new WeakMap<
  Map<string, string>,
  Map<string, RelationshipMetadata>
>();

export function getRelationshipMetadata(
  relsMap: Map<string, string>,
  id: string | null | undefined,
): RelationshipMetadata | undefined {
  if (!id) return undefined;
  return relationshipMetadataByMap.get(relsMap)?.get(id);
}

export function getRelationshipsMetadata(
  relsMap: Map<string, string>,
): ReadonlyMap<string, RelationshipMetadata> {
  return relationshipMetadataByMap.get(relsMap) ?? new Map();
}

/**
 * Matches a relationship type by full URI or by the same tail after the final
 * slash, so transitional and strict hyperlink URIs both match (WordCraft
 * `rel_is`).
 */
export function isRelationshipType(type: string, full: string): boolean {
  if (type === full) return true;
  const tail = (value: string): string => {
    const index = value.lastIndexOf("/");
    return index >= 0 ? value.slice(index + 1) : value;
  };
  return tail(type) === tail(full);
}

export const HYPERLINK_RELATIONSHIP_TYPE =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink";

export function parseRelationshipsXml(
  xml: string | null | undefined,
  owner = "word/document.xml",
): Map<string, string> {
  const relsMap = new Map<string, string>();
  const metadata = new Map<string, RelationshipMetadata>();
  relationshipMetadataByMap.set(relsMap, metadata);
  if (!xml) {
    return relsMap;
  }

  const relsDoc = new DOMParser().parseFromString(xml, "application/xml");
  const relNodes = relsDoc.documentElement?.childNodes;
  if (!relNodes) return relsMap;
  for (let index = 0; index < relNodes.length; index += 1) {
    const node = relNodes[index];
    if (node?.nodeType !== 1) continue;
    const rel = node as XmlElement;
    if (rel.localName !== "Relationship") continue;
    const type = rel.getAttribute("Type") ?? "";
    const external = rel.getAttribute("TargetMode") === "External";
    if (external && type.endsWith("/aFChunk")) continue;
    const id = rel.getAttribute("Id");
    const target = rel.getAttribute("Target");
    if (!id || !target) continue;
    if (!metadata.has(id)) {
      const resolvedTarget = external
        ? target
        : (resolveOpcRelationshipTarget(owner, target) ?? target);
      metadata.set(id, { id, type, target, external, resolvedTarget });
    }
    if (type.endsWith("/aFChunk")) {
      if (/^[a-z][a-z0-9+.-]*:|^\/\//i.test(target)) continue;
      const path = resolveOpcRelationshipTarget(owner, target);
      if (path) relsMap.set(id, "/" + path);
    } else {
      relsMap.set(id, target);
    }
  }
  return relsMap;
}

export async function loadPartRelationships(
  zip: JSZip,
  partPath: string,
): Promise<Map<string, string>> {
  const slashIndex = partPath.lastIndexOf("/");
  const directory = slashIndex >= 0 ? partPath.slice(0, slashIndex) : "";
  const fileName = slashIndex >= 0 ? partPath.slice(slashIndex + 1) : partPath;
  const relsPath = directory
    ? `${directory}/_rels/${fileName}.rels`
    : `_rels/${fileName}.rels`;
  return parseRelationshipsXml(
    await zip.file(relsPath)?.async("string"),
    partPath,
  );
}
