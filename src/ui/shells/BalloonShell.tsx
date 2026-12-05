import { For, Show, createEffect, createMemo, createSignal, onCleanup, onMount, type JSX } from "solid-js";
import { isSelectionCollapsed } from "@/core/selection.js";
import { useI18n } from "@/i18n/I18nContext.js";
import { createToolbarApi } from "@/ui/components/Toolbar/state/createToolbarApi.js";
import { ToolbarItemRenderer } from "@/ui/components/Toolbar/renderers/ToolbarItemRenderer.js";
import { OASIS_TOOLBAR_ITEMS } from "@/ui/components/Toolbar/presets/builtinToolbarIds.js";
import "@/ui/components/Toolbar/toolbar.css";
import { OasisEditorEditor } from "@/ui/OasisEditorEditor.js";
import type { ShellProps } from "./DocumentShell.js";
import { PluginUiHost } from "@/ui/components/PluginUi/PluginUiHost.js";

const balloonItems = new Set<string>([
  OASIS_TOOLBAR_ITEMS.bold,
  OASIS_TOOLBAR_ITEMS.italic,
  OASIS_TOOLBAR_ITEMS.underlineControl,
  OASIS_TOOLBAR_ITEMS.strike,
  OASIS_TOOLBAR_ITEMS.color,
  OASIS_TOOLBAR_ITEMS.highlight,
  OASIS_TOOLBAR_ITEMS.link,
]);

export function BalloonShell(props: ShellProps): JSX.Element {
  const api = createToolbarApi(props.toolbarHost, useI18n());
  const [registryVersion, setRegistryVersion] = createSignal(0);
  // Entering this shell is itself an explicit request to see contextual tools.
  const [engaged, setEngaged] = createSignal(true);
  const [position, setPosition] = createSignal<{ left: number; top: number } | null>(null);
  let stage: HTMLElement | undefined;
  let toolbar: HTMLDivElement | undefined;
  let frame: number | undefined;
  const [manualPosition, setManualPosition] = createSignal<{ left: number; top: number } | null>(null);
  const [dragging, setDragging] = createSignal(false);
  let drag: { id: number; x: number; y: number; left: number; top: number } | undefined;

  const items = createMemo(() => {
    registryVersion();
    return props.toolbarRegistry.getOrdered().filter(item => balloonItems.has(item.id));
  });
  const visible = (): boolean =>
    props.showChrome && props.showToolbar && !props.isReadOnly &&
    engaged() && items().length > 0 &&
    !props.overlays.selectedImageBox() && !props.overlays.selectedTextBoxBox() &&
    (isSelectionCollapsed(props.state.selection)
      ? props.overlays.caretBox().visible
      : props.overlays.selectionBoxes().length > 0);

  // The canvas owns selection and caret geometry. DOM rectangles include zoom
  // and scroll, even though native window.getSelection() is empty.
  const updatePosition = (): void => {
    if (!visible() || !stage || !toolbar) {
      setPosition(null);
      return;
    }
    const viewport = stage.querySelector('[data-testid="editor-editor"]');
    if (!viewport) {
      setPosition(null);
      return;
    }
    const bounds = viewport.getBoundingClientRect();
    const origin = stage.getBoundingClientRect();
    const pinned = manualPosition();
    if (pinned) {
      // Manual placement stays within the editor viewport as the caret moves.
      const gap = 8;
      const minLeft = bounds.left - origin.left + gap;
      const minTop = bounds.top - origin.top + gap;
      const maxLeft = bounds.right - origin.left - toolbar.offsetWidth - gap;
      const maxTop = bounds.bottom - origin.top - toolbar.offsetHeight - gap;
      setPosition({
        left: Math.max(minLeft, Math.min(pinned.left, maxLeft)),
        top: Math.max(minTop, Math.min(pinned.top, maxTop)),
      });
      return;
    }
    const collapsed = isSelectionCollapsed(props.state.selection);
    const anchors = collapsed
      ? Array.from(stage.querySelectorAll(".oasis-editor-caret"))
      : Array.from(stage.querySelectorAll('[data-testid="editor-selection-box"]'));
    const rects = anchors
      .map(el => el.getBoundingClientRect())
      .filter(rect => rect.bottom > bounds.top && rect.top < bounds.bottom &&
        rect.right > bounds.left && rect.left < bounds.right);
    const first = rects[0];
    if (!first) {
      setPosition(null);
      return;
    }
    const width = toolbar.offsetWidth;
    const height = toolbar.offsetHeight;
    const gap = 8;
    const anchor = (Math.max(first.left, bounds.left) + Math.min(first.right, bounds.right)) / 2;
    const page = Array.from(stage.querySelectorAll('[data-testid="editor-page"]'))
      .map(el => el.getBoundingClientRect())
      .find(rect => first.top >= rect.top && first.top < rect.bottom &&
        anchor >= rect.left && anchor <= rect.right);
    const minLeft = Math.max(bounds.left, page?.left ?? bounds.left) + gap;
    const maxRight = Math.min(bounds.right, page?.right ?? bounds.right) - gap;
    const left = maxRight - minLeft >= width
      ? Math.max(minLeft, Math.min(anchor - width / 2, maxRight - width))
      : Math.max(bounds.left + gap, Math.min(anchor - width / 2, bounds.right - width - gap));
    const above = first.top - height - gap;
    const below = first.bottom + gap;
    const top = Math.max(bounds.top + gap, Math.min(
      above >= bounds.top + gap ? above : below,
      bounds.bottom - height - gap,
    ));
    setPosition({ left: left - origin.left, top: top - origin.top });
  };
  const schedulePosition = (): void => {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      frame = undefined;
      updatePosition();
    });
  };

  const resetPosition = (): void => {
    setManualPosition(null);
    schedulePosition();
  };

  const startDrag: JSX.EventHandler<HTMLButtonElement, PointerEvent> = event => {
    const current = position();
    if (!current || !event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, ...current };
    setDragging(true);
  };
  const moveDrag: JSX.EventHandler<HTMLButtonElement, PointerEvent> = event => {
    if (!drag || drag.id !== event.pointerId) return;
    event.preventDefault();
    setManualPosition({
      left: drag.left + event.clientX - drag.x,
      top: drag.top + event.clientY - drag.y,
    });
    updatePosition();
  };
  const endDrag: JSX.EventHandler<HTMLButtonElement, PointerEvent> = event => {
    if (drag?.id !== event.pointerId) return;
    drag = undefined;
    setDragging(false);
    if (manualPosition()) setManualPosition(position());
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const moveByKeyboard: JSX.EventHandler<HTMLButtonElement, KeyboardEvent> = event => {
    const current = position();
    if (!current) return;
    const step = event.shiftKey ? 32 : 8;
    const directions: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0], ArrowRight: [step, 0],
      ArrowUp: [0, -step], ArrowDown: [0, step],
    };
    const delta = directions[event.key];
    if (!delta) return;
    event.preventDefault();
    event.stopPropagation();
    setManualPosition({ left: current.left + delta[0], top: current.top + delta[1] });
    updatePosition();
    setManualPosition(position());
  };

  createEffect(() => {
    manualPosition();
    if (!visible()) {
      setPosition(null);
      drag = undefined;
      setDragging(false);
    }
    props.overlays.selectionBoxes();
    props.overlays.caretBox();
    props.layout.zoomFactor?.();
    schedulePosition();
  });
  onMount(() => {
    const unsubscribe = props.toolbarRegistry.onChange(() => setRegistryVersion(v => v + 1));
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      // Existing dropdowns use a portal outside the shell. Leave the balloon
      // mounted while its menu is in use.
      if (target.closest(".oasis-editor-portal-theme")) return;
      setEngaged(Boolean(stage?.contains(target)));
    };
    const onFocusIn = (event: FocusEvent): void => {
      if (event.target instanceof Element && stage?.contains(event.target)) {
        setEngaged(true);
      }
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") setEngaged(false);
      else if (event.target instanceof Element &&
        event.target.matches('[data-testid="editor-input"]') && stage?.contains(event.target)) {
        setEngaged(true);
      }
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", schedulePosition, true);
    window.addEventListener("resize", schedulePosition);
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(schedulePosition) : undefined;
    if (stage) observer?.observe(stage);
    schedulePosition();
    onCleanup(() => {
      unsubscribe();
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("keydown", onKeyDown);
      observer?.disconnect();
      window.removeEventListener("scroll", schedulePosition, true);
      window.removeEventListener("resize", schedulePosition);
      if (frame !== undefined) cancelAnimationFrame(frame);
    });
  });

  return (
    <div class="oasis-balloon-shell">
      <PluginUiHost editor={props.runtimeEditor}>
        <div class="oasis-editor-main-container">
          <section ref={stage} class="oasis-editor-stage" style={{ padding: "0", position: "relative" }}>
            <OasisEditorEditor
              state={() => props.state}
              layout={{
                ...props.layout,
                documentLayout: props.documentLayout,
                measuredBlockHeights: () => props.measuredBlockHeights(),
                measuredParagraphLayouts: () =>
                  props.measuredParagraphLayouts(),
                viewportHeight: props.viewportHeight(),
                readOnly: props.isReadOnly,
              }}
              overlays={{
                ...props.overlays,
                toolbarHost: props.toolbarHost,
                persistenceStatus: () => props.persistenceStatus(),
              }}
              refs={props.refs}
              surfaceHandlers={props.surfaceHandlers}
              inputHandlers={props.inputHandlers}
              fileHandlers={props.fileHandlers}
            />
            <Show when={visible()}>
              <div
                ref={toolbar}
                role="toolbar"
                aria-label={api.t("toolbar.font")}
                class="oasis-editor-balloon-toolbar"
                data-testid="editor-balloon-toolbar"
                style={{
                  position: "absolute",
                  left: `${position()?.left ?? 0}px`,
                  top: `${position()?.top ?? 0}px`,
                  visibility: position() ? "visible" : "hidden",
                  "z-index": "40",
                  display: "flex",
                  "flex-wrap": "wrap",
                  "align-items": "center",
                  gap: "2px",
                  padding: "4px",
                  "max-width": "calc(100% - 16px)",
                  "box-sizing": "border-box",
                  background: "var(--oasis-toolbar-bg, #fff)",
                  border: "1px solid var(--oasis-toolbar-border, #d0d5dd)",
                  "border-radius": "8px",
                  "box-shadow": "0 4px 16px rgba(0,0,0,.18)",
                  "--oasis-dropdown-chevron-size": "12px",
                }}
                onMouseDown={event => {
                  if (!(event.target instanceof Element) ||
                    !event.target.closest("select, input, textarea, label")) {
                    event.preventDefault();
                  }
                }}
              >
                <button
                  type="button"
                  class="oasis-editor-tool-button"
                  data-testid="editor-balloon-drag"
                  aria-label={api.t("toolbar.balloonMove")}
                  title={api.t("toolbar.balloonMove")}
                  style={{
                    cursor: dragging() ? "grabbing" : "grab",
                    "touch-action": "none",
                    "user-select": "none",
                    "border-right": "1px solid var(--oasis-toolbar-border, #d0d5dd)",
                    "border-radius": "0",
                  }}
                  onPointerDown={startDrag}
                  onPointerMove={moveDrag}
                  onPointerUp={endDrag}
                  onPointerCancel={endDrag}
                  onLostPointerCapture={endDrag}
                  onKeyDown={moveByKeyboard}
                >
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                    <circle cx="5" cy="3.5" r="1.4" /><circle cx="11" cy="3.5" r="1.4" />
                    <circle cx="5" cy="8" r="1.4" /><circle cx="11" cy="8" r="1.4" />
                    <circle cx="5" cy="12.5" r="1.4" /><circle cx="11" cy="12.5" r="1.4" />
                  </svg>
                </button>
                <For each={items()}>
                  {item => <ToolbarItemRenderer item={item} api={api} />}
                </For>
                <button
                  type="button"
                  class="oasis-editor-tool-button"
                  data-testid="editor-balloon-reset-position"
                  aria-label={api.t("toolbar.balloonReset")}
                  title={api.t("toolbar.balloonReset")}
                  disabled={!manualPosition()}
                  onClick={() => { resetPosition(); api.focusEditor(); }}
                >
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M3 7a5 5 0 1 1 1.4 4.5M3 3v4h4" />
                  </svg>
                </button>
              </div>
            </Show>
          </section>
        </div>
      </PluginUiHost>
    </div>
  );
}
