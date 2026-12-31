import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { parseSettings } from "@/import/docx/settings.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { attachDocxSourcePackage } from "@/import/docx/opc/sourcePackage.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import { createEditorStateFromTexts } from "@/core/editorState.js";
import { setDocumentZoomPercent } from "@/core/commands/documentZoom.js";
import {
  ZOOM_DEFAULT,
  parseZoomFitMode,
  parseZoomPercent,
  resolveDocumentZoomPercent,
} from "@/core/zoom.js";

const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

function settingsXml(inner: string): string {
  return `<w:settings xmlns:w="${word}">${inner}</w:settings>`;
}

async function buildDocx(settings: string): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>
</Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdSettings" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>
</Relationships>`,
  );
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="${word}">
  <w:body>
    <w:p><w:r><w:t>Zoom body</w:t></w:r></w:p>
    <w:sectPr/>
  </w:body>
</w:document>`,
  );
  zip.file("word/settings.xml", settings);
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("DOCX saved zoom preference", () => {
  it("parses w:zoom percentages, out-of-range values and fit modes", () => {
    expect(parseSettings(settingsXml('<w:zoom w:percent="125"/>')).zoomPercent).toBe(
      125,
    );
    expect(parseSettings(settingsXml('<w:zoom w:percent="75%"/>')).zoomPercent).toBe(
      75,
    );
    expect(parseSettings(settingsXml('<w:zoom w:percent="25"/>')).zoomPercent).toBe(
      25,
    );
    expect(parseSettings(settingsXml('<w:zoom w:percent="500"/>')).zoomPercent).toBe(
      500,
    );
    expect(parseSettings(settingsXml('<w:zoom w:percent="not-a-number"/>')).zoomPercent).toBeUndefined();
    const fit = parseSettings(
      settingsXml('<w:zoom w:val="fullPage" w:percent="125"/>'),
    );
    expect(fit.zoomPercent).toBe(125);
    expect(fit.zoomFitMode).toBe("fullPage");
    expect(parseSettings(settingsXml('<w:zoom w:val="bestFit"/>')).zoomFitMode).toBe(
      "bestFit",
    );
    expect(parseZoomPercent("200")).toBe(200);
    expect(parseZoomPercent("201")).toBe(201);
    expect(parseZoomPercent("501")).toBeUndefined();
    expect(parseZoomFitMode("textFit")).toBe("textFit");
    expect(parseZoomFitMode("none")).toBeUndefined();
    expect(resolveDocumentZoomPercent(125)).toBe(125);
    expect(resolveDocumentZoomPercent(undefined)).toBe(ZOOM_DEFAULT);
    expect(resolveDocumentZoomPercent(500)).toBe(200);
    expect(resolveDocumentZoomPercent(25)).toBe(50);
  });

  it("imports the saved zoom and writes zoom changes back on export and reopen", async () => {
    const imported = await importDocxToEditorDocument(
      await buildDocx(settingsXml('<w:zoom w:percent="125"/>')),
    );
    expect(imported.settings?.zoomPercent).toBe(125);

    const state = createEditorStateFromTexts(["Zoom body"]);
    const zoomed = setDocumentZoomPercent(state, 140);
    expect(zoomed.document.settings?.zoomPercent).toBe(140);
    const clamped = setDocumentZoomPercent(state, 500);
    expect(clamped.document.settings?.zoomPercent).toBe(200);
    const reset = setDocumentZoomPercent(state, 60);
    expect(reset.document.settings?.zoomPercent).toBe(60);

    const exported = await exportEditorDocumentToDocx(zoomed.document);
    const zip = await JSZip.loadAsync(exported);
    const xml = await zip.file("word/settings.xml")?.async("string");
    expect(xml).toContain('<w:zoom w:percent="140"/>');
    const reopened = await importDocxToEditorDocument(exported);
    expect(reopened.settings?.zoomPercent).toBe(140);
  });

  it("updates a source-backed settings part with the changed zoom", async () => {
    const buffer = await buildDocx(
      settingsXml(
        '<w:zoom w:percent="125"/><w:defaultTabStop w:val="720"/><w:proofState w:spelling="clean" w:grammar="clean"/>',
      ),
    );
    const imported = await importDocxToEditorDocument(buffer);
    await attachDocxSourcePackage(imported, buffer);
    expect(imported.settings?.zoomPercent).toBe(125);

    imported.settings = {
      ...imported.settings,
      zoomPercent: 165,
    };
    const output = await exportEditorDocumentToDocxPreservingSource(imported);
    const zip = await JSZip.loadAsync(output);
    const xml = await zip.file("word/settings.xml")?.async("string");
    expect(xml).toContain('<w:zoom w:percent="165"/>');
    expect(xml).not.toContain('<w:zoom w:percent="125"/>');
    expect(xml).toContain("w:defaultTabStop");
    expect(xml).toContain("w:proofState");

    const reopened = await importDocxToEditorDocument(output);
    expect(reopened.settings?.zoomPercent).toBe(165);
  });

  it("keeps an unchanged source fit mode but drops it when zoom changes", async () => {
    const buffer = await buildDocx(
      settingsXml('<w:zoom w:val="fullPage" w:percent="125"/>'),
    );
    const imported = await importDocxToEditorDocument(buffer);
    await attachDocxSourcePackage(imported, buffer);

    const unchanged = await exportEditorDocumentToDocxPreservingSource(imported);
    const unchangedZip = await JSZip.loadAsync(unchanged);
    expect(
      await unchangedZip.file("word/settings.xml")?.async("string"),
    ).toMatch(/<w:zoom\b[^>]*w:val="fullPage"[^>]*w:percent="125"/);

    imported.settings = {
      ...imported.settings,
      zoomPercent: 160,
      zoomFitMode: undefined,
    };
    const changed = await exportEditorDocumentToDocxPreservingSource(imported);
    const changedZip = await JSZip.loadAsync(changed);
    const xml = await changedZip.file("word/settings.xml")?.async("string");
    expect(xml).toContain('<w:zoom w:percent="160"/>');
    expect(xml).not.toContain("fullPage");
  });

  it("preserves out-of-range source zoom while applying the clamped editor value", async () => {
    const buffer = await buildDocx(settingsXml('<w:zoom w:percent="400"/>'));
    const imported = await importDocxToEditorDocument(buffer);
    await attachDocxSourcePackage(imported, buffer);
    expect(imported.settings?.zoomPercent).toBe(400);
    expect(resolveDocumentZoomPercent(imported.settings?.zoomPercent)).toBe(200);

    const output = await exportEditorDocumentToDocxPreservingSource(imported);
    const zip = await JSZip.loadAsync(output);
    const xml = await zip.file("word/settings.xml")?.async("string");
    expect(xml).toContain('<w:zoom w:percent="400"/>');
  });

  it("round-trips fit modes through canonical and source-backed export", async () => {
    const buffer = await buildDocx(
      settingsXml('<w:zoom w:val="fullPage" w:percent="125"/>'),
    );
    const imported = await importDocxToEditorDocument(buffer);
    expect(imported.settings?.zoomFitMode).toBe("fullPage");

    const canonical = await exportEditorDocumentToDocx(imported);
    const canonicalZip = await JSZip.loadAsync(canonical);
    expect(
      await canonicalZip.file("word/settings.xml")?.async("string"),
    ).toContain('<w:zoom w:percent="125" w:val="fullPage"/>');
    const reopened = await importDocxToEditorDocument(canonical);
    expect(reopened.settings?.zoomFitMode).toBe("fullPage");
    expect(reopened.settings?.zoomPercent).toBe(125);
  });
});
