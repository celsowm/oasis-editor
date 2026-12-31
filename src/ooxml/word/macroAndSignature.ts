import type { EditorDocxSourcePackage } from "@/core/model.js";

export type EditorDocxPackageFlavor = "docx" | "docm" | "dotx" | "dotm";

export interface EditorDocxMacroInspection {
  flavor: EditorDocxPackageFlavor;
  macroEnabled: boolean;
  vbaProjectPaths: string[];
  vbaSignaturePaths: string[];
  documentSignaturePaths: string[];
}

const MAIN_CONTENT_TYPES: Record<string, EditorDocxPackageFlavor> = {
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml":
    "docx",
  "application/vnd.ms-word.document.macroEnabled.main+xml": "docm",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.template.main+xml":
    "dotx",
  "application/vnd.ms-word.template.macroEnabledTemplate.main+xml": "dotm",
};

export function packageFlavorFromMainContentType(
  contentType: string | undefined,
): EditorDocxPackageFlavor | undefined {
  return contentType ? MAIN_CONTENT_TYPES[contentType] : undefined;
}

export function mainContentTypeForFlavor(
  flavor: EditorDocxPackageFlavor,
): string {
  switch (flavor) {
    case "docm":
      return "application/vnd.ms-word.document.macroEnabled.main+xml";
    case "dotx":
      return "application/vnd.openxmlformats-officedocument.wordprocessingml.template.main+xml";
    case "dotm":
      return "application/vnd.ms-word.template.macroEnabledTemplate.main+xml";
    default:
      return "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml";
  }
}

function contentTypeOf(
  sourcePackage: EditorDocxSourcePackage,
  path: string,
): string | undefined {
  return (
    sourcePackage.contentTypes.overrides[path] ??
    sourcePackage.parts[path]?.contentType
  );
}

/**
 * Inventories macro payloads and digital-signature parts without executing or
 * cryptographically validating them. Callers preserve the exact bytes through
 * source-backed export; edits do not silently claim a signature stays valid.
 */
export function inspectDocxMacroAndSignatures(
  sourcePackage: EditorDocxSourcePackage,
): EditorDocxMacroInspection {
  const flavor =
    packageFlavorFromMainContentType(
      contentTypeOf(sourcePackage, sourcePackage.mainDocumentPart),
    ) ?? "docx";
  const vbaProjectPaths: string[] = [];
  const vbaSignaturePaths: string[] = [];
  const documentSignaturePaths: string[] = [];
  const relationshipTypes = new Map<string, string[]>();
  const addRelationship = (type: string, path: string): void => {
    const list = relationshipTypes.get(path) ?? [];
    list.push(type);
    relationshipTypes.set(path, list);
  };
  for (const relationship of sourcePackage.rootRelationships) {
    addRelationship(relationship.type, relationship.resolvedTarget ?? "");
  }
  for (const part of Object.values(sourcePackage.parts)) {
    for (const relationship of part.relationships ?? []) {
      if (relationship.resolvedTarget) {
        addRelationship(relationship.type, relationship.resolvedTarget);
      }
    }
  }
  for (const path of Object.keys(sourcePackage.parts)) {
    const lower = path.toLowerCase();
    const contentType = contentTypeOf(sourcePackage, path) ?? "";
    const related = relationshipTypes.get(path) ?? [];
    if (
      contentType === "application/vnd.ms-office.vbaProject" ||
      lower.endsWith("/vbaproject.bin") ||
      related.some((type) => type.toLowerCase().endsWith("/vbaproject"))
    ) {
      vbaProjectPaths.push(path);
    } else if (
      contentType === "application/vnd.ms-office.vbaProjectSignature" ||
      lower.includes("vbaprojectsignature") ||
      related.some((type) =>
        type.toLowerCase().endsWith("/vbaprojectsignature"),
      )
    ) {
      vbaSignaturePaths.push(path);
    }
    if (
      lower.startsWith("_xmlsignatures/") ||
      contentType.startsWith(
        "application/vnd.openxmlformats-package.digital-signature",
      ) ||
      related.some((type) => type.toLowerCase().includes("/digital-signature/"))
    ) {
      documentSignaturePaths.push(path);
    }
  }
  vbaProjectPaths.sort();
  vbaSignaturePaths.sort();
  documentSignaturePaths.sort();
  return {
    flavor,
    macroEnabled:
      flavor === "docm" || flavor === "dotm" || vbaProjectPaths.length > 0,
    vbaProjectPaths,
    vbaSignaturePaths,
    documentSignaturePaths,
  };
}
