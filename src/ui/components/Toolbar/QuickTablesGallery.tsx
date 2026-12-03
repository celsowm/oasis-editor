import { For, type JSX } from "solid-js";
import type { ToolbarActionApi } from "./schema/items.js";
import { useI18n } from "@/i18n/I18nContext.js";

type QuickKind = "calendar" | "tabular" | "matrix";

interface QuickCard {
  kind: QuickKind;
  rows: number;
  cols: number;
  headerRow: boolean;
}

const CARDS: readonly QuickCard[] = [
  { kind: "calendar", rows: 5, cols: 7, headerRow: true },
  { kind: "tabular", rows: 4, cols: 2, headerRow: true },
  { kind: "matrix", rows: 4, cols: 4, headerRow: true },
];

function Thumbnail(props: { card: QuickCard }): JSX.Element {
  const cells = (): number[] =>
    Array.from({ length: props.card.rows * props.card.cols }, (_, i) => i);
  return (
    <span
      class="oasis-editor-quick-table-thumb"
      aria-hidden="true"
      style={{
        "grid-template-columns": `repeat(${props.card.cols}, 1fr)`,
      }}
    >
      <For each={cells()}>
        {(index): JSX.Element => (
          <span
            class="oasis-editor-quick-table-thumb-cell"
            classList={{
              "oasis-editor-quick-table-thumb-head":
                props.card.headerRow && index < props.card.cols,
            }}
          />
        )}
      </For>
    </span>
  );
}

export function QuickTablesGallery(props: {
  api: ToolbarActionApi;
}): JSX.Element {
  const t = useI18n();
  const insert = (kind: QuickKind): void => {
    if (!props.api.commands.canExecute("insertQuickTable")) return;
    props.api.commands.execute("insertQuickTable", { kind });
    props.api.focusEditor();
  };
  return (
    <div class="oasis-editor-quick-tables" role="menu">
      <For each={CARDS}>
        {(card): JSX.Element => (
          <button
            type="button"
            role="menuitem"
            class="oasis-editor-quick-table-card"
            data-testid={`editor-toolbar-quick-table-${card.kind}`}
            title={t(`table.quick.${card.kind}Tooltip`)}
            onClick={(): void => insert(card.kind)}
          >
            <Thumbnail card={card} />
            <span class="oasis-editor-quick-table-label">
              {t(`table.quick.${card.kind}`)}
            </span>
          </button>
        )}
      </For>
    </div>
  );
}
