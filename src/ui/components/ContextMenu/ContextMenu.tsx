import {
  For,
  Show,
  createEffect,
  createSignal,
  on,
  onCleanup,
  onMount,
} from "solid-js";
import { Portal } from "solid-js/web";
import "./ContextMenu.css";
import { CheckIcon } from "@/ui/utils/customIcons.js";
import { JSX } from "solid-js";
import { useDismiss } from "../Toolbar/primitives/useDismiss.js";

export interface ContextMenuItem {
  id: string;
  type?: "item" | "separator";
  label?: string;
  icon?: string;
  shortcut?: string;
  disabled?: boolean;
  testId?: string;
  onSelect?: () => void;
}

export interface ContextMenuProps {
  isOpen: boolean;
  x: number;
  y: number;
  items: ContextMenuItem[];
  onClose: () => void;
}

export function ContextMenu(props: ContextMenuProps): JSX.Element {
  let menuRef: HTMLDivElement | undefined;
  let returnFocus: HTMLElement | null = null;
  let portalSource: HTMLElement | null = null;
  const [portalTheme, setPortalTheme] = createSignal<string>();
  const [portalThemeStyle, setPortalThemeStyle] =
    createSignal<JSX.CSSProperties>({});

  const enabledItems = (): HTMLButtonElement[] =>
    Array.from(
      menuRef?.querySelectorAll<HTMLButtonElement>(
        "button[role='menuitem']:not(:disabled)",
      ) ?? [],
    );

  const focusItem = (index: number): void => {
    const items = enabledItems();
    if (items.length === 0) return;
    const wrapped = (index + items.length) % items.length;
    items[wrapped]?.focus();
  };

  useDismiss({
    refs: () => [menuRef],
    open: () => props.isOpen,
    onDismiss: (reason) => {
      if (reason === "escape") returnFocus?.focus({ preventScroll: true });
      props.onClose();
    },
  });

  const handleWindowContextMenu = (event: MouseEvent): void => {
    if (event.target instanceof HTMLElement) portalSource = event.target;
    if (!props.isOpen) return;
    if (
      menuRef &&
      event.target instanceof Node &&
      menuRef.contains(event.target)
    ) {
      return;
    }
    props.onClose();
  };

  const handleScroll = (): void => {
    if (props.isOpen) props.onClose();
  };

  onMount((): void => {
    window.addEventListener("contextmenu", handleWindowContextMenu, true);
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", handleScroll, true);
  });

  onCleanup((): void => {
    window.removeEventListener("contextmenu", handleWindowContextMenu, true);
    window.removeEventListener("scroll", handleScroll, true);
    window.removeEventListener("resize", handleScroll, true);
  });

  // Clamp position within viewport once the menu has rendered.
  createEffect((): void => {
    if (!props.isOpen || !menuRef) return;
    const rect = menuRef.getBoundingClientRect();
    const maxLeft = Math.max(4, window.innerWidth - rect.width - 4);
    const maxTop = Math.max(4, window.innerHeight - rect.height - 4);
    const left = Math.min(props.x, maxLeft);
    const top = Math.min(props.y, maxTop);
    menuRef.style.left = `${left}px`;
    menuRef.style.top = `${top}px`;
  });

  // Keyboard opening must land inside the menu, not leave focus on the hidden
  // editor textarea. Capture the editor focus first so Escape can restore it.
  createEffect(
    on(
      () => props.isOpen,
      (isOpen) => {
        if (!isOpen) return;
        returnFocus =
          document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null;
        const themeSource = returnFocus?.closest("[data-theme]")
          ? returnFocus
          : (portalSource ?? returnFocus);
        if (themeSource) {
          const owner = themeSource.closest<HTMLElement>("[data-theme]");
          const computed = getComputedStyle(themeSource);
          const values: Record<string, string> = {};
          for (const property of Array.from(computed)) {
            if (property.startsWith("--oasis-")) {
              values[property] = computed.getPropertyValue(property);
            }
          }
          values["color-scheme"] = computed.colorScheme;
          setPortalTheme(owner?.dataset.theme);
          setPortalThemeStyle(values);
        }
        queueMicrotask(() => {
          if (props.isOpen) focusItem(0);
        });
      },
    ),
  );

  // Async proofing suggestions replace the loading row. If that row (or any
  // other focused item) disappears, move focus to the first available action
  // instead of dropping keyboard users back onto the document body.
  createEffect(
    on(
      () => props.items,
      () => {
        if (!props.isOpen) return;
        queueMicrotask(() => {
          if (
            props.isOpen &&
            menuRef &&
            document.activeElement instanceof Node &&
            !menuRef.contains(document.activeElement)
          ) {
            focusItem(0);
          }
        });
      },
    ),
  );

  const handleMenuKeyDown = (event: KeyboardEvent): void => {
    const items = enabledItems();
    const activeIndex = items.findIndex(
      (item) => item === document.activeElement,
    );
    let nextIndex: number | null = null;
    if (event.key === "ArrowDown") nextIndex = activeIndex + 1;
    if (event.key === "ArrowUp")
      nextIndex = activeIndex < 0 ? items.length - 1 : activeIndex - 1;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = items.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    focusItem(nextIndex);
  };

  return (
    <Show when={props.isOpen}>
      <Portal>
        <div
          class="oasis-editor-portal-theme"
          data-theme={portalTheme()}
          style={portalThemeStyle()}
        >
          <div
            ref={menuRef}
            class="oasis-editor-context-menu"
            role="menu"
            data-testid="editor-context-menu"
            style={{ left: `${props.x}px`, top: `${props.y}px` }}
            onContextMenu={(event): void => event.preventDefault()}
            onKeyDown={handleMenuKeyDown}
          >
            <For each={props.items}>
              {(item): JSX.Element => (
                <Show
                  when={item.type !== "separator"}
                  fallback={<div class="oasis-editor-context-menu-separator" />}
                >
                  <button
                    type="button"
                    class="oasis-editor-context-menu-item"
                    role="menuitem"
                    disabled={item.disabled}
                    data-testid={item.testId}
                    onClick={(): void => {
                      if (item.disabled) return;
                      item.onSelect?.();
                      props.onClose();
                    }}
                  >
                    <Show
                      when={item.icon}
                      fallback={
                        <span
                          style={{ visibility: "hidden", "flex-shrink": "0" }}
                          aria-hidden="true"
                        >
                          <CheckIcon size={16} />
                        </span>
                      }
                    >
                      <i data-lucide={item.icon} />
                    </Show>
                    <span class="oasis-editor-context-menu-label">
                      {item.label}
                    </span>
                    <Show when={item.shortcut}>
                      <span class="oasis-editor-context-menu-shortcut">
                        {item.shortcut}
                      </span>
                    </Show>
                  </button>
                </Show>
              )}
            </For>
          </div>
        </div>
      </Portal>
    </Show>
  );
}
