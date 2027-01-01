import JSZip from "jszip";
import { describe, expect, it, vi } from "vitest";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import { setSectionTextDirection } from "@/core/commands/pageSetup.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import { importDocxInWorker } from "@/import/docx/importDocxInWorker.js";
import { exportEditorDocumentToPdf } from "@/export/pdf/exportEditorDocumentToPdf.js";
import { OasisPdfWriter } from "@/export/pdf/OasisPdfWriter.js";
import { projectDocumentLayout } from "@/layoutProjection/index.js";
import { buildCanvasLayoutSnapshot } from "@/ui/canvas/CanvasLayoutSnapshot.js";
import { computeCanvasSelectionGeometry } from "@/ui/canvas/CanvasSelectionGeometry.js";
import { resolveCanvasSurfaceHitAtPoint } from "@/ui/canvas/CanvasHitTestService.js";

describe("vertical sections", () => {
  it.each([
    ["tbRl", 90, 720, 96, 1],
    ["btLr", -90, 96, 960, -1],
  ] as const)(
    "uses the %s direction for DOCX, hit testing and PDF",
    async (direction, angle, x, y, sign) => {
      const doc = createEditorDocument([createEditorParagraph("ABC")]);
      doc.sections![0]!.header = [createEditorParagraph("Header")];
      doc.sections![0]!.textDirection = direction;
      const imported = await importDocxInWorker(
        await exportEditorDocumentToDocx(doc),
      );
      expect(imported.sections![0]!.textDirection).toBe(direction);
      const state = createEditorStateFromDocument(imported);
      const layout = projectDocumentLayout(imported);
      const surface = document.createElement("div");
      const page = document.createElement("div");
      page.dataset.renderer = "canvas";
      page.dataset.pageIndex = "0";
      page.getBoundingClientRect = () => new DOMRect(0, 0, 816, 1056);
      surface.append(page);
      const snapshot = buildCanvasLayoutSnapshot({
        surface,
        state,
        documentLayout: layout,
      })!;
      const body = snapshot.paragraphs.find((p) => p.zone === "main")!;
      expect(snapshot.paragraphs[0]!.verticalMode).toBeUndefined();
      const [first, second, third] = body.lines[0]!.slots;
      expect(first!.top).toBeCloseTo(y);
      expect(first!.left + (sign === 1 ? first!.caretWidth! : 0)).toBeCloseTo(
        x,
      );
      expect((second!.top - first!.top) * sign).toBeGreaterThan(0);
      const hit = resolveCanvasSurfaceHitAtPoint({
        snapshot,
        state,
        clientX: second!.left + second!.caretWidth! / 2,
        clientY: second!.top,
      });
      expect(hit?.paragraphOffset).toBe(1);
      state.selection.focus = { ...state.selection.anchor, offset: 2 };
      const selection = computeCanvasSelectionGeometry(snapshot, state);
      expect(selection.selectionBoxes[0]!.height).toBeCloseTo(
        Math.abs(third!.top - first!.top),
      );
      expect(selection.caretBox.width).toBeCloseTo(third!.caretWidth!);
      const rotate = vi.spyOn(OasisPdfWriter.prototype, "rotateAbout");
      try {
        await exportEditorDocumentToPdf(imported);
        expect(rotate).toHaveBeenCalledTimes(1);
        expect(rotate.mock.calls[0]![3]).toBe(angle);
      } finally {
        rotate.mockRestore();
      }
      const cleared = setSectionTextDirection(state, null);
      const output = await JSZip.loadAsync(
        await exportEditorDocumentToDocxPreservingSource(cleared.document),
      );
      expect(
        await output.file("word/document.xml")!.async("string"),
      ).not.toContain("w:textDirection");
    },
  );
});
