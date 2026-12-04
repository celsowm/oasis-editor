import type { JSX } from "solid-js";
import { useI18n } from "@/i18n/I18nContext.js";

export interface PageBreakProps {
  pageIndex: number;
}

export function PageBreak(_props: PageBreakProps): JSX.Element {
  const t = useI18n();
  return (
    <div
      class="oasis-editor-page-break"
      style={{
        display: "flex",
        "align-items": "center",
        "justify-content": "center",
        // Sit in the middle of the gap between the two pages: the grid gap
        // above is mirrored by this margin below, so the dashed line is
        // equidistant from the previous page's bottom and the next page's top.
        margin: "0 0 var(--oasis-page-gap, 24px)",
        position: "relative",
        "user-select": "none",
      }}
    >
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: "50%",
          "border-top": "1px dashed var(--oasis-toolbar-border, #e0e3e7)",
        }}
      />
      <div
        style={{
          background: "var(--oasis-bg, #f6f8fb)",
          padding: "0 12px",
          color: "var(--oasis-text-muted, #5f6368)",
          "font-size": "12px",
          "font-family": "var(--oasis-font-ui, sans-serif)",
          "z-index": 1,
        }}
      >
        {t("metric.pageBreak") || "Page Break"}
      </div>
    </div>
  );
}
