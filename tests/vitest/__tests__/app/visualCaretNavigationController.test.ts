import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import type { EditorState } from "@/core/model.js";
import { createEditorNavigation } from "@/app/controllers/useEditorNavigation.js";
import { setSelection } from "@/core/commands/selection.js";
import { paragraphOffsetToPosition } from "@/core/model.js";
import type { CanvasLayoutSnapshot } from "@/ui/canvas/canvasSnapshotTypes.js";

function makeSnapshot(
  firstId: string,
  secondId: string,
): CanvasLayoutSnapshot {
  const first = {
    paragraphId: firstId,
    paragraphIndex: 0,
    zone: "main",
    pageIndex: 0,
    startOffset: 0,
    endOffset: 8,
    textLength: 8,
    left: 100,
    top: 0,
    width: 300,
    height: 32,
    lines: [
      {
        startOffset: 0,
        endOffset: 4,
        top: 0,
        height: 16,
        slots: [120, 140, 160, 180, 200].map((left, offset) => ({
          offset,
          left,
          top: 0,
          height: 16,
        })),
      },
      {
        startOffset: 4,
        endOffset: 8,
        top: 16,
        height: 16,
        slots: [120, 140].map((left, index) => ({
          offset: 4 + index,
          left,
          top: 16,
          height: 16,
        })),
      },
    ],
  };
  const second = {
    ...first,
    paragraphId: secondId,
    paragraphIndex: 1,
    top: 40,
    lines: [
      {
        startOffset: 0,
        endOffset: 4,
        top: 40,
        height: 16,
        slots: [120, 140].map((left, offset) => ({
          offset,
          left,
          top: 40,
          height: 16,
        })),
      },
    ],
  };
  return {
    surfaceRect: {
      left: 100,
      top: 0,
      width: 300,
      height: 200,
    } as DOMRect,
    paragraphs: [first, second],
    paragraphsById: new Map([
      [firstId, [first]],
      [secondId, [second]],
    ]),
  } as unknown as CanvasLayoutSnapshot;
}

function setup(emptySnapshot = false) {
  const first = createEditorParagraph("abcdefgh");
  const second = createEditorParagraph("ijkl");
  let state = createEditorStateFromDocument(
    createEditorDocument([first, second]),
  );
  const snapshot = makeSnapshot(first.id, second.id);
  const surface = {
    getBoundingClientRect: () => ({ left: 100, top: 0 }) as DOMRect,
  } as HTMLDivElement;
  const viewport = {
    clientHeight: 16,
    scrollTop: 0,
  } as HTMLDivElement;
  let preferred: number | null = null;
  const navigation = createEditorNavigation({
    state: (): EditorState => state,
    applyState: (next): void => {
      state = next;
    },
    applyTransactionalState: (producer): void => {
      state = producer(state);
    },
    surfaceRef: (): HTMLDivElement => surface,
    viewportRef: (): HTMLDivElement => viewport,
    caretBox: () => ({ left: 20, top: 0, height: 16, visible: true }),
    preferredColumnX: (): number | null => preferred,
    setPreferredColumnX: (x): void => {
      preferred = x;
    },
    clearPreferredColumn: (): void => {
      preferred = null;
    },
    resetTransactionGrouping: (): void => {},
    focusInput: (): void => {},
    documentLayout: () => ({ pages: [] }),
    canvasSnapshotProvider: {
      getCanvasLayoutSnapshot: () =>
        emptySnapshot
          ? ({ ...snapshot, paragraphs: [], paragraphsById: new Map() } as CanvasLayoutSnapshot)
          : snapshot,
      clear: (): void => {},
    },
  });
  return {
    navigation,
    state: (): EditorState => state,
    setState: (next: EditorState): void => {
      state = next;
    },
    preferred: (): number | null => preferred,
    viewport,
    first,
    second,
  };
}

describe("visual caret navigation controller (CARET-04)", () => {
  it("moves through wrapped visual lines before the next paragraph", () => {
    const fixture = setup(false);
    expect(fixture.navigation.moveVerticalSelection(1, false)).toBe(true);
    expect(fixture.state().selection.focus.paragraphId).toBe(
      fixture.first.id,
    );
    expect(fixture.state().selection.focus.offset).toBe(4);
    expect(fixture.preferred()).toBe(120);
  });

  it("falls back to paragraph routing when no visual slot is available", () => {
    const fixture = setup(true);
    expect(fixture.navigation.moveVerticalSelection(1, false)).toBe(true);
    expect(fixture.state().selection.focus.paragraphId).toBe(
      fixture.second.id,
    );
    expect(fixture.preferred()).toBe(120);
  });

  it("moves Home/End to the current visual line boundary", () => {
    const fixture = setup(false);
    expect(fixture.navigation.moveSelectionToParagraphBoundary("end", false)).toBe(
      true,
    );
    expect(fixture.state().selection.focus.paragraphId).toBe(fixture.first.id);
    expect(fixture.state().selection.focus.offset).toBe(4);
    expect(fixture.navigation.moveSelectionToParagraphBoundary("start", false)).toBe(
      true,
    );
    expect(fixture.state().selection.focus.offset).toBe(0);
  });

  it("extends to the visual line boundary without dropping the anchor", () => {
    const fixture = setup(false);
    const focus = paragraphOffsetToPosition(fixture.first, 2);
    const anchor = paragraphOffsetToPosition(fixture.first, 1);
    fixture.setState(
      setSelection(fixture.state(), { anchor, focus }),
    );
    expect(fixture.navigation.moveSelectionToParagraphBoundary("end", true)).toBe(
      true,
    );
    expect(fixture.state().selection.anchor).toEqual(anchor);
    expect(fixture.state().selection.focus.offset).toBe(4);
  });

  it("moves by a viewport for PageDown and scrolls with the caret", () => {
    const fixture = setup(false);
    expect(fixture.navigation.movePageSelection(1, false)).toBe(true);
    expect(fixture.state().selection.focus.paragraphId).toBe(
      fixture.second.id,
    );
    expect(fixture.state().selection.focus.offset).toBe(0);
    expect(fixture.viewport.scrollTop).toBe(16);
  });

  it("moves to the next visual line within a wrapped paragraph", () => {
    const fixture = setup(false);
    expect(fixture.navigation.moveVerticalSelection(1, false)).toBe(true);
    expect(fixture.state().selection.focus.paragraphId).toBe(fixture.first.id);
    expect(fixture.state().selection.focus.offset).toBe(4);
  });

  it("does not move from the focus when a vertical move should collapse", () => {
    const fixture = setup(false);
    const anchor = paragraphOffsetToPosition(fixture.first, 0);
    const focus = paragraphOffsetToPosition(fixture.first, 4);
    fixture.setState(
      setSelection(fixture.state(), { anchor, focus }),
    );
    // The visual path declines; the keyboard layer then applies the core
    // directional collapse instead of moving from the focus.
    expect(fixture.navigation.moveVerticalSelection(1, false)).toBe(false);
    expect(fixture.state().selection.focus).toEqual(focus);
  });
});
