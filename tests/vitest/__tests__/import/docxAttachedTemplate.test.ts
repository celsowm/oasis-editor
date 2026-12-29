import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { parseSettings } from "@/import/docx/settings.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { attachDocxSourcePackage } from "@/import/docx/opc/sourcePackage.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import { createEditorStateFromTexts } from "@/core/editorState.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PKG = "http://schemas.openxmlformats.org/package/2006/relationships";
const RT = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/";

function settingsXml(inner: string): string {
  return `<w:settings xmlns:w="${W}" xmlns:r="${R}">${inner}</w:settings>`;
}

async function buildDocx(options: {
  settings: string;
  settingsRels?: string;
}): Promise<ArrayBuffer> {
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
<Relationships xmlns="${PKG}">
  <Relationship Id="rId1" Type="${RT}officeDocument" Target="word/document.xml"/>
</Relationships>`,
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="${PKG}">
  <Relationship Id="rIdSettings" Type="${RT}settings" Target="settings.xml"/>
</Relationships>`,
  );
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="${W}"><w:body><w:p><w:r><w:t>Template body</w:t></w:r></w:p><w:sectPr/></w:body></w:document>`,
  );
  zip.file("word/settings.xml", options.settings);
  if (options.settingsRels) {
    zip.file("word/_rels/settings.xml.rels", options.settingsRels);
  }
  return zip.generateAsync({ type: "arraybuffer" });
}

async function partText(
  buffer: ArrayBuffer,
  path: string,
): Promise<string | undefined> {
  const zip = await JSZip.loadAsync(buffer);
  const entry = zip.file(path);
  return entry ? entry.async("string") : undefined;
}

function attachedTemplateRelTargets(relsXml: string | undefined): string[] {
  if (!relsXml) return [];
  const targets: string[] = [];
  const pattern = /<Relationship\b[^>]*>/g;
  for (const match of relsXml.matchAll(pattern)) {
    const tag = match[0];
    if (!tag.includes("/attachedTemplate")) continue;
    const target = /Target="([^"]*)"/.exec(tag)?.[1];
    if (target) targets.push(target);
  }
  return targets;
}

describe("DOCX attached template and linked styles settings", () => {
  it("parses attachedTemplate via the settings relationship and linkStyles on/off", () => {
    const rels = new Map([
      ["rIdTemplate", "file:///C:/Templates/Report & Co.dotx"],
    ]);
    const parsed = parseSettings(
      settingsXml(
        '<w:attachedTemplate r:id="rIdTemplate"/><w:linkStyles/>',
      ),
      rels,
    );
    expect(parsed.attachedTemplate).toBe(
      "file:///C:/Templates/Report & Co.dotx",
    );
    expect(parsed.linkStyles).toBe(true);

    expect(
      parseSettings(
        settingsXml('<w:linkStyles w:val="0"/>'),
      ).linkStyles,
    ).toBe(false);
    expect(
      parseSettings(
        settingsXml('<w:attachedTemplate w:id="rIdTemplate"/>'),
        rels,
      ).attachedTemplate,
    ).toBeUndefined();
    expect(parseSettings(settingsXml(""), rels).attachedTemplate).toBeUndefined();
    expect(parseSettings(settingsXml(""), rels).linkStyles).toBeUndefined();
  });

  it("round-trips attachedTemplate and linkStyles with a schema-ordered external relationship", async () => {
    const imported = await importDocxToEditorDocument(
      await buildDocx({
        settings: settingsXml(
          '<w:mirrorMargins/><w:attachedTemplate r:id="rIdTemplate"/><w:linkStyles/><w:trackRevisions/>',
        ),
        settingsRels: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="${PKG}">
  <Relationship Id="rIdTemplate" Type="${RT}attachedTemplate" Target="file:///C:/Templates/Report &amp; Co.dotx" TargetMode="External"/>
</Relationships>`,
      }),
    );
    expect(imported.settings?.attachedTemplate).toBe(
      "file:///C:/Templates/Report & Co.dotx",
    );
    expect(imported.settings?.linkStyles).toBe(true);

    const exported = await exportEditorDocumentToDocx(imported);
    const settings = await partText(exported, "word/settings.xml");
    expect(settings).toBeDefined();
    const mirror = settings!.indexOf("<w:mirrorMargins");
    const attached = settings!.indexOf("<w:attachedTemplate");
    const link = settings!.indexOf("<w:linkStyles");
    const track = settings!.indexOf("<w:trackRevisions");
    expect(mirror).toBeGreaterThanOrEqual(0);
    expect(attached).toBeGreaterThan(mirror);
    expect(link).toBeGreaterThan(attached);
    expect(track).toBeGreaterThan(link);
    expect(settings).toContain('r:id="rIdAttachedTemplate"');

    const rels = await partText(exported, "word/_rels/settings.xml.rels");
    expect(rels).toContain(`${RT}attachedTemplate`);
    expect(rels).toContain('TargetMode="External"');
    expect(rels).toContain("file:///C:/Templates/Report &amp; Co.dotx");

    const reopened = await importDocxToEditorDocument(exported);
    expect(reopened.settings?.attachedTemplate).toBe(
      "file:///C:/Templates/Report & Co.dotx",
    );
    expect(reopened.settings?.linkStyles).toBe(true);

    imported.settings = {
      ...imported.settings,
      attachedTemplate: "https://example.com/New & Co.dotx",
      linkStyles: false,
    };
    const changed = await exportEditorDocumentToDocx(imported);
    const changedSettings = await partText(changed, "word/settings.xml");
    expect(changedSettings).toContain("<w:attachedTemplate");
    expect(changedSettings).not.toContain("<w:linkStyles");
    const changedRels = await partText(changed, "word/_rels/settings.xml.rels");
    expect(changedRels).toContain(
      "https://example.com/New &amp; Co.dotx",
    );
    expect(changedRels).not.toContain("Report");
    const reopenedChanged = await importDocxToEditorDocument(changed);
    expect(reopenedChanged.settings?.attachedTemplate).toBe(
      "https://example.com/New & Co.dotx",
    );
    expect(reopenedChanged.settings?.linkStyles).toBeUndefined();
  });

  it("omits detached template markup and relationships on fresh export", async () => {
    const state = createEditorStateFromTexts(["Plain"]);
    const plain = await exportEditorDocumentToDocx(state.document);
    expect(await partText(plain, "word/settings.xml")).toBeUndefined();
    expect(
      await partText(plain, "word/_rels/settings.xml.rels"),
    ).toBeUndefined();

    const withOtherSetting = await exportEditorDocumentToDocx({
      ...state.document,
      settings: { trackRevisions: true },
    });
    const settings = await partText(withOtherSetting, "word/settings.xml");
    expect(settings).toContain("<w:trackRevisions");
    expect(settings).not.toContain("<w:attachedTemplate");
    expect(settings).not.toContain("<w:linkStyles");
    expect(
      await partText(withOtherSetting, "word/_rels/settings.xml.rels"),
    ).toBeUndefined();
  });

  it("merges source-backed settings, updates the template relationship, and removes a detached template", async () => {
    const buffer = await buildDocx({
      settings: settingsXml(
        '<w:attachedTemplate r:id="rIdSourceTemplate"/><w:linkStyles/><w:defaultTabStop w:val="720"/><w:proofState w:spelling="clean" w:grammar="clean"/>',
      ),
      settingsRels: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="${PKG}">
  <Relationship Id="rIdSourceTemplate" Type="${RT}attachedTemplate" Target="file:///C:/Templates/Old &amp; Co.dotx" TargetMode="External"/>
</Relationships>`,
    });
    const imported = await importDocxToEditorDocument(buffer);
    await attachDocxSourcePackage(imported, buffer);
    expect(imported.settings?.attachedTemplate).toBe(
      "file:///C:/Templates/Old & Co.dotx",
    );
    expect(imported.settings?.linkStyles).toBe(true);

    const unchanged = await exportEditorDocumentToDocxPreservingSource(imported);
    const unchangedSettings = await partText(unchanged, "word/settings.xml");
    expect(unchangedSettings).toContain("w:proofState");
    expect(unchangedSettings).toContain("w:defaultTabStop");
    expect(unchangedSettings).toContain("<w:linkStyles");
    expect(
      attachedTemplateRelTargets(
        await partText(unchanged, "word/_rels/settings.xml.rels"),
      ),
    ).toEqual(["file:///C:/Templates/Old &amp; Co.dotx"]);
    expect(
      (await importDocxToEditorDocument(unchanged)).settings?.attachedTemplate,
    ).toBe("file:///C:/Templates/Old & Co.dotx");

    imported.settings = {
      ...imported.settings,
      attachedTemplate: "https://example.com/Updated.dotx",
      linkStyles: false,
    };
    const changed = await exportEditorDocumentToDocxPreservingSource(imported);
    const changedSettings = await partText(changed, "word/settings.xml");
    expect(changedSettings).toContain("<w:attachedTemplate");
    expect(changedSettings).not.toContain("<w:linkStyles");
    expect(changedSettings).toContain("w:proofState");
    expect(
      attachedTemplateRelTargets(
        await partText(changed, "word/_rels/settings.xml.rels"),
      ),
    ).toEqual(["https://example.com/Updated.dotx"]);
    const reopenedChanged = await importDocxToEditorDocument(changed);
    expect(reopenedChanged.settings?.attachedTemplate).toBe(
      "https://example.com/Updated.dotx",
    );
    expect(reopenedChanged.settings?.linkStyles).toBeUndefined();

    imported.settings = {
      ...imported.settings,
      attachedTemplate: undefined,
      linkStyles: undefined,
    };
    const detached = await exportEditorDocumentToDocxPreservingSource(imported);
    const detachedSettings = await partText(detached, "word/settings.xml");
    expect(detachedSettings).toBeDefined();
    expect(detachedSettings).not.toContain("<w:attachedTemplate");
    expect(detachedSettings).not.toContain("<w:linkStyles");
    expect(detachedSettings).toContain("w:proofState");
    expect(
      await partText(detached, "word/_rels/settings.xml.rels"),
    ).toBeUndefined();
    const reopenedDetached = await importDocxToEditorDocument(detached);
    expect(reopenedDetached.settings?.attachedTemplate).toBeUndefined();
    expect(reopenedDetached.settings?.linkStyles).toBeUndefined();
  });

  it("does not resurrect a source w:linkStyles val=0 as enabled", async () => {
    const buffer = await buildDocx({
      settings: settingsXml(
        '<w:linkStyles w:val="0"/><w:defaultTabStop w:val="720"/>',
      ),
    });
    const imported = await importDocxToEditorDocument(buffer);
    await attachDocxSourcePackage(imported, buffer);
    expect(imported.settings?.linkStyles).toBe(false);

    imported.settings = { ...imported.settings, defaultTabStop: 48 };
    const output = await exportEditorDocumentToDocxPreservingSource(imported);
    const settings = await partText(output, "word/settings.xml");
    expect(settings).toContain('w:defaultTabStop w:val="960"');
    expect(settings).not.toContain("w:linkStyles");
    expect(
      (await importDocxToEditorDocument(output)).settings?.linkStyles,
    ).toBeUndefined();
  });
});
