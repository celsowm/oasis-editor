import {
  For,
  Show,
  createEffect,
  createMemo,
  createSignal,
  onMount,
  onCleanup,
  useContext,
  type JSX,
} from "solid-js";
import { compactStyleFallback } from "./styleGalleryFallback.js";
import {
  STYLE_GALLERY_CARD_WIDTH,
  STYLE_GALLERY_EXPAND_WIDTH,
  STYLE_GALLERY_BORDER_WIDTH,
  styleGallerySlots,
  visibleGalleryStyles,
} from "./styleGalleryLayout.js";
import type {
  StyleGalleryItem,
  ToolbarActionApi,
  ToolbarDocumentStyle,
} from "./schema/items.js";
import type { CommandRef } from "@/core/commands/CommandRef.js";
import { Popover } from "./primitives/Popover.js";
import { Select } from "./primitives/Select.js";
import { DropdownChevron } from "./primitives/DropdownChevron.js";
import { PopoverBranchContext } from "./primitives/popoverBranch.js";

export function getQuickStyles(
  styles: ToolbarDocumentStyle[],
): ToolbarDocumentStyle[] {
  const applicable = styles.filter(
    (style): boolean | undefined =>
      style.type !== "table" &&
      (!style.semiHidden || (style.unhideWhenUsed && style.isUsed)),
  );
  const hasQuickStyles = applicable.some(
    (style): boolean => style.qFormat === true,
  );
  return applicable
    .filter((style): boolean => !hasQuickStyles || style.qFormat === true)
    .map((style, index): { style: ToolbarDocumentStyle; index: number } => ({
      style,
      index,
    }))
    .sort(
      (a, b): number =>
        (a.style.uiPriority ?? Number.MAX_SAFE_INTEGER) -
          (b.style.uiPriority ?? Number.MAX_SAFE_INTEGER) || a.index - b.index,
    )
    .map(({ style }): ToolbarDocumentStyle => style);
}

function previewStyle(style: ToolbarDocumentStyle): JSX.CSSProperties {
  const fontSize = Math.min(28, Math.max(12, style.fontSize ?? 14));
  return {
    "font-family": style.fontFamily,
    "--oasis-style-preview-font-size": `${fontSize}px`,
    color: style.color,
    "font-weight": style.bold ? "700" : "400",
    "font-style": style.italic ? "italic" : "normal",
  };
}

export interface StyleGalleryProps {
  item: StyleGalleryItem;
  api: ToolbarActionApi;
}

export function StyleGallery(props: StyleGalleryProps): JSX.Element {
  const menuPath = useContext(PopoverBranchContext);
  const [open, setOpen] = createSignal(false);
  const [visibleSlots, setVisibleSlots] = createSignal(1);
  let stripRef: HTMLDivElement | undefined;
  let gridRef: HTMLDivElement | undefined;
  let expandRef: HTMLButtonElement | undefined;
  onMount((): void => {
    const strip = stripRef;
    if (!strip) return;
    const measure = (): void => {
      // The strip has no border or padding. Preserve fractional CSS widths.
      const width = strip.getBoundingClientRect().width || strip.clientWidth;
      setVisibleSlots(styleGallerySlots(width));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(strip);
    measure();
    onCleanup(() => observer.disconnect());
  });
  const panelTestId = `${props.item.testId ?? props.item.id}-panel`;
  const expandTestId = `${props.item.testId ?? props.item.id}-expand`;
  const allStyles = createMemo((): ToolbarDocumentStyle[] =>
    props.item.styles(props.api),
  );
  const styles = createMemo((): ToolbarDocumentStyle[] =>
    getQuickStyles(allStyles()),
  );
  const paragraphStyleId = (): string =>
    String(props.api.commands.state(props.item.paragraphCommand).value ?? "");
  const characterStyleId = (): string =>
    String(props.api.commands.state(props.item.characterCommand).value ?? "");
  const activeId = (): string => characterStyleId() || paragraphStyleId();
  const inlineStyles = createMemo(() =>
    visibleGalleryStyles(styles(), allStyles(), activeId(), visibleSlots()),
  );
  const knownActive = (): ToolbarDocumentStyle | undefined =>
    allStyles().find(
      (style) => style.id === activeId() && style.type !== "table",
    );
  const labelFor = (style: ToolbarDocumentStyle): string =>
    style.labelKey ? props.api.t(style.labelKey) : style.name;
  const activeLabel = (): string => {
    const known = knownActive();
    if (known) return labelFor(known);
    if (activeId()) return props.api.t("toolbar.style.unknown", [activeId()]);
    return props.api.t(
      styles().length ? "toolbar.style.unselected" : "toolbar.style.empty",
    );
  };
  // Keep the compact select readable when the active style is filtered out of
  // the quick-style list (otherwise the native select shows a blank value).
  const fallbackStyle = createMemo(() =>
    compactStyleFallback(activeId(), styles(), allStyles()),
  );
  const commandFor = (style: ToolbarDocumentStyle): CommandRef =>
    style.type === "character"
      ? props.item.characterCommand
      : props.item.paragraphCommand;
  const disabled = (style: ToolbarDocumentStyle): boolean =>
    props.item.isDisabled?.(props.api) ??
    !props.api.commands.state(commandFor(style)).isEnabled;
  const enabledStyles = createMemo(() =>
    styles().filter((style) => !disabled(style)),
  );
  const hasEnabledStyles = (): boolean => enabledStyles().length > 0;

  createEffect((): void => {
    if (!open()) return;
    hasEnabledStyles();
    queueMicrotask((): void => {
      if (!open()) return;
      const panel = gridRef;
      const target =
        panel?.querySelector<HTMLButtonElement>(
          ".oasis-editor-style-gallery-card-active:not(:disabled)",
        ) ??
        panel?.querySelector<HTMLButtonElement>(
          ".oasis-editor-style-gallery-card:not(:disabled)",
        );
      if (
        panel?.contains(document.activeElement) &&
        !(document.activeElement as HTMLButtonElement).disabled
      )
        return;
      target?.focus();
    });
  });
  const isActive = (style: ToolbarDocumentStyle): boolean =>
    style.type === "character"
      ? characterStyleId() === style.id
      : paragraphStyleId() === style.id;
  const apply = (style: ToolbarDocumentStyle): void => {
    const command = commandFor(style);
    if (!disabled(style) && props.api.commands.canExecute(command)) {
      props.api.commands.execute(command, style.id);
      setOpen(false);
      menuPath?.closeAll();
      props.api.focusEditor();
    }
  };

  const onPanelKeyDown: JSX.EventHandler<HTMLDivElement, KeyboardEvent> = (
    event,
  ): void => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      window.setTimeout(() => expandRef?.focus({ preventScroll: true }), 0);
      return;
    }
    const buttons = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>(
        ".oasis-editor-style-gallery-card:not(:disabled)",
      ),
    );
    const current = buttons.indexOf(
      document.activeElement as HTMLButtonElement,
    );
    if (current < 0 || buttons.length === 0) return;
    const renderedColumns = getComputedStyle(event.currentTarget)
      .gridTemplateColumns.split(" ")
      .filter(Boolean).length;
    const columns = renderedColumns > 0 ? renderedColumns : 6;
    const moves: Partial<Record<string, number>> = {
      ArrowLeft: current - 1,
      ArrowRight: current + 1,
      ArrowUp: current - columns,
      ArrowDown: current + columns,
      Home: 0,
      End: buttons.length - 1,
    };
    const next = moves[event.key];
    if (next === undefined) return;
    event.preventDefault();
    buttons[Math.min(buttons.length - 1, Math.max(0, next))]?.focus();
  };

  const cards = (items: ToolbarDocumentStyle[]): JSX.Element => (
    <For each={items}>
      {(style): JSX.Element => (
        <button
          type="button"
          disabled={disabled(style)}
          class="oasis-editor-style-gallery-card"
          classList={{
            "oasis-editor-style-gallery-card-active": isActive(style),
          }}
          title={labelFor(style)}
          role="option"
          aria-selected={isActive(style)}
          data-style-id={style.id}
          onClick={(): void => apply(style)}
        >
          <span
            class="oasis-editor-style-gallery-sample"
            style={previewStyle(style)}
            aria-hidden="true"
          >
            AaBb
          </span>
          <span class="oasis-editor-style-gallery-name">{labelFor(style)}</span>
        </button>
      )}
    </For>
  );

  return (
    <Popover
      open={open()}
      onOpenChange={setOpen}
      disabled={!hasEnabledStyles()}
      onUnavailableFocus={props.api.focusEditor}
      placement="bottom-auto"
      fitViewport
      observeSize
      panelClass="oasis-editor-style-gallery-panel"
      panelStyle={{
        width: `min(${Math.min(6, Math.max(1, styles().length)) * (STYLE_GALLERY_CARD_WIDTH + 8) + 2}px, 660px, calc(100vw - 16px))`,
      }}
      panelRole="listbox"
      panelTestId={panelTestId}
      trigger={(popover): JSX.Element => (
        <div
          ref={popover.ref}
          class="oasis-editor-style-gallery"
          style={{
            "--oasis-style-card-width": `${STYLE_GALLERY_CARD_WIDTH}px`,
            "--oasis-style-expand-width": `${STYLE_GALLERY_EXPAND_WIDTH}px`,
            "--oasis-style-border-width": `${STYLE_GALLERY_BORDER_WIDTH / 2}px`,
          }}
        >
          <Select
            class="oasis-editor-style-gallery-compact"
            value={activeId()}
            disabled={!hasEnabledStyles()}
            data-testid={props.item.testId}
            tooltip={props.api.t("toolbar.style")}
            onChange={(event): void => {
              const style = allStyles().find(
                (candidate): boolean =>
                  candidate.id === event.currentTarget.value &&
                  candidate.type !== "table",
              );
              if (style) apply(style);
            }}
          >
            <Show when={!activeId()}>
              <option value="" disabled>
                {props.api.t(
                  styles().length
                    ? "toolbar.style.unselected"
                    : "toolbar.style.empty",
                )}
              </option>
            </Show>
            <Show when={fallbackStyle()}>
              {(fallback): JSX.Element => (
                <option
                  value={fallback().id}
                  disabled={!knownActive() || disabled(knownActive()!)}
                >
                  {activeLabel()}
                </option>
              )}
            </Show>
            <For each={styles()}>
              {(style): JSX.Element => (
                <option value={style.id} disabled={disabled(style)}>
                  {labelFor(style)}
                </option>
              )}
            </For>
          </Select>
          <div class="oasis-editor-style-gallery-ribbon">
            <div
              ref={stripRef}
              class="oasis-editor-style-gallery-strip"
              role="listbox"
              aria-label={props.api.t("toolbar.style")}
            >
              <Show
                when={inlineStyles().length > 0}
                fallback={
                  <span
                    class="oasis-editor-style-gallery-placeholder"
                    title={activeLabel()}
                  >
                    {activeLabel()}
                  </span>
                }
              >
                {cards(inlineStyles())}
              </Show>
            </div>
            <button
              ref={expandRef}
              type="button"
              disabled={!hasEnabledStyles()}
              class="oasis-editor-style-gallery-expand"
              title={props.api.t("toolbar.style")}
              aria-label={props.api.t("toolbar.style")}
              aria-haspopup="listbox"
              aria-expanded={popover.open}
              data-testid={expandTestId}
              onClick={(): void => popover.toggle()}
            >
              <DropdownChevron />
            </button>
          </div>
        </div>
      )}
    >
      <div
        ref={gridRef}
        class="oasis-editor-style-gallery-grid"
        onKeyDown={onPanelKeyDown}
      >
        {cards(styles())}
      </div>
    </Popover>
  );
}
