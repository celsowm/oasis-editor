import JSZip from "jszip";
import { describe, expect, it, vi } from "vitest";
import type { EditorDocument } from "@/core/model.js";
import { createEditorStateFromDocument } from "@/core/editorState.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import { attachDocxSourcePackage } from "@/import/docx/opc/sourcePackage.js";
import { projectDocumentLayout } from "@/layoutProjection/documentLayout.js";
import { drawParagraph } from "@/ui/canvas/canvasParagraphPainter.js";
import { drawFloatingObjectsForParagraph } from "@/ui/canvas/canvasFloatingObjects.js";
import { paintSignatureLine } from "@/ui/canvas/paragraph/canvasSignatureLine.js";
import { exportEditorDocumentToPdf } from "@/export/pdf/exportEditorDocumentToPdf.js";
import { OasisPdfWriter } from "@/export/pdf/OasisPdfWriter.js";

const PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2n1cAAAAASUVORK5CYII=";
const JPEG_BASE64 = "/9j/2Q==";

const SIGNATURE_LINE_ID = "{11111111-2222-3333-4444-555555555555}";
const PROVIDER_ID = "{66666666-7777-8888-9999-AAAAAAAAAAAA}";

function inlineSignatureXml(
  options: {
    preview?: boolean;
    signer?: string;
    includeMetadata?: boolean;
  } = {},
): string {
  const {
    preview = true,
    signer = "Jane Doe",
    includeMetadata = true,
  } = options;
  const imageData = preview ? `<v:imagedata r:id="rId7" o:title=""/>` : "";
  const metadata = includeMetadata
    ? `o:suggestedsigner="${signer}" o:suggestedsigner2="Director" o:suggestedsigneremail="jane@example.com" o:signinginstructionsset="t" o:signinginstructions="Sign here" o:allowcomments="t" o:showsigndate="t" o:addlxml="&lt;x/&gt;" o:sigprovurl="https://example.com"`
    : "";
  return `<w:p><w:r><w:pict><v:shape xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" type="#_x0000_t75" style="width:192pt;height:96pt" alt="Microsoft Office Signature Line..." filled="f" stroked="f">${imageData}<o:lock v:ext="edit"/><o:signatureline v:ext="edit" id="${SIGNATURE_LINE_ID}" provid="${PROVIDER_ID}" issignatureline="t" ${metadata}/></v:shape></w:pict></w:r></w:p>`;
}

function floatingSignatureXml(): string {
  return `<w:p><w:r><w:pict><v:shape xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" type="#_x0000_t75" style="position:absolute;margin-left:10pt;margin-top:20pt;width:100pt;height:50pt;z-index:2" alt="Floating signature" filled="f" stroked="f"><o:lock v:ext="edit"/><o:signatureline v:ext="edit" id="{22222222-2222-3333-4444-555555555555}" provid="${PROVIDER_ID}" issignatureline="t" o:suggestedsigner="Floating Signer"/></v:shape></w:pict></w:r></w:p>`;
}

async function buildSignatureDocx(
  options: {
    preview?: boolean;
    includeFloating?: boolean;
    mime?: "png" | "jpg" | "emf";
    linkedPreview?: string;
    signer?: string;
  } = {},
): Promise<ArrayBuffer> {
  const {
    preview = true,
    includeFloating = false,
    mime = "png",
    linkedPreview,
    signer,
  } = options;
  const zip = new JSZip();
  if (preview) {
    if (linkedPreview) {
      zip.file(
        "word/_rels/document.xml.rels",
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId7" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${linkedPreview}" TargetMode="External"/>
</Relationships>`,
      );
    } else {
      const ext = mime === "jpg" ? "jpg" : mime;
      const base64 =
        mime === "jpg"
          ? JPEG_BASE64
          : mime === "emf"
            ? Buffer.from("fake-emf").toString("base64")
            : PNG_BASE64;
      zip.file(`word/media/image1.${ext}`, base64, { base64: true });
      zip.file(
        "word/_rels/document.xml.rels",
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId7" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.${ext}"/>
</Relationships>`,
      );
    }
  }
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
  xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
  xmlns:v="urn:schemas-microsoft-com:vml"
  xmlns:o="urn:schemas-microsoft-com:office:office">
  <w:body>
    ${inlineSignatureXml({ preview, ...(signer ? { signer } : {}) })}
    ${includeFloating ? floatingSignatureXml() : ""}
    <w:sectPr>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`,
  );
  return zip.generateAsync({ type: "arraybuffer" });
}

function signatureLinesOf(document: EditorDocument) {
  return document.sections!.flatMap((section) =>
    section.blocks.flatMap((block) =>
      block.type === "paragraph"
        ? block.runs.filter((run) => run.kind === "signatureLine")
        : [],
    ),
  );
}

function signatureDataOf(document: EditorDocument) {
  return signatureLinesOf(document).map((run) =>
    run.kind === "signatureLine" ? run.signatureLine : undefined,
  );
}

function recordingContext() {
  const calls: Array<[string, ...unknown[]]> = [];
  let fillStyle = "";
  let strokeStyle = "";
  const record =
    (name: string) =>
    (...args: unknown[]): void => {
      calls.push([name, ...args]);
    };
  const ctx = new Proxy({} as CanvasRenderingContext2D, {
    get: (_target, key) => {
      if (key === "measureText") return () => ({ width: 8 });
      if (key === "canvas") return { width: 800, height: 1000 };
      if (key === "fillStyle") return fillStyle;
      if (key === "strokeStyle") return strokeStyle;
      if (key === "font") return "";
      if (typeof key === "string") return record(key);
      return undefined;
    },
    set: (_target, key, value) => {
      if (key === "fillStyle") fillStyle = String(value);
      if (key === "strokeStyle") strokeStyle = String(value);
      return true;
    },
  });
  return { ctx, calls };
}

describe("VML signature lines", () => {
  it("imports metadata, dimensions, preview asset and floating layout", async () => {
    const document = await importDocxToEditorDocument(
      await buildSignatureDocx({ includeFloating: true }),
    );
    const lines = signatureDataOf(document);
    expect(lines).toHaveLength(2);
    const inline = lines[0]!;
    expect(inline.id).toBe(SIGNATURE_LINE_ID);
    expect(inline.providerId).toBe(PROVIDER_ID);
    expect(inline.suggestedSigner).toBe("Jane Doe");
    expect(inline.suggestedSignerTitle).toBe("Director");
    expect(inline.suggestedSignerEmail).toBe("jane@example.com");
    expect(inline.signingInstructions).toBe("Sign here");
    expect(inline.signingInstructionsSet).toBe(true);
    expect(inline.allowComments).toBe(true);
    expect(inline.showSignDate).toBe(true);
    expect(inline.additionalXml).toBe("<x/>");
    expect(inline.signatureProviderUrl).toBe("https://example.com");
    expect(inline.alt).toBe("Microsoft Office Signature Line...");
    expect(inline.width).toBeCloseTo(256, 4);
    expect(inline.height).toBeCloseTo(128, 4);
    expect(inline.preview?.src).toMatch(/^asset:/);
    const assetId = inline.preview!.src!.slice("asset:".length);
    expect(document.assets?.[assetId]?.url).toMatch(/^data:image\/png;base64,/);
    expect(inline.floating).toBeUndefined();

    const floating = lines[1]!;
    expect(floating.suggestedSigner).toBe("Floating Signer");
    expect(floating.floating).toMatchObject({
      type: "floating",
      relativeHeight: 2,
      behindDoc: false,
      wrap: "square",
    });
    expect(floating.floating?.positionH).toMatchObject({
      relativeFrom: "column",
    });
    expect(floating.floating?.positionH?.align).toBeUndefined();
    expect(floating.floating?.positionH?.offset).toBe(13 * 9525);
    expect(floating.floating?.positionV?.relativeFrom).toBe("paragraph");
  });

  it("treats signature lines as non-opaque so source-backed export rebuilds them", async () => {
    const source = await buildSignatureDocx({ includeFloating: true });
    const document = await importDocxToEditorDocument(source);
    await attachDocxSourcePackage(document, source);
    expect(document.sourcePackage).toBeDefined();
    const output = await exportEditorDocumentToDocxPreservingSource(document);
    const zip = await JSZip.loadAsync(output);
    const xml = await zip.file("word/document.xml")!.async("string");
    expect(xml).toContain("o:signatureline");
    expect(xml).toContain('o:suggestedsigner="Jane Doe"');
    expect(xml).toContain("o:signinginstructions");
  });

  it("lays out inline and floating signature lines and paints placeholders in canvas and PDF", async () => {
    const document = await importDocxToEditorDocument(
      await buildSignatureDocx({ preview: false, includeFloating: true }),
    );
    const state = createEditorStateFromDocument(document);
    const layout = projectDocumentLayout(document);
    const page = layout.pages[0]!;
    const blocks = page.blocks.filter((block) => block.layout);
    const inlineBlock = blocks.find(
      (block) =>
        block.sourceBlock.type === "paragraph" &&
        block.layout!.fragments.some((fragment) => fragment.signatureLine),
    );
    expect(inlineBlock).toBeDefined();
    const { ctx, calls } = recordingContext();
    drawParagraph(
      ctx,
      inlineBlock!.sourceBlock as never,
      inlineBlock!.layout!.lines,
      state,
      0,
      0,
      () => undefined,
      {} as never,
      0,
    );
    const border = calls.find((call) => call[0] === "strokeRect");
    expect(border).toBeDefined();
    expect(border![3]).toBeCloseTo(255, 4);
    expect(border![4]).toBeCloseTo(127, 4);
    const baseline = calls.find(
      (call) => call[0] === "fillRect" && call[4] === 1,
    );
    expect(baseline).toBeDefined();

    // Floating signature line paints through the shared floating dispatcher.
    const floatingBlock = blocks.find(
      (block) =>
        block.sourceBlock.type === "paragraph" &&
        block.layout!.fragments.some(
          (fragment) => fragment.signatureLine?.floating,
        ),
    );
    expect(floatingBlock).toBeDefined();
    const floatingCalls: Array<[string, ...unknown[]]> = [];
    const floatingCtx = new Proxy({} as CanvasRenderingContext2D, {
      get: (_target, key) =>
        typeof key === "string"
          ? (...args: unknown[]) => floatingCalls.push([key, ...args])
          : undefined,
      set: () => true,
    });
    drawFloatingObjectsForParagraph({
      ctx: floatingCtx,
      paragraphLines: floatingBlock!.layout!.lines,
      state,
      pageSettings: page.pageSettings ?? document.sections![0]!.pageSettings,
      contentLeft: 0,
      contentTop: 0,
      contentWidth: 600,
      paragraphTop: 0,
      pageIndex: 0,
      onUpdate: () => undefined,
      layer: "front",
      painters: {} as never,
    });
    expect(floatingCalls.some((call) => call[0] === "strokeRect")).toBe(true);

    const drawRect = vi.spyOn(OasisPdfWriter.prototype, "drawRect");
    const drawLine = vi.spyOn(OasisPdfWriter.prototype, "drawLine");
    try {
      await exportEditorDocumentToPdf(document);
      const borders = drawRect.mock.calls
        .map(([, options]) => options)
        .filter((options) => options.stroke === "#94a3b8");
      expect(borders.length).toBeGreaterThanOrEqual(2);
      const lines = drawLine.mock.calls
        .map(([, options]) => options)
        .filter((options) => options.stroke === "#334155");
      expect(lines.length).toBeGreaterThanOrEqual(6);
    } finally {
      drawRect.mockRestore();
      drawLine.mockRestore();
    }
  });

  it("paints a signature-line preview image in canvas and PDF", async () => {
    const document = await importDocxToEditorDocument(
      await buildSignatureDocx({ mime: "jpg" }),
    );
    const data = signatureDataOf(document)[0]!;
    const originalImage = globalThis.Image;
    class FakeImage {
      complete = true;
      naturalWidth = 1;
      naturalHeight = 1;
      onload: (() => void) | null = null;
      set src(_value: string) {}
    }
    vi.stubGlobal("Image", FakeImage as unknown as typeof Image);
    try {
      const { ctx, calls } = recordingContext();
      paintSignatureLine(
        ctx,
        document,
        data,
        { left: 10, top: 20, width: 256, height: 128 },
        () => undefined,
      );
      expect(calls.some((call) => call[0] === "drawImage")).toBe(true);
    } finally {
      vi.stubGlobal("Image", originalImage);
    }

    const drawImage = vi.spyOn(OasisPdfWriter.prototype, "drawImage");
    try {
      await exportEditorDocumentToPdf(document);
      expect(drawImage).toHaveBeenCalled();
    } finally {
      drawImage.mockRestore();
    }
  });

  it("exports canonical and source-backed signature lines with preview relationships", async () => {
    const source = await buildSignatureDocx({ includeFloating: true });
    const document = await importDocxToEditorDocument(source);
    await attachDocxSourcePackage(document, source);
    const canonical = await JSZip.loadAsync(
      await exportEditorDocumentToDocx(document),
    );
    const canonicalXml = await canonical
      .file("word/document.xml")!
      .async("string");
    expect(canonicalXml).toContain("o:signatureline");
    expect(canonicalXml).toContain('provid="' + PROVIDER_ID + '"');
    expect(canonicalXml).toContain('o:suggestedsigner="Jane Doe"');
    expect(canonicalXml).toContain('o:showsigndate="t"');
    expect(canonicalXml).toContain("<v:imagedata");
    expect(canonicalXml).toContain('r:id="rIdImg1"');
    const canonicalRels = await canonical
      .file("word/_rels/document.xml.rels")!
      .async("string");
    expect(canonicalRels).toContain('Id="rIdImg1"');
    expect(canonicalRels).toContain("media/image1.png");
    expect(canonical.file("word/media/image1.png")).toBeDefined();

    const reimported = await importDocxToEditorDocument(
      await canonical.generateAsync({ type: "arraybuffer" }),
    );
    const original = signatureDataOf(document)[0]!;
    const roundTrip = signatureDataOf(reimported)[0]!;
    expect(roundTrip).toMatchObject({
      id: original.id,
      providerId: original.providerId,
      suggestedSigner: original.suggestedSigner,
      suggestedSignerTitle: original.suggestedSignerTitle,
      suggestedSignerEmail: original.suggestedSignerEmail,
      signingInstructions: original.signingInstructions,
      signingInstructionsSet: original.signingInstructionsSet,
      allowComments: original.allowComments,
      showSignDate: original.showSignDate,
      additionalXml: original.additionalXml,
      signatureProviderUrl: original.signatureProviderUrl,
      alt: original.alt,
    });
    expect(roundTrip.width).toBeCloseTo(original.width, 4);
    expect(roundTrip.height).toBeCloseTo(original.height, 4);
    expect(roundTrip.preview?.src).toMatch(/^asset:/);

    // Editing metadata in source-backed export rewrites the signature line.
    const edited: EditorDocument = {
      ...document,
      sections: document.sections!.map((section) => ({
        ...section,
        blocks: section.blocks.map((block) =>
          block.type === "paragraph"
            ? {
                ...block,
                runs: block.runs.map((run) =>
                  run.kind === "signatureLine"
                    ? {
                        ...run,
                        signatureLine: {
                          ...run.signatureLine,
                          suggestedSigner: "Updated Signer",
                        },
                      }
                    : run,
                ),
              }
            : block,
        ),
      })),
    };
    const preserved = await JSZip.loadAsync(
      await exportEditorDocumentToDocxPreservingSource(edited),
    );
    const preservedXml = await preserved
      .file("word/document.xml")!
      .async("string");
    expect(preservedXml).toContain('o:suggestedsigner="Updated Signer"');
    expect(preservedXml).toContain("o:signatureline");
    const preservedRels = await preserved
      .file("word/_rels/document.xml.rels")!
      .async("string");
    expect(preservedRels).toContain("media/image1.png");
    expect(preserved.file("word/media/image1.png")).toBeDefined();
    const reimportedPreserved = await importDocxToEditorDocument(
      await preserved.generateAsync({ type: "arraybuffer" }),
    );
    expect(signatureDataOf(reimportedPreserved)[0]?.suggestedSigner).toBe(
      "Updated Signer",
    );
  });

  it("falls back to the placeholder for EMF previews while preserving the preview through canonical export", async () => {
    const document = await importDocxToEditorDocument(
      await buildSignatureDocx({ mime: "emf" }),
    );
    const data = signatureDataOf(document)[0]!;
    expect(data.preview?.src).toMatch(/^asset:/);
    const assetId = data.preview!.src!.slice("asset:".length);
    expect(document.assets?.[assetId]?.url).toMatch(
      /^data:image\/x-emf;base64,/,
    );
    const originalImage = globalThis.Image;
    class UndecodableImage {
      complete = true;
      naturalWidth = 0;
      naturalHeight = 0;
      onload: (() => void) | null = null;
      set src(_value: string) {}
    }
    vi.stubGlobal("Image", UndecodableImage as unknown as typeof Image);
    try {
      const { ctx, calls } = recordingContext();
      paintSignatureLine(
        ctx,
        document,
        data,
        { left: 10, top: 20, width: 256, height: 128 },
        () => undefined,
      );
      expect(calls.some((call) => call[0] === "strokeRect")).toBe(true);
      expect(calls.some((call) => call[0] === "drawImage")).toBe(false);
    } finally {
      vi.stubGlobal("Image", originalImage);
    }

    const canonical = await JSZip.loadAsync(
      await exportEditorDocumentToDocx(document),
    );
    const canonicalXml = await canonical
      .file("word/document.xml")!
      .async("string");
    expect(canonicalXml).toContain('<v:imagedata r:id="rIdImg1"');
    expect(canonical.file("word/media/image1.emf")).toBeDefined();
    const reimported = await importDocxToEditorDocument(
      await canonical.generateAsync({ type: "arraybuffer" }),
    );
    expect(signatureDataOf(reimported)[0]?.preview?.src).toMatch(/^asset:/);
  });

  it("round-trips linked previews as external relationships", async () => {
    const document = await importDocxToEditorDocument(
      await buildSignatureDocx({
        linkedPreview: "https://example.com/sig.png",
      }),
    );
    const data = signatureDataOf(document)[0]!;
    expect(data.preview).toEqual({
      linkedSrc: "https://example.com/sig.png",
    });
    const canonical = await JSZip.loadAsync(
      await exportEditorDocumentToDocx(document),
    );
    const xml = await canonical.file("word/document.xml")!.async("string");
    expect(xml).toContain('<v:imagedata r:id="rIdImg1"');
    const rels = await canonical
      .file("word/_rels/document.xml.rels")!
      .async("string");
    expect(rels).toContain('Target="https://example.com/sig.png"');
    expect(rels).toContain('TargetMode="External"');
    const reimported = await importDocxToEditorDocument(
      await canonical.generateAsync({ type: "arraybuffer" }),
    );
    expect(signatureDataOf(reimported)[0]?.preview).toEqual({
      linkedSrc: "https://example.com/sig.png",
    });
  });

  it("defaults provider id and tolerates missing preview", async () => {
    const zip = new JSZip();
    zip.file(
      "word/document.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
  xmlns:v="urn:schemas-microsoft-com:vml"
  xmlns:o="urn:schemas-microsoft-com:office:office">
  <w:body>
    <w:p><w:r><w:pict><v:shape style="width:100pt;height:50pt"><o:signatureline/></v:shape></w:pict></w:r></w:p>
    <w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>
  </w:body>
</w:document>`,
    );
    const document = await importDocxToEditorDocument(
      await zip.generateAsync({ type: "arraybuffer" }),
    );
    const data = signatureDataOf(document)[0]!;
    expect(data.providerId).toBe("{00000000-0000-0000-0000-000000000000}");
    expect(data.preview).toBeUndefined();
    expect(data.width).toBe(133);
    expect(data.height).toBe(67);
  });
});
