import { prepareAlternativeChunks } from "./opc/alternativeChunks.js";
import { validateSourceSmartArtTextIntent } from "@/core/commands/nativeSmartArtSourceText.js";
import { projectSourceSmartArtTextPlan } from "@/ooxml/word/nativeSmartArtTextEdit.js";
import { applySourceSmartArtText } from "./opc/applySourceSmartArtText.js";
import {
  auditOpaqueObjectPreservation,
  inspectDocxOpaqueObjects,
  OpaqueObjectPreservationError,
} from "@/ooxml/word/opaqueObjects.js";
import { planOpaqueStoryRelocation } from "@/ooxml/word/opaqueStoryRelocation.js";
import {
  applyOpaqueStoryRelocation,
  expectedOpaqueRelocation,
} from "./opc/applyOpaqueStoryRelocation.js";
import {
  planOpaqueDependencyPruning,
  applyOpaqueDependencyPruning,
} from "./opc/opaqueDependencyPruning.js";
import { encryptPackage } from "@/ooxml/opc/encryptedPackage.js";
import {
  applyNativeChartResize,
  expectedNativeChartResize,
  validateNativeChartResizeIntent,
} from "./opc/applyNativeChartResize.js";
import {
  applyNativeChartAnchor,
  expectedNativeChartAnchor,
  validateNativeChartAnchorIntent,
} from "./opc/applyNativeChartAnchor.js";
import {
  applyNativeChartData,
  expectedNativeChartData,
  validateNativeChartDataIntent,
} from "./opc/applyNativeChartData.js";
import { applyPackageCoreTimestamps } from "@/ooxml/opc/coreProperties.js";
import {
  getDocumentParagraphs,
  type EditorDocument,
  type EditorDocxSourcePackage,
} from "@/core/model.js";
import {
  exportEditorDocumentToDocx,
  exportEditorDocumentToDocxBlob,
  rebuildDocxForSourceOverlay,
} from "./exportEditorDocumentToDocx.js";
import { patchRebuiltDocxPreservingSource } from "./opc/sourceBackedDocxPatcher.js";
import { synchronizeBoundContentControls } from "./synchronizeBoundContentControls.js";
import { applyDocxPrivacyRedaction } from "./privacyRedaction.js";

function cloneSourcePackage(
  sourcePackage: EditorDocxSourcePackage,
): EditorDocxSourcePackage {
  return {
    ...sourcePackage,
    contentTypes: {
      defaults: { ...sourcePackage.contentTypes.defaults },
      overrides: { ...sourcePackage.contentTypes.overrides },
    },
    rootRelationships: sourcePackage.rootRelationships.map((relationship) => ({
      ...relationship,
    })),
    parts: Object.fromEntries(
      Object.entries(sourcePackage.parts).map(([path, part]) => [
        path,
        {
          ...part,
          ...(part.relationships
            ? {
                relationships: part.relationships.map((relationship) => ({
                  ...relationship,
                })),
              }
            : {}),
        },
      ]),
    ),
    ...(sourcePackage.diagnostics
      ? {
          diagnostics: sourcePackage.diagnostics.map((diagnostic) => ({
            ...diagnostic,
          })),
        }
      : {}),
    ...(sourcePackage.rebuiltPartHashes
      ? { rebuiltPartHashes: { ...sourcePackage.rebuiltPartHashes } }
      : {}),
  };
}

async function finalizePreservedOutput(
  buffer: ArrayBuffer,
  document: EditorDocument,
): Promise<ArrayBuffer> {
  return applyDocxPrivacyRedaction(
    await applyPackageCoreTimestamps(buffer, document),
    document,
  );
}

export interface DocxSourcePreservationOptions {
  /** Request an audit even if the fresh source scan finds no opaque objects. */
  requireOpaquePreservation?: boolean;
  /** Default true. Prune only proven exclusive dependencies of explicit deletions. */
  pruneDeletedOpaqueDependencies?: boolean;
  /** Optional password used to encrypt the exported package (password-to-open). */
  password?: string;
}

export async function exportEditorDocumentToDocxPreservingSource(
  document: EditorDocument,
  options: DocxSourcePreservationOptions = {},
): Promise<ArrayBuffer> {
  if (!document.sourcePackage) {
    if (
      document.nativeChartResizeIntent ||
      document.nativeChartAnchorIntent ||
      document.nativeChartDataIntent
    )
      throw Error("Chart mutation source missing");
    if (document.nativeSmartArtTextIntent)
      throw Error("SmartArt mutation source missing");
    return exportEditorDocumentToDocx(document);
  }

  // Old stored documents may predate the inventory or carry stale metadata.
  // Recompute it from the captured part data before making any export decision.
  const source = cloneSourcePackage(document.sourcePackage);
  const inspected = inspectDocxOpaqueObjects(source);
  const errors = inspected.diagnostics.filter((d) => d.level === "error");
  if (errors.length) throw new OpaqueObjectPreservationError(errors);
  source.opaqueObjects = inspected.objects;
  const resize = validateNativeChartResizeIntent(document, source);
  const anchor = validateNativeChartAnchorIntent(document, source);
  const data = validateNativeChartDataIntent(document, source);
  const smartArtText = validateSourceSmartArtTextIntent(document, source);
  const exportDocument: EditorDocument = { ...document, sourcePackage: source };
  synchronizeBoundContentControls(exportDocument);

  const hasOpaqueObjects = inspected.objects.length > 0;
  const hasAuthoredSmartArt = getDocumentParagraphs(exportDocument).some(
    (paragraph) => paragraph.runs.some((run) => run.kind === "nativeSmartArt"),
  );
  const relocation = document.opaqueRelocationIntent;
  const plan = relocation
    ? planOpaqueStoryRelocation(source, relocation, relocation.destinationOwner)
    : undefined;
  const { projection, expandedIds } = prepareAlternativeChunks(
    exportDocument,
    source,
  );
  const rebuilt = await rebuildDocxForSourceOverlay(projection, source);
  let output = await patchRebuiltDocxPreservingSource(
    exportDocument,
    rebuilt,
    expandedIds,
  );
  if (plan) {
    if (document.opaqueDeletionIntents?.length)
      throw new Error("Cannot combine opaque deletion and relocation");
    output = await applyOpaqueStoryRelocation(output, plan);
  }
  if (
    hasOpaqueObjects ||
    hasAuthoredSmartArt ||
    options.requireOpaquePreservation ||
    plan ||
    resize ||
    anchor ||
    data ||
    smartArtText ||
    document.opaqueDeletionIntents?.length
  ) {
    const { captureDocxSourcePackage } =
      await import("@/import/docx/opc/sourcePackage.js");
    // The rebuild can contain unchanged opaque source fragments, but only
    // newly generated diagrams have four or five fresh, fully resolved dependencies.
    const rebuiltPackage = await captureDocxSourcePackage(rebuilt);
    const authoredDiagrams = {
      package: rebuiltPackage,
      objects: (rebuiltPackage.opaqueObjects ?? []).filter(
        (object) =>
          object.kind === "diagram" &&
          object.issues.length === 0 &&
          object.relationshipIds.length === 4 &&
          (object.partPaths.length === 4 || object.partPaths.length === 5) &&
          object.partPaths.every(
            (path) =>
              /^word\/diagrams\/(data|layout|style|colors|drawing)\d+\.xml$/.test(
                path,
              ) && !Object.hasOwn(source.parts, path),
          ),
      ),
    };
    let outputPackage = await captureDocxSourcePackage(output);
    if (resize) {
      output = await applyNativeChartResize(
        output,
        source,
        outputPackage,
        resize,
      );
      outputPackage = await captureDocxSourcePackage(output);
    }
    if (anchor) {
      output = await applyNativeChartAnchor(
        output,
        source,
        outputPackage,
        anchor,
      );
      outputPackage = await captureDocxSourcePackage(output);
    }
    if (data) {
      output = await applyNativeChartData(output, source, outputPackage, data);
      outputPackage = await captureDocxSourcePackage(output);
    }
    let expectedSource = source;
    if (smartArtText) {
      const unmodified = auditOpaqueObjectPreservation(
        source,
        outputPackage,
        [],
        undefined,
        undefined,
        undefined,
        authoredDiagrams,
      );
      if (unmodified.length)
        throw new OpaqueObjectPreservationError(unmodified);
      output = await applySourceSmartArtText(
        output,
        source,
        outputPackage,
        smartArtText,
      );
      expectedSource = projectSourceSmartArtTextPlan(source, smartArtText);
      outputPackage = await captureDocxSourcePackage(output);
    }
    const diagnostics = auditOpaqueObjectPreservation(
      expectedSource,
      outputPackage,
      document.opaqueDeletionIntents,
      plan ? expectedOpaqueRelocation(source, plan) : undefined,
      resize
        ? expectedNativeChartResize(source, resize)
        : anchor
          ? expectedNativeChartAnchor(source, anchor)
          : undefined,
      data ? expectedNativeChartData(data) : undefined,
      authoredDiagrams,
    );
    if (diagnostics.length)
      throw new OpaqueObjectPreservationError(diagnostics);
    const intents = document.opaqueDeletionIntents ?? [];
    if (intents.length && options.pruneDeletedOpaqueDependencies !== false) {
      const plan = planOpaqueDependencyPruning(source, outputPackage, intents);
      if (plan.removeEdges.length || plan.removeParts.length) {
        const pruned = await applyOpaqueDependencyPruning(output, plan);
        const afterPruning = await captureDocxSourcePackage(pruned);
        const finalDiagnostics = auditOpaqueObjectPreservation(
          source,
          afterPruning,
          intents,
          undefined,
          undefined,
          undefined,
          authoredDiagrams,
        );
        if (finalDiagnostics.length)
          throw new OpaqueObjectPreservationError(finalDiagnostics);
        return applyExportPassword(
          await finalizePreservedOutput(pruned, document),
          options.password,
        );
      }
    }
  }
  return applyExportPassword(
    await finalizePreservedOutput(output, document),
    options.password,
  );
}

/** Encrypts the exported package when a password is supplied. */
async function applyExportPassword(
  buffer: ArrayBuffer,
  password?: string,
): Promise<ArrayBuffer> {
  if (!password) return buffer;
  return encryptPackage(buffer, password);
}

export async function exportEditorDocumentToDocxBlobPreservingSource(
  document: EditorDocument,
  options: DocxSourcePreservationOptions = {},
): Promise<Blob> {
  if (!document.sourcePackage) {
    if (
      document.nativeChartResizeIntent ||
      document.nativeChartAnchorIntent ||
      document.nativeChartDataIntent
    )
      throw Error("Chart mutation source missing");
    if (document.nativeSmartArtTextIntent)
      throw Error("SmartArt mutation source missing");
    return exportEditorDocumentToDocxBlob(document, options.password);
  }
  const buffer = await exportEditorDocumentToDocxPreservingSource(
    document,
    options,
  );
  return new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
}
