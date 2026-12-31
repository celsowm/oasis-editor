import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import {
  getDocumentParagraphs,
  getParagraphText,
  resolveEffectiveTextStyleForParagraph,
  resolveImageSrc,
} from "@/core/model.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import { attachDocxSourcePackage } from "@/import/docx/opc/sourcePackage.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";

const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const office =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const relationships =
  "http://schemas.openxmlformats.org/package/2006/relationships";

function documentXml(body: string): string {
  return `<w:document xmlns:w="${word}" xmlns:r="${office}"><w:body>${body}</w:body></w:document>`;
}

async function importChunk(
  content: string | ArrayBuffer,
  type: string,
  matchSrc?: boolean,
) {
  const zip = new JSZip();
  const properties =
    matchSrc === undefined
      ? ""
      : `<w:altChunkPr><w:matchSrc w:val="${Number(matchSrc)}"/></w:altChunkPr>`;
  if (matchSrc !== undefined) {
    zip.file(
      "word/styles.xml",
      `<w:styles xmlns:w="${word}"><w:style w:type="paragraph" w:styleId="Normal" w:default="1"><w:name w:val="Normal"/><w:rPr><w:i/></w:rPr></w:style></w:styles>`,
    );
  }
  zip.file(
    "word/document.xml",
    documentXml(
      `<w:altChunk r:id="part">${properties}</w:altChunk><w:p><w:r><w:t>end</w:t></w:r></w:p>`,
    ),
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `<Relationships xmlns="${relationships}"><Relationship Id="part" Type="${office}/aFChunk" Target="../chunks/item.bin"/></Relationships>`,
  );
  zip.file(
    "[Content_Types].xml",
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/chunks/item.bin" ContentType="${type}"/></Types>`,
  );
  zip.file("chunks/item.bin", content);
  return importDocxToEditorDocument(
    await zip.generateAsync({ type: "arraybuffer" }),
  );
}

describe("DOCX alternative format chunks", () => {
  it.each([
    ["UTF-8 BOM", [0xef, 0xbb, 0xbf, 0x4f, 0x6c, 0xc3, 0xa1], "text/plain"],
    ["UTF-16LE BOM", [0xff, 0xfe, 0x4f, 0, 0x6c, 0, 0xe1, 0], "text/plain"],
    [
      "UTF-16BE BOM",
      [0xfe, 0xff, 0, 0x4f, 0, 0x6c, 0, 0xe1],
      "text/plain; charset=windows-1252",
    ],
    [
      "declared charset",
      [0x4f, 0x6c, 0xe1],
      "text/plain; charset=windows-1252",
    ],
    [
      "quoted charset",
      [0x4f, 0x6c, 0xe1],
      "text/plain; charset=&quot;windows-1252&quot;",
    ],
    [
      "unknown charset fallback",
      [0x4f, 0x6c, 0xc3, 0xa1],
      "text/plain; charset=unknown-encoding",
    ],
  ])("decodes plain-text chunks using %s", async (_name, bytes, type) => {
    const doc = await importChunk(Uint8Array.from(bytes).buffer, type);
    expect(getDocumentParagraphs(doc).map(getParagraphText)).toEqual([
      "Olá",
      "end",
    ]);
    const reopened = await importDocxToEditorDocument(
      await exportEditorDocumentToDocx(doc),
    );
    expect(getDocumentParagraphs(reopened).map(getParagraphText)).toEqual([
      "Olá",
      "end",
    ]);
  });

  it("detects BOM-less UTF-16 and undeclared legacy text bytes", async () => {
    const utf16 = await importChunk(
      Uint8Array.from([0x4f, 0, 0x6c, 0, 0xe1, 0]).buffer,
      "text/plain",
    );
    expect(getDocumentParagraphs(utf16).map(getParagraphText)).toEqual([
      "Olá",
      "end",
    ]);
    const legacy = await importChunk(
      Uint8Array.from([0x4f, 0x6c, 0xe1]).buffer,
      "text/plain",
    );
    expect(getDocumentParagraphs(legacy).map(getParagraphText)).toEqual([
      "Olá",
      "end",
    ]);
  });

  it("preserves line boundaries in decoded plain-text chunks", async () => {
    const doc = await importChunk(
      Uint8Array.from([0xff, 0xfe, 0x41, 0, 0x0d, 0, 0x0a, 0, 0xe1, 0]).buffer,
      "text/plain",
    );
    expect(getDocumentParagraphs(doc).map(getParagraphText)).toEqual([
      "A",
      "á",
      "end",
    ]);
  });

  it("decodes RTF code pages and Unicode, restoring formatting after groups", async () => {
    const doc = await importChunk(
      String.raw`{\rtf1\ansi\ansicpg1252{\fonttbl{\f0 Arial;}}{\colortbl;\red255\green0\blue0;}{\*\generator hidden;}\qc\f0 Caf\'e9 {\b\cf1 t\u237?tulo}\par\pard\i A\tab B\line C\par}`,
      "application/rtf",
    );
    const paragraphs = getDocumentParagraphs(doc);
    expect(paragraphs.map(getParagraphText)).toEqual([
      "Café título",
      "A\tB\nC",
      "end",
    ]);
    expect(paragraphs[0]!.style?.align).toBe("center");
    expect(paragraphs[0]!.runs[1]!.styles).toMatchObject({
      bold: true,
      color: "#ff0000",
      fontFamily: "Arial",
    });
    expect(paragraphs[1]!.runs[0]!.styles?.bold).toBeUndefined();
    expect(paragraphs[1]!.runs[0]!.styles?.italic).toBe(true);
  });

  it("imports RTF embedded pictures and object preview pictures", async () => {
    const pngHex =
      "89504e470d0a1a0a0000000d4948445200000001000000010804000000b51c0c020000000b4944415478da63fccfc0500f000485018084a98c210000000049454e44ae426082";
    const rtf = String.raw`{\rtf1\ansi A{\pict\pngblip\picwgoal1500\pichgoal750 ${pngHex}}B\par{\object\objemb{\*\objdata 01020304}{\result{\pict\jpegblip\picwgoal1500\pichgoal750 ffd8ffe000104a464946}}}C\par}`;
    const doc = await importChunk(rtf, "application/rtf");
    const paragraphs = getDocumentParagraphs(doc);
    const first = paragraphs[0]!;
    expect(first.runs.map((run) => run.text).join("")).toBe("A\uFFFCB");
    const png = first.runs.find((run) => run.kind === "image")!;
    expect(png.kind).toBe("image");
    if (png.kind === "image") {
      expect(png.image.src.startsWith("data:image/png;base64,")).toBe(true);
      expect(png.image.width).toBe(100);
      expect(png.image.height).toBe(50);
    }
    const second = paragraphs[1]!;
    expect(second.runs.map((run) => run.text).join("")).toBe("\uFFFCC");
    const jpeg = second.runs.find((run) => run.kind === "image")!;
    expect(jpeg.kind).toBe("image");
    if (jpeg.kind === "image") {
      expect(jpeg.image.src.startsWith("data:image/jpeg;base64,")).toBe(true);
    }
  });

  it("decodes MHTML with quoted-printable HTML and local image references", async () => {
    const archive = [
      "MIME-Version: 1.0",
      'Content-Type: multipart/related; boundary="part"',
      "",
      "--part",
      "Content-Type: text/html; charset=utf-8",
      "Content-Transfer-Encoding: quoted-printable",
      "Content-Location: https://example.org/index.html",
      "",
      '<html><body><p><b>Ol=C3=A1</b><img src=3D"cid:logo"><img src=3D"photo.png"></p></body></html>',
      "--part",
      "Content-Type: image/png",
      "Content-Transfer-Encoding: base64",
      "Content-ID: <logo>",
      "Content-Location: https://example.org/photo.png",
      "",
      "aW1hZ2U=",
      "--part--",
    ].join("\r\n");
    const doc = await importChunk(archive, "message/rfc822");
    const runs = getDocumentParagraphs(doc)[0]!.runs;
    expect(runs[0]).toMatchObject({ text: "Olá", styles: { bold: true } });
    expect(
      runs.slice(1).map((run) => run.kind === "image" && run.image.src),
    ).toEqual([
      "data:image/png;base64,aW1hZ2U=",
      "data:image/png;base64,aW1hZ2U=",
    ]);
  });

  it("decodes nested multipart MHTML with alternative HTML and base64 images", async () => {
    const archive = [
      "MIME-Version: 1.0",
      'Content-Type: multipart/related; boundary="outer"',
      "",
      "--outer",
      'Content-Type: multipart/alternative; boundary="inner"',
      "",
      "--inner",
      "Content-Type: text/plain; charset=utf-8",
      "",
      "Plain fallback",
      "--inner",
      "Content-Type: text/html; charset=utf-8",
      "Content-Transfer-Encoding: base64",
      "",
      "PGh0bWw+PGJvZHk+PHA+Q2Fmw6k8aW1nIHNyYz0iY2lkOnNob3QiPjwvcD48L2JvZHk+PC9odG1sPg==",
      "--inner--",
      "--outer",
      "Content-Type: image/png",
      "Content-Transfer-Encoding: base64",
      "Content-ID: <shot>",
      "",
      "aW1hZ2U=",
      "--outer--",
    ].join("\r\n");
    const doc = await importChunk(archive, "message/rfc822");
    const runs = getDocumentParagraphs(doc)[0]!.runs;
    expect(runs[0]).toMatchObject({ text: "Café" });
    expect(runs.some((run) => run.kind === "image" && run.image.src === "data:image/png;base64,aW1hZ2U=")).toBe(true);
  });

  it("imports nested DOCX blocks and styles and retains them when reopened", async () => {
    const nested = new JSZip();
    nested.file(
      "word/document.xml",
      documentXml(
        '<w:p><w:pPr><w:pStyle w:val="Normal"/></w:pPr><w:r><w:t>nested</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>cell</w:t></w:r></w:p></w:tc></w:tr></w:tbl>',
      ),
    );
    nested.file(
      "word/styles.xml",
      `<w:styles xmlns:w="${word}"><w:style w:type="paragraph" w:styleId="Normal" w:default="1"><w:name w:val="Normal"/><w:rPr><w:b/></w:rPr></w:style></w:styles>`,
    );
    const doc = await importChunk(
      await nested.generateAsync({ type: "arraybuffer" }),
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    for (const current of [
      doc,
      await importDocxToEditorDocument(await exportEditorDocumentToDocx(doc)),
    ]) {
      const paragraphs = getDocumentParagraphs(current);
      expect(paragraphs.map(getParagraphText)).toEqual([
        "nested",
        "cell",
        "end",
      ]);
      expect(current.sections?.[0]?.blocks[1]?.type).toBe("table");
      expect(
        resolveEffectiveTextStyleForParagraph(
          paragraphs[0]!.runs[0]!.styles,
          paragraphs[0]!.style?.styleId,
          current.styles,
        ).bold,
      ).toBe(true);
      expect(
        resolveEffectiveTextStyleForParagraph(
          paragraphs[2]!.runs[0]!.styles,
          paragraphs[2]!.style?.styleId,
          current.styles,
        ).bold,
      ).toBe(false);
    }
  });
  it.each([true, false])(
    "resolves a conflicting parent style with matchSrc=%s after editing",
    async (matchSrc) => {
      const nested = new JSZip();
      nested.file(
        "word/document.xml",
        documentXml(
          '<w:p><w:pPr><w:pStyle w:val="Normal"/></w:pPr><w:r><w:t>nested</w:t></w:r></w:p>',
        ),
      );
      nested.file(
        "word/styles.xml",
        `<w:styles xmlns:w="${word}"><w:style w:type="paragraph" w:styleId="Normal" w:default="1"><w:name w:val="Normal"/><w:rPr><w:b/></w:rPr></w:style></w:styles>`,
      );
      const doc = await importChunk(
        await nested.generateAsync({ type: "arraybuffer" }),
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        matchSrc,
      );
      getDocumentParagraphs(doc)[0]!.runs[0]!.text = "edited";
      for (const current of [
        doc,
        await importDocxToEditorDocument(await exportEditorDocumentToDocx(doc)),
      ]) {
        const paragraph = getDocumentParagraphs(current)[0]!;
        expect(getParagraphText(paragraph)).toBe("edited");
        expect(
          resolveEffectiveTextStyleForParagraph(
            paragraph.runs[0]!.styles,
            paragraph.style?.styleId,
            current.styles,
          ),
        ).toMatchObject({ bold: matchSrc, italic: !matchSrc });
      }
    },
  );
  it("keeps the surrounding story when a nested package is invalid", async () => {
    const doc = await importChunk(
      "broken",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    expect(getDocumentParagraphs(doc).map(getParagraphText)).toEqual(["end"]);
  });

  it("resolves nested image assets in the parent document", async () => {
    const nested = new JSZip();
    const drawing = `<w:p><w:r><w:drawing>
      <wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">
        <wp:extent cx="19050" cy="28575"/>
        <wp:docPr id="1" name="Logo"/>
        <a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
          <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
            <pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
              <pic:blipFill><a:blip r:embed="image"/></pic:blipFill>
            </pic:pic>
          </a:graphicData>
        </a:graphic>
      </wp:inline>
    </w:drawing></w:r></w:p>`;
    nested.file("word/document.xml", documentXml(drawing));
    nested.file(
      "word/_rels/document.xml.rels",
      `<Relationships xmlns="${relationships}"><Relationship Id="image" Type="${office}/image" Target="media/photo.png"/></Relationships>`,
    );
    nested.file("word/media/photo.png", "aW1hZ2U=", { base64: true });
    const doc = await importChunk(
      await nested.generateAsync({ type: "arraybuffer" }),
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    const run = getDocumentParagraphs(doc)[0]!.runs[0]!;
    expect(run.kind === "image" && resolveImageSrc(doc, run.image.src)).toBe(
      "data:image/png;base64,aW1hZ2U=",
    );
  });
  it("caps alternative chunks at 256 and skips external chunk targets", async () => {
    const zip = new JSZip();
    const ids = Array.from({ length: 257 }, (_, index) => `chunk${index}`);
    zip.file(
      "word/document.xml",
      documentXml(
        ids.map((id) => `<w:altChunk r:id="${id}"/>`).join("") +
          "<w:p><w:r><w:t>end</w:t></w:r></w:p>",
      ),
    );
    zip.file(
      "word/_rels/document.xml.rels",
      `<Relationships xmlns="${relationships}">${ids
        .map(
          (id, index) =>
            `<Relationship Id="${id}" Type="${office}/aFChunk" Target="${id}.txt"/>`,
        )
        .join("")}<Relationship Id="external" Type="${office}/aFChunk" Target="https://example.org/chunk.html" External="1"/></Relationships>`,
    );
    for (const id of ids) zip.file(`word/${id}.txt`, "chunk");
    const document = await importDocxToEditorDocument(
      await zip.generateAsync({ type: "arraybuffer" }),
    );
    const paragraphs = getDocumentParagraphs(document);
    expect(paragraphs).toHaveLength(257);
    expect(getParagraphText(paragraphs.at(-1)!)).toBe("end");

    const externalZip = new JSZip();
    externalZip.file(
      "word/document.xml",
      documentXml(
        '<w:altChunk r:id="external"/><w:p><w:r><w:t>after</w:t></w:r></w:p>',
      ),
    );
    externalZip.file(
      "word/_rels/document.xml.rels",
      `<Relationships xmlns="${relationships}"><Relationship Id="external" Type="${office}/aFChunk" Target="https://example.org/chunk.html" External="1"/></Relationships>`,
    );
    const externalDocument = await importDocxToEditorDocument(
      await externalZip.generateAsync({ type: "arraybuffer" }),
    );
    expect(getDocumentParagraphs(externalDocument).map(getParagraphText)).toEqual([
      "after",
    ]);
  });

  it("retains adjacent chunks when editing the middle chunk in a source-backed document", async () => {
    const zip = new JSZip();
    const ids = ["first", "middle", "last"];
    zip.file(
      "word/document.xml",
      documentXml(
        ids.map((id) => `<w:altChunk r:id="${id}"/>`).join("") +
          "<w:p><w:r><w:t>end</w:t></w:r></w:p>",
      ),
    );
    zip.file(
      "word/_rels/document.xml.rels",
      `<Relationships xmlns="${relationships}">${ids.map((id) => `<Relationship Id="${id}" Type="${office}/aFChunk" Target="${id}.txt"/>`).join("")}</Relationships>`,
    );
    for (const id of ids) zip.file(`word/${id}.txt`, id);
    const buffer = await zip.generateAsync({ type: "arraybuffer" });
    const doc = await importDocxToEditorDocument(buffer);
    await attachDocxSourcePackage(doc, buffer);
    getDocumentParagraphs(doc)[1]!.runs[0]!.text = "edited";
    const reopened = await importDocxToEditorDocument(
      await exportEditorDocumentToDocxPreservingSource(doc),
    );
    expect(getDocumentParagraphs(reopened).map(getParagraphText)).toEqual([
      "first",
      "edited",
      "last",
      "end",
    ]);
  });

  it("applies Word HTML class styles, linked CSS and local chunk images", async () => {
    const zip = new JSZip();
    zip.file(
      "word/document.xml",
      documentXml(
        '<w:altChunk r:id="part"/><w:p><w:r><w:t>end</w:t></w:r></w:p>',
      ),
    );
    zip.file(
      "word/_rels/document.xml.rels",
      `<Relationships xmlns="${relationships}"><Relationship Id="part" Type="${office}/aFChunk" Target="../chunks/page.html"/></Relationships>`,
    );
    zip.file(
      "[Content_Types].xml",
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="html" ContentType="text/html"/><Default Extension="png" ContentType="image/png"/></Types>`,
    );
    zip.file(
      "chunks/page.html",
      `<html><head><link rel="stylesheet" href="theme.css"><style>
        p.MsoNormal { margin-left: 0.5in; text-indent: 0.25in; font-family: "Times New Roman"; font-size: 12pt; mso-highlight: yellow; }
        span.Spell { font-weight: bold; color: #ff0000; }
        .Tab { mso-tab-count: 2; }
        @page WordSection1 { margin: 1in; }
      </style></head><body><p class="MsoNormal">Hello <span class="Spell">world</span><span class="Tab">  </span>end<img src="media/pic.png" width="40" height="20"></p></body></html>`,
    );
    zip.file(
      "chunks/theme.css",
      "p.MsoNormal { line-height: 150%; } .Spell { font-style: italic; }",
    );
    zip.file("chunks/media/pic.png", "aW1hZ2U=", { base64: true });
    const doc = await importDocxToEditorDocument(
      await zip.generateAsync({ type: "arraybuffer" }),
    );
    const paragraph = getDocumentParagraphs(doc)[0]!;
    expect(paragraph.style?.indentLeft).toBeCloseTo(48, 0);
    expect(paragraph.style?.indentFirstLine).toBeCloseTo(24, 0);
    expect(paragraph.style?.lineHeight).toBeCloseTo(1.5, 2);
    expect(paragraph.runs.map((run) => run.text).join("")).toBe(
      "Hello world\t\tend\uFFFC",
    );
    expect(paragraph.runs[0]?.styles).toMatchObject({
      fontFamily: '"Times New Roman"',
      fontSize: 16,
      highlight: "yellow",
    });
    expect(paragraph.runs[1]?.styles).toMatchObject({
      bold: true,
      italic: true,
      color: "#ff0000",
    });
    const image = paragraph.runs.find((run) => run.kind === "image");
    expect(image?.kind === "image" && image.image.src).toBe(
      "data:image/png;base64,aW1hZ2U=",
    );
  });
})
