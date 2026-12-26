import {
  canConvertSelectedImportedSmartArt,
  convertSelectedImportedSmartArt,
} from "@/core/commands/nativeSmartArtConversion.js";
import { describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import {
  getDocumentParagraphs,
  getParagraphs,
  paragraphOffsetToPosition,
} from "@/core/model.js";
import {
  insertNativeSmartArtAtSelection,
  setNativeSmartArtNodeText,
  setNativeSmartArtPalette,
  addNativeSmartArtShape,
  resizeSelectedNativeSmartArtTo,
  createDefaultSmartArtData,
  moveNativeSmartArtNode,
} from "@/core/commands/nativeSmartArt.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import { exportEditorDocumentToPdfBlob } from "@/export/pdf/exportEditorDocumentToPdf.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import {
  attachDocxSourcePackage,
  captureDocxSourcePackage,
} from "@/import/docx/opc/sourcePackage.js";
import {
  resolveNativeSmartArtRun,
  resolveSmartArtCachedScene,
  resolveConvertibleSmartArt,
} from "@/ooxml/word/nativeSmartArtSource.js";
import {
  addSmartArtNode,
  type SmartArtModel,
} from "@/ooxml/word/smartArtModel.js";
import {
  orderedSmartArtNodes,
  promoteSmartArtNode,
  demoteSmartArtNode,
  moveSmartArtNode,
} from "@/ooxml/word/smartArtHierarchy.js";
import { layoutSmartArtGeometry } from "@/ooxml/word/smartArtSceneGeometry.js";
import { paintCachedSmartArt } from "@/ui/canvas/canvasNativeSmartArtPainter.js";
import { drawParagraph } from "@/ui/canvas/canvasParagraphPainter.js";
import { projectDocumentLayout } from "@/layoutProjection/documentLayout.js";
import { extractPdfPages } from "../../../../scripts/extract-pdf-lines.mjs";

async function fixture(palette?: "teal" | "purple") {
  const state = insertNativeSmartArtAtSelection(
    createEditorStateFromDocument(
      createEditorDocument([createEditorParagraph("Neighbor")]),
    ),
    { layout: "orgChart", width: 320, height: 180 },
  );
  const p = getParagraphs(state)[0]!;
  const offset = p.runs.findIndex((r) => r.kind === "nativeSmartArt");
  const start = p.runs.slice(0, offset).reduce((n, r) => n + r.text.length, 0);
  const colored = palette
    ? setNativeSmartArtPalette(
        {
          ...state,
          selection: {
            anchor: paragraphOffsetToPosition(p, start),
            focus: paragraphOffsetToPosition(p, start + 1),
          },
        },
        { palette },
      )
    : state;
  const buffer = await exportEditorDocumentToDocx(colored.document);
  const doc = await attachDocxSourcePackage(
    await importDocxToEditorDocument(buffer),
    buffer,
  );
  const sourcePackage = doc.sourcePackage!;
  const run = getDocumentParagraphs(doc)
    .flatMap((p) => p.runs)
    .find((r) => r.kind === "opaque" && r.opaque.objectKind === "diagram");
  if (!run || run.kind !== "opaque") throw Error("No imported diagram");
  return { buffer, doc, source: sourcePackage, run: run.opaque };
}

/** Build an independent foreign-style persisted scene with an intentionally
 * unknown layout definition and decorative arrow. No external test document
 * or licensed shape definition is copied. */
async function foreignCacheFixture() {
  const base = createEditorDocument([
    createEditorParagraph("Surrounding text"),
  ]);
  const state = insertNativeSmartArtAtSelection(
    createEditorStateFromDocument({
      ...base,
      design: {
        themeId: "office",
        themeData: {
          colors: { accent1: "#336699" },
          fonts: { minor: { minorHAnsi: "Calibri" } },
        },
      },
    }),
    { layout: "orgChart", width: 320, height: 180 },
  );
  const zip = await JSZip.loadAsync(
    await exportEditorDocumentToDocx(state.document),
  );
  const cachePath = "word/diagrams/drawing1.xml",
    dataPath = "word/diagrams/data1.xml",
    layoutPath = "word/diagrams/layout1.xml";
  const original = await zip.file(cachePath)!.async("string");
  const ids = Array.from(
    original.matchAll(/<dsp:sp modelId="([^"]+)"/g),
    (m) => m[1]!,
  );
  expect(ids).toHaveLength(7);
  const E = 9525;
  function shape(
    id: string,
    ordinal: number,
    x: number,
    y: number,
    w: number,
    h: number,
    preset: string,
    text?: string,
  ) {
    const fill = text
      ? '<a:schemeClr val="accent1"/>'
      : '<a:schemeClr val="accent1"><a:tint val="50000"/></a:schemeClr>';
    return `<dsp:sp modelId="${id}"><dsp:nvSpPr><dsp:cNvPr id="${ordinal}" name="Fixture ${ordinal}"/><dsp:cNvSpPr/></dsp:nvSpPr><dsp:spPr><a:xfrm><a:off x="${x * E}" y="${y * E}"/><a:ext cx="${w * E}" cy="${h * E}"/></a:xfrm><a:prstGeom prst="${preset}"><a:avLst/></a:prstGeom><a:solidFill>${fill}</a:solidFill><a:ln w="9525">${text ? '<a:solidFill><a:schemeClr val="lt1"/></a:solidFill>' : "<a:noFill/>"}</a:ln><a:effectLst/></dsp:spPr>${text ? `<dsp:style><a:effectRef idx="0"/><a:fontRef idx="minor"><a:schemeClr val="lt1"/></a:fontRef></dsp:style><dsp:txBody><a:bodyPr anchor="ctr" lIns="19050" rIns="19050" tIns="19050" bIns="19050"><a:noAutofit/></a:bodyPr><a:lstStyle/><a:p><a:pPr algn="ctr"/><a:r><a:rPr sz="1200"/><a:t>${text}</a:t></a:r></a:p></dsp:txBody>` : ""}</dsp:sp>`;
  }
  const labels = ["Alpha", "Beta", "Gamma", "Delta"];
  const cache = `<dsp:drawing xmlns:dsp="http://schemas.microsoft.com/office/drawing/2008/diagram" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><dsp:spTree><dsp:nvGrpSpPr><dsp:cNvPr id="0" name="Fixture"/><dsp:cNvGrpSpPr/></dsp:nvGrpSpPr><dsp:grpSpPr/>${shape(ids[0]!, 1, 6, 30, 300, 120, "rightArrow")}${labels.map((label, i) => shape(ids[3 + i]!, 2 + i, 10 + i * 74, 58, 65, 64, "roundRect", label)).join("")}</dsp:spTree></dsp:drawing>`;
  zip.file(cachePath, cache);
  for (const path of [dataPath, layoutPath])
    zip.file(
      path,
      (await zip.file(path)!.async("string")).replaceAll(
        "urn:oasis-editor:smartart:orgChart",
        "urn:fixture:unrecognized-layout",
      ),
    );
  const input = await zip.generateAsync({ type: "arraybuffer" });
  const doc = await attachDocxSourcePackage(
    await importDocxToEditorDocument(input),
    input,
  );
  const r = getDocumentParagraphs(doc)
    .flatMap((p) => p.runs)
    .find((r) => r.kind === "opaque" && r.opaque.objectKind === "diagram");
  if (!r || r.kind !== "opaque") throw Error("missing fixture diagram");
  return {
    doc,
    run: r.opaque,
    source: doc.sourcePackage!,
    cachePath,
    cache,
    labels,
    input,
  };
}

describe("source-backed SmartArt preview", () => {
  it("reopens root and subtree moves in canonical DFS order and retains exact source bytes", async () => {
    const data = createDefaultSmartArtData({ width: 380, height: 220 });
    let model: SmartArtModel = { ...data.model, palette: "teal" };
    model = addSmartArtNode(model, {
      id: "nested",
      parentId: "2",
      text: "Nested",
    });
    model = promoteSmartArtNode(model, "2");
    model = moveSmartArtNode(model, "2", "up");
    model = demoteSmartArtNode(model, "1");
    model = moveSmartArtNode(model, "4", "up");
    const expected = [
      ["First", 0],
      ["Nested", 1],
      ["Headings", 1],
      ["Third", 2],
      ["Second", 2],
    ];
    const outline = orderedSmartArtNodes(model);
    expect(outline.map(({ node, depth }) => [node.text, depth])).toEqual(
      expected,
    );
    expect(
      layoutSmartArtGeometry(model, data.width, data.height).nodes.map(
        (n) => model.nodes.get(n.id)?.text,
      ),
    ).toEqual(expected.map((v) => v[0]));
    const paragraph = createEditorParagraphFromRuns([
      { text: "\uFFFC", nativeSmartArt: { ...data, model } },
    ]);
    const buffer = await exportEditorDocumentToDocx(
      createEditorDocument([paragraph]),
    );
    const doc = await attachDocxSourcePackage(
      await importDocxToEditorDocument(buffer),
      buffer,
    );
    const run = getDocumentParagraphs(doc)
      .flatMap((p) => p.runs)
      .find((r) => r.kind === "opaque" && r.opaque.objectKind === "diagram");
    if (run?.kind !== "opaque") throw Error("No imported diagram");
    const recovered = resolveConvertibleSmartArt(doc.sourcePackage, run.opaque);
    if (!recovered) throw Error("Reordered diagram failed strict recognition");
    expect(
      orderedSmartArtNodes(recovered.diagram.model).map(({ node, depth }) => [
        node.text,
        depth,
      ]),
    ).toEqual(expected);
    expect(recovered.diagram.model.palette).toBe("teal");
    const cached = resolveSmartArtCachedScene(doc.sourcePackage, run.opaque);
    expect(
      cached?.shapes
        .filter((shape) => shape.text)
        .map(
          (shape) => recovered.diagram.model.nodes.get(shape.logicalId)?.text,
        ),
    ).toEqual(expected.map((v) => v[0]));
    const original = await JSZip.loadAsync(buffer);
    const preserved = await JSZip.loadAsync(
      await exportEditorDocumentToDocxPreservingSource(doc),
    );
    for (const part of ["data", "layout", "style", "colors", "drawing"]) {
      const path = `word/diagrams/${part}1.xml`;
      expect(await preserved.file(path)!.async("string")).toBe(
        await original.file(path)!.async("string"),
      );
    }
    const base = createEditorStateFromDocument(doc);
    const ip = getParagraphs(base)[0]!;
    const selection = {
      ...base,
      selection: {
        anchor: paragraphOffsetToPosition(ip, 0),
        focus: paragraphOffsetToPosition(ip, 1),
      },
    };
    expect(canConvertSelectedImportedSmartArt(selection)).toBe(true);
    expect(
      moveNativeSmartArtNode(selection, { nodeId: "2", direction: "up" }),
    ).toBe(selection);
  });

  it("reopens an exact authored palette, preserves it unchanged and rejects tampered definitions", async () => {
    const { buffer, doc, source, run } = await fixture("teal");
    expect(resolveConvertibleSmartArt(source, run)?.diagram.model.palette).toBe(
      "teal",
    );
    const scene = resolveSmartArtCachedScene(source, run);
    expect(scene?.shapes.some((shape) => shape.fill === "#087E83")).toBe(true);
    const original = await JSZip.loadAsync(buffer);
    const output = await JSZip.loadAsync(
      await exportEditorDocumentToDocxPreservingSource(doc),
    );
    for (const name of ["data", "layout", "style", "colors", "drawing"]) {
      const path = `word/diagrams/${name}1.xml`;
      expect(await output.file(path)!.async("string")).toBe(
        await original.file(path)!.async("string"),
      );
    }
    const colorsPath = "word/diagrams/colors1.xml";
    original.file(
      colorsPath,
      (await original.file(colorsPath)!.async("string")).replace(
        "087E83",
        "FF0000",
      ),
    );
    const tampered = await original.generateAsync({ type: "arraybuffer" });
    const changed = await attachDocxSourcePackage(
      await importDocxToEditorDocument(tampered),
      tampered,
    );
    const changedRun = getDocumentParagraphs(changed)
      .flatMap((p) => p.runs)
      .find((r) => r.kind === "opaque" && r.opaque.objectKind === "diagram");
    if (changedRun?.kind !== "opaque") throw Error("Missing diagram");
    expect(
      resolveConvertibleSmartArt(changed.sourcePackage, changedRun.opaque),
    ).toBeUndefined();
  });
  it("projects the actual logical tree and preserves the exact source bytes", async () => {
    const { buffer, doc, source, run } = await fixture();
    const projected = resolveNativeSmartArtRun(source, run);
    expect(projected?.model.layout).toBe("orgChart");
    expect(projected?.model.nodes.get("1")?.children).toEqual(["2", "3", "4"]);
    expect(projected?.width).toBe(320);
    expect(projected?.height).toBe(180);
    const original = await JSZip.loadAsync(buffer);
    const rebuilt = await JSZip.loadAsync(
      await exportEditorDocumentToDocxPreservingSource(doc),
    );
    for (const name of ["data", "layout", "style", "colors", "drawing"]) {
      const path = `word/diagrams/${name}1.xml`;
      expect(await rebuilt.file(path)?.async("string")).toBe(
        await original.file(path)?.async("string"),
      );
    }
  });

  it("projects a minimized Word-style two-part diagram with a default layout category", async () => {
    const { buffer } = await fixture();
    const zip = await JSZip.loadAsync(buffer);
    const dataPath = "word/diagrams/data1.xml";
    const layoutPath = "word/diagrams/layout1.xml";
    const uri = "urn:microsoft.com/office/officeart/2005/8/layout/default";
    const data = (await zip.file(dataPath)!.async("string"))
      .replace(
        'loTypeId="urn:oasis-editor:smartart:orgChart"',
        `loTypeId="${uri}" loCatId="list"`,
      )
      .replace(/<dgm:extLst>.*?<\/dgm:extLst>/, "");
    const layout = (await zip.file(layoutPath)!.async("string")).replace(
      "urn:oasis-editor:smartart:orgChart",
      uri,
    );
    zip.file(dataPath, data);
    zip.file(layoutPath, layout);
    const storyPath = "word/document.xml";
    zip.file(
      storyPath,
      (await zip.file(storyPath)!.async("string")).replace(
        / r:(?:qs|cs)="[^"]+"/g,
        "",
      ),
    );
    const relPath = "word/_rels/document.xml.rels";
    zip.file(
      relPath,
      (await zip.file(relPath)!.async("string")).replace(
        /<Relationship\b[^>]*Type="[^"]*\/diagram(?:QuickStyle|Colors|Drawing)"[^>]*\/>/g,
        "",
      ),
    );
    const contentPath = "[Content_Types].xml";
    zip.file(
      contentPath,
      (await zip.file(contentPath)!.async("string")).replace(
        /<Override\b[^>]*PartName="\/word\/diagrams\/(?:style|colors|drawing)1.xml"[^>]*\/>/g,
        "",
      ),
    );
    zip.remove("word/diagrams/style1.xml");
    zip.remove("word/diagrams/colors1.xml");
    zip.remove("word/diagrams/drawing1.xml");
    const input = await zip.generateAsync({ type: "arraybuffer" });
    const doc = await attachDocxSourcePackage(
      await importDocxToEditorDocument(input),
      input,
    );
    const run = getDocumentParagraphs(doc)
      .flatMap((p) => p.runs)
      .find((r) => r.kind === "opaque" && r.opaque.objectKind === "diagram");
    if (!run || run.kind !== "opaque") throw Error("No imported diagram");
    expect(
      resolveNativeSmartArtRun(doc.sourcePackage, run.opaque)?.model.layout,
    ).toBe("list");
    expect(
      resolveConvertibleSmartArt(doc.sourcePackage, run.opaque),
    ).toBeUndefined();
    const output = await JSZip.loadAsync(
      await exportEditorDocumentToDocxPreservingSource(doc),
    );
    expect(await output.file(dataPath)?.async("string")).toBe(data);
    expect(await output.file(layoutPath)?.async("string")).toBe(layout);
  });

  it("does not guess owner, follow external or wrong-type relationships, or interpret mismatched layout", async () => {
    const { source, run } = await fixture();
    expect(
      resolveNativeSmartArtRun(
        {
          ...source,
          opaqueObjects: [...source.opaqueObjects!, ...source.opaqueObjects!],
        },
        run,
      ),
    ).toBeUndefined();
    const owner = source.parts[source.mainDocumentPart]!;
    const dm = owner.relationships!.find((r) =>
      r.type.endsWith("/diagramData"),
    )!;
    for (const replacement of [
      {
        ...dm,
        targetMode: "External" as const,
        target: "https://example.invalid/data.xml",
      },
      { ...dm, type: "wrong" },
      { ...dm, resolvedTarget: "word/diagrams/layout1.xml" },
    ]) {
      const modified = {
        ...source,
        parts: {
          ...source.parts,
          [source.mainDocumentPart]: {
            ...owner,
            relationships: owner.relationships!.map((r) =>
              r.id === dm.id ? replacement : r,
            ),
          },
        },
      };
      expect(resolveNativeSmartArtRun(modified, run)).toBeUndefined();
    }
    const layout = source.parts["word/diagrams/layout1.xml"]!;
    expect(
      resolveNativeSmartArtRun(
        {
          ...source,
          parts: {
            ...source.parts,
            [layout.path]: {
              ...layout,
              data: layout.data.replace(
                "urn:oasis-editor:smartart:orgChart",
                "urn:oasis-editor:smartart:cycle",
              ),
            },
          },
        },
        run,
      ),
    ).toBeUndefined();
  });

  it("converts an exact authored source to an editable run and exports its changed data without losing surrounding text", async () => {
    const { doc, source, run } = await fixture();
    expect(resolveConvertibleSmartArt(source, run)).toBeDefined();
    const base = createEditorStateFromDocument(doc);
    const paragraph = getParagraphs(base)[0]!;
    let offset = 0;
    for (const r of paragraph.runs) {
      if (r.kind === "opaque") break;
      offset += r.text.length;
    }
    const selected = {
      ...base,
      selection: {
        anchor: paragraphOffsetToPosition(paragraph, offset),
        focus: paragraphOffsetToPosition(paragraph, offset + 1),
      },
    };
    expect(canConvertSelectedImportedSmartArt(selected)).toBe(true);
    const converted = convertSelectedImportedSmartArt(selected);
    expect(converted.document.opaqueDeletionIntents).toHaveLength(1);
    expect(
      getParagraphs(converted)[0]!.runs.some(
        (r) => r.kind === "nativeSmartArt",
      ),
    ).toBe(true);
    const edited = setNativeSmartArtNodeText(converted, {
      nodeId: "1",
      text: "Diretoria",
    });
    const buffer = await exportEditorDocumentToDocxPreservingSource(
      edited.document,
    );
    const zip = await JSZip.loadAsync(buffer);
    expect(
      await zip.file("word/diagrams/data2.xml")?.async("string"),
    ).toContain("Diretoria");
    expect(await zip.file("word/document.xml")?.async("string")).toContain(
      "Neighbor",
    );
    const again = await captureDocxSourcePackage(buffer);
    expect(
      again.opaqueObjects?.filter((o) => o.kind === "diagram"),
    ).toHaveLength(1);
    expect(again.opaqueObjects?.[0]?.partPaths).toContain(
      "word/diagrams/data2.xml",
    );
    expect(again.opaqueObjects?.[0]?.partPaths).toContain(
      "word/diagrams/drawing2.xml",
    );
    expect(
      await zip.file("word/diagrams/drawing2.xml")?.async("string"),
    ).toContain("Diretoria");
    expect(await zip.file("word/diagrams/drawing1.xml")?.async("string")).toBe(
      source.parts["word/diagrams/drawing1.xml"]?.data,
    );
  });

  it("reopens an edited canonical graph with arbitrary node IDs and fractional dimensions", async () => {
    let state = insertNativeSmartArtAtSelection(
      createEditorStateFromDocument(
        createEditorDocument([createEditorParagraph("Neighbor")]),
      ),
      { layout: "pyramid" },
    );
    const paragraph = getParagraphs(state)[0]!;
    const offset = paragraph.runs
      .slice(
        0,
        paragraph.runs.findIndex((r) => r.kind === "nativeSmartArt"),
      )
      .reduce((n, r) => n + r.text.length, 0);
    state = {
      ...state,
      selection: {
        anchor: paragraphOffsetToPosition(paragraph, offset),
        focus: paragraphOffsetToPosition(paragraph, offset + 1),
      },
    };
    state = addNativeSmartArtShape(state, {
      id: "custom-node",
      parentId: "1",
      insertAt: 0,
      text: "New <node> & label",
    });
    state = setNativeSmartArtNodeText(state, { nodeId: "2", text: "" });
    state = resizeSelectedNativeSmartArtTo(state, {
      width: 331.123456,
      height: 201.654321,
    });
    const buffer = await exportEditorDocumentToDocx(state.document);
    const doc = await attachDocxSourcePackage(
      await importDocxToEditorDocument(buffer),
      buffer,
    );
    const run = getDocumentParagraphs(doc)
      .flatMap((p) => p.runs)
      .find((r) => r.kind === "opaque");
    if (!run || run.kind !== "opaque") throw Error("No imported diagram");
    const editable = resolveConvertibleSmartArt(doc.sourcePackage, run.opaque);
    expect(editable?.diagram.model.nodes.get("2")?.text).toBe(
      "New <node> & label",
    );
    expect(editable?.diagram.model.nodes.get("3")?.text).toBeUndefined();
    expect(editable?.diagram.width).toBeCloseTo(331.123456, 3);
  });

  it("rejects a foreign drawing cache while retaining the source preview", async () => {
    const { source, run } = await fixture();
    const path = "word/diagrams/drawing1.xml";
    const changed = structuredClone(source);
    changed.parts[path]!.data = changed.parts[path]!.data.replace(
      "SmartArt node",
      "Foreign node",
    );
    expect(resolveNativeSmartArtRun(changed, run)).toBeDefined();
    expect(resolveConvertibleSmartArt(changed, run)).toBeUndefined();
  });

  it("rejects noncanonical source style instead of discarding it", async () => {
    const { source, run } = await fixture();
    const part = source.parts["word/diagrams/style1.xml"]!;
    const modified = {
      ...source,
      parts: {
        ...source.parts,
        [part.path]: {
          ...part,
          data: part.data.replace("Oasis basic", "Custom style"),
        },
      },
    };
    expect(resolveNativeSmartArtRun(modified, run)).toBeDefined();
    expect(resolveConvertibleSmartArt(modified, run)).toBeUndefined();
  });

  it("paints the independently persisted scene, not the unknown logical layout", async () => {
    const { doc, run, source, cachePath, cache, labels } =
      await foreignCacheFixture();
    expect(resolveNativeSmartArtRun(source, run)).toBeUndefined();
    expect(resolveConvertibleSmartArt(source, run)).toBeUndefined();
    const scene = resolveSmartArtCachedScene(source, run);
    expect(scene?.shapes).toHaveLength(5);
    expect(scene?.shapes[0]?.text).toBeUndefined();
    expect(scene?.shapes[0]?.fill).toBe("#BEC6D4");
    expect(scene?.shapes[0]?.path[0]).toEqual({ type: "move", x: 6, y: 60 });
    expect(scene?.shapes[1]?.fill).toBe("#336699");
    expect(scene?.shapes[1]?.stroke).toBe("#FFFFFF");
    expect(scene?.shapes[1]?.path.some((p) => p.type === "cubic")).toBe(true);
    expect(scene?.shapes[1]?.text?.paragraphs[0]).toMatchObject({
      text: "Alpha",
      family: "Calibri",
      size: 16,
      color: "#FFFFFF",
    });
    const moved = resolveSmartArtCachedScene(source, {
      ...run,
      width: 160,
      height: 90,
    });
    expect(moved?.shapes[0]?.path[0]).toEqual({ type: "move", x: 3, y: 30 });
    expect(moved?.shapes[1]?.text?.paragraphs[0]?.size).toBe(8);
    const themed = resolveSmartArtCachedScene(source, run, {
      colors: { accent1: "#CC3300" },
      fonts: { minor: { minorHAnsi: "Arial" } },
    });
    expect(themed?.shapes[1]?.fill).toBe("#CC3300");
    expect(themed?.shapes[1]?.text?.paragraphs[0]?.family).toBe("Arial");
    const fillText = vi.fn(),
      bezierCurveTo = vi.fn(),
      fills: string[] = [];
    const ctx = new Proxy({} as CanvasRenderingContext2D, {
      get: (_t, key) =>
        key === "fillText"
          ? fillText
          : key === "bezierCurveTo"
            ? bezierCurveTo
            : () => undefined,
      set: (_t, key, value) => {
        if (key === "fillStyle") fills.push(value as string);
        return true;
      },
    });
    paintCachedSmartArt(ctx, scene!, 0, 0);
    expect(fills).toContain("#336699");
    expect(bezierCurveTo).toHaveBeenCalled();
    expect(fillText.mock.calls.map((c) => c[0])).toEqual(labels);
    const pdf = await (await exportEditorDocumentToPdfBlob(doc)).arrayBuffer();
    const text = extractPdfPages(Buffer.from(pdf))
      .flatMap((p) => p.lines.map((line) => line.text))
      .join(" ");
    for (const label of labels) expect(text).toContain(label);
    expect(text).not.toContain("Headings");
    const reexport = await JSZip.loadAsync(
      await exportEditorDocumentToDocxPreservingSource(doc),
    );
    expect(await reexport.file(cachePath)?.async("string")).toBe(cache);
  }, 20000);

  it("rejects an unsupported cached scene as a whole and does not follow a substituted relationship", async () => {
    const { source, run, cachePath } = await foreignCacheFixture();
    for (const mutate of [
      (xml: string) => xml.replace('prst="rightArrow"', 'prst="cloud"'),
      (xml: string) => xml.replace("<a:xfrm>", '<a:xfrm rot="60000">'),
      (xml: string) =>
        xml.replace(
          "<a:effectLst/>",
          "<a:effectLst><a:outerShdw/></a:effectLst>",
        ),
      (xml: string) =>
        xml.replace(
          "<a:avLst/>",
          '<a:avLst><a:gd name="adj" fmla="val 60000"/></a:avLst>',
        ),
      (xml: string) => xml.replace(/modelId="[^"]+"/, 'modelId="not-in-data"'),
      (xml: string) => xml.replace("<a:noFill/>", "<a:gradFill/>"),
    ]) {
      const changed = structuredClone(source);
      changed.parts[cachePath]!.data = mutate(changed.parts[cachePath]!.data);
      expect(resolveSmartArtCachedScene(changed, run)).toBeUndefined();
    }
    const changed = structuredClone(source);
    const drawingRel = changed.parts[
      changed.mainDocumentPart
    ]!.relationships!.find((r) => r.type.endsWith("/diagramDrawing"))!;
    drawingRel.targetMode = "External";
    expect(resolveSmartArtCachedScene(changed, run)).toBeUndefined();
  });

  it("renders actual imported node labels in Canvas and vector PDF instead of a placeholder", async () => {
    const { doc } = await fixture();
    const state = createEditorStateFromDocument(doc);
    const layout = projectDocumentLayout(doc);
    const block = layout.pages[0]!.blocks[0]!;
    const fillText = vi.fn();
    const ctx = new Proxy({} as CanvasRenderingContext2D, {
      get: (_target, key) =>
        key === "fillText"
          ? fillText
          : key === "measureText"
            ? () => ({ width: 8 })
            : key === "font" || key === "fillStyle" || key === "strokeStyle"
              ? ""
              : key === "canvas"
                ? { width: 800, height: 1000 }
                : () => undefined,
      set: () => true,
    });
    drawParagraph(
      ctx,
      block.sourceBlock as never,
      block.layout!.lines,
      state,
      100,
      0,
      () => undefined,
      {} as never,
      0,
    );
    const labels = fillText.mock.calls.map((call) => call[0]);
    expect(labels).toEqual(
      expect.arrayContaining(["Headings", "First", "Second", "Third"]),
    );
    expect(labels).not.toContain("Preserved diagram");
    const pdf = await (await exportEditorDocumentToPdfBlob(doc)).arrayBuffer();
    const pages = extractPdfPages(Buffer.from(pdf));
    const text = pages
      .flatMap((p) => p.lines.map((line) => line.text))
      .join(" ");
    for (const label of ["Headings", "First", "Second", "Third", "Neighbor"])
      expect(text).toContain(label);
  }, 20000);
});
