import { describe, expect, it } from "vitest";
import { render } from "solid-js/web";
import { ProofingOverlay } from "@/ui/components/ProofingOverlay.js";
import type { ProofingAnnotationSegment } from "@/ui/proofing/proofingGeometry.js";

function segment(overrides: Partial<ProofingAnnotationSegment> = {}): ProofingAnnotationSegment {
  return {
    paragraphId: "p1",
    issueId: "i1",
    kind: "spelling",
    zone: "main",
    pageIndex: 0,
    startOffset: 0,
    endOffset: 5,
    left: 140,
    top: 50,
    width: 50,
    height: 20,
    baseline: 66,
    descent: 4,
    ...overrides,
  };
}

describe("ProofingOverlay", () => {
  it("renders one decorative SVG per segment with kind and paragraph metadata", () => {
    const host = document.createElement("div");
    const dispose = render(
      () =>
        ProofingOverlay({
          segments: [segment(), segment({ kind: "grammar", issueId: "i2", left: 220 })],
        }),
      host,
    );

    const root = host.firstElementChild as HTMLElement;
    expect(root.getAttribute("aria-hidden")).toBe("true");
    expect(root.style.pointerEvents).toBe("none");

    const marks = host.querySelectorAll("svg[data-testid='editor-proofing-mark']");
    expect(marks).toHaveLength(2);
    expect(marks[0]?.getAttribute("data-kind")).toBe("spelling");
    expect(marks[0]?.getAttribute("data-paragraph-id")).toBe("p1");
    expect(marks[0]?.getAttribute("data-issue-id")).toBe("i1");
    expect(marks[1]?.getAttribute("data-kind")).toBe("grammar");

    const first = marks[0] as unknown as SVGSVGElement;
    expect(first.style.left).toBe("140px");
    expect(first.style.width).toBe("50px");
    // Center y = proofingMarkY = 68; svg top = 68 - 1 - 0.5 = 66.5
    expect(first.style.top).toBe("66.5px");
    expect(first.style.pointerEvents).toBe("none");
    expect(first.getAttribute("viewBox")).toBe("0 0 50 3");

    const path = first.querySelector("path")!;
    expect(path.getAttribute("fill")).toBe("none");
    expect(path.getAttribute("stroke")).toContain("spelling-color");
    expect(path.getAttribute("d")?.startsWith("M0,")).toBe(true);
    dispose();
  });

  it("renders nothing for an empty segment list", () => {
    const host = document.createElement("div");
    const dispose = render(() => ProofingOverlay({ segments: [] }), host);
    expect(host.querySelectorAll("svg")).toHaveLength(0);
    dispose();
  });

  it("uses the grammar color variable for grammar marks", () => {
    const host = document.createElement("div");
    const dispose = render(
      () => ProofingOverlay({ segments: [segment({ kind: "grammar" })] }),
      host,
    );
    const path = host.querySelector("path")!;
    expect(path.getAttribute("stroke")).toContain("grammar-color");
    dispose();
  });
});
