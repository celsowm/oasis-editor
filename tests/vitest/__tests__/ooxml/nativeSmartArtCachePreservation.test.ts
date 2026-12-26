import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import { insertNativeSmartArtAtSelection } from "@/core/commands/nativeSmartArt.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import {
  attachDocxSourcePackage,
  captureDocxSourcePackage,
} from "@/import/docx/opc/sourcePackage.js";
import { auditOpaqueObjectPreservation } from "@/ooxml/word/opaqueObjects.js";

const DSP = "http://schemas.microsoft.com/office/drawing/2008/diagram";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const REL =
  "http://schemas.microsoft.com/office/2007/relationships/diagramDrawing";
const TYPE = "application/vnd.ms-office.drawingml.diagramDrawing+xml";
const cachePath = "word/diagrams/drawing1.xml";
// A minimal independent schema-shaped persisted group; its contents should
// be preserved even though the logical preview doesn't evaluate the cache.
const cacheXml = `<dsp:drawing xmlns:dsp="${DSP}" xmlns:a="${A}"><dsp:spTree><dsp:nvGrpSpPr><a:cNvPr id="0" name="Cache"/><a:cNvGrpSpPr/></dsp:nvGrpSpPr><dsp:grpSpPr/></dsp:spTree></dsp:drawing>`;

async function cachedPackage(relationship = true) {
  const state = insertNativeSmartArtAtSelection(
    createEditorStateFromDocument(
      createEditorDocument([createEditorParagraph("Neighbor")]),
    ),
    { layout: "orgChart" },
  );
  const zip = await JSZip.loadAsync(
    await exportEditorDocumentToDocx(state.document),
  );
  const dataPath = "word/diagrams/data1.xml";
  const data = await zip.file(dataPath)!.async("string");
  zip.file(
    dataPath,
    data.replace(
      "</dgm:dataModel>",
      `<dgm:extLst><a:ext uri="${DSP}"><dsp:dataModelExt xmlns:dsp="${DSP}" relId="rIdDrawingCache" minVer="http://schemas.openxmlformats.org/drawingml/2006/diagram"/></a:ext></dgm:extLst></dgm:dataModel>`,
    ),
  );
  const relPath = "word/_rels/document.xml.rels";
  const rels = await zip.file(relPath)!.async("string");
  if (relationship)
    zip.file(
      relPath,
      rels.replace(
        "</Relationships>",
        `<Relationship Id="rIdDrawingCache" Type="${REL}" Target="diagrams/drawing1.xml"/></Relationships>`,
      ),
    );
  const types = await zip.file("[Content_Types].xml")!.async("string");
  zip.file(
    "[Content_Types].xml",
    types.replace(
      "</Types>",
      `<Override PartName="/${cachePath}" ContentType="${TYPE}"/></Types>`,
    ),
  );
  zip.file(cachePath, cacheXml);
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("SmartArt implicit drawing-cache relationship preservation", () => {
  it("includes the actual fifth part in the audited opaque closure", async () => {
    const buffer = await cachedPackage();
    const source = await captureDocxSourcePackage(buffer);
    const object = source.opaqueObjects?.find((o) => o.kind === "diagram");
    expect(object?.relationshipIds).toHaveLength(4);
    expect(object?.partPaths).toContain(cachePath);
    expect(object?.edges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          ownerPath: "word/document.xml",
          relationshipId: "rIdDrawingCache",
          resolvedTarget: cachePath,
        }),
      ]),
    );
    expect(object?.issues).toEqual([]);
    const imported = await attachDocxSourcePackage(
      await importDocxToEditorDocument(buffer),
      buffer,
    );
    const output = await JSZip.loadAsync(
      await exportEditorDocumentToDocxPreservingSource(imported),
    );
    expect(await output.file(cachePath)?.async("string")).toBe(cacheXml);
    const changed = structuredClone(source);
    changed.parts[cachePath]!.data = cacheXml.replace("Cache", "Changed cache");
    expect(auditOpaqueObjectPreservation(source, changed)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "opaque-target-content-changed",
          partPath: cachePath,
        }),
      ]),
    );
  });
  it("treats the absent optional cache as a warning rather than blocking export", async () => {
    const source = await captureDocxSourcePackage(await cachedPackage(false));
    expect(source.opaqueObjects?.[0]?.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "opaque-diagram-cache-absent",
          level: "warning",
        }),
      ]),
    );
  });
});
