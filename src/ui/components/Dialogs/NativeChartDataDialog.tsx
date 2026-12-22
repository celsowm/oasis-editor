import {
  For,
  Show,
  createEffect,
  createMemo,
  createSignal,
  type JSX,
} from "solid-js";
import { useI18n } from "@/i18n/I18nContext.js";
import {
  NATIVE_CHART_MAX_POINTS,
  NATIVE_CHART_MAX_SERIES,
  type NativeChartModel,
} from "@/ooxml/word/nativeChartModel.js";
import {
  addNativeChartDataPoint,
  addNativeChartDataSeries,
  createNativeChartDataDraft,
  nativeChartDataModelEqual,
  parseNativeChartDataDraft,
  removeNativeChartDataPoint,
  removeNativeChartDataSeries,
  setNativeChartDataCategory,
  setNativeChartDataSeriesName,
  setNativeChartDataValue,
  setNativeChartDataXValue,
  type NativeChartDataDraft,
  type NativeChartDataError,
  type NativeChartDataParseResult,
} from "@/core/commands/nativeChartData.js";
import {
  parseDelimitedGrid,
  pasteGridIntoDraft,
  transposeDraft,
} from "@/core/nativeChartDataGrid.js";
import { Button } from "@/ui/public/Button.js";
import { IconButton } from "@/ui/public/IconButton.js";
import { StatusText } from "@/ui/public/StatusText.js";
import { Text } from "@/ui/public/Text.js";
import { TextField } from "@/ui/public/TextField.js";
import { Dialog } from "./Dialog.js";
import { DialogFooter } from "./DialogFooter.js";
import "./NativeChartDataDialog.css";

export interface NativeChartDataDialogProps {
  isOpen: boolean;
  model?: NativeChartModel;
  initialDraft?: NativeChartDataDraft;
  /** Source-backed charts keep their series/point shape and workbook refs. */
  sourceBacked?: boolean;
  onClose: () => void;
  onApply: (draft: NativeChartDataDraft) => void;
}

function isScatterKind(
  draft: NativeChartDataDraft | null,
  model: NativeChartModel | undefined,
): boolean {
  return (draft?.kind ?? model?.kind) === "scatterChart";
}

/**
 * Modal data editor for authored native charts (OX-021 slice G). Edits stay in
 * a local draft until Apply; validation and identity preservation live in the
 * core `nativeChartData` module, and Apply commits one transactional update.
 */
export function NativeChartDataDialog(
  props: NativeChartDataDialogProps,
): JSX.Element {
  const t = useI18n();
  const [draft, setDraft] = createSignal<NativeChartDataDraft | null>(null);

  createEffect((): void => {
    if (!props.isOpen) return;
    if (!props.model) {
      setDraft(null);
      return;
    }
    setDraft(props.initialDraft ?? createNativeChartDataDraft(props.model));
  });

  const updateDraft = (
    update: (current: NativeChartDataDraft) => NativeChartDataDraft,
  ): void => {
    setDraft((current) => (current ? update(current) : current));
  };

  const parseOptions = ():
    { allowSourceFormulas: boolean; lockShape: boolean } | undefined =>
    props.sourceBacked
      ? { allowSourceFormulas: true, lockShape: true }
      : undefined;

  const parseResult = createMemo((): NativeChartDataParseResult | null => {
    const current = draft();
    if (!current || !props.model) return null;
    return parseNativeChartDataDraft(props.model, current, parseOptions());
  });

  const baselineModel = createMemo((): NativeChartModel | null => {
    if (!props.model || !props.initialDraft) return null;
    const result = parseNativeChartDataDraft(
      props.model,
      props.initialDraft,
      parseOptions(),
    );
    return result.ok ? result.model : null;
  });

  const errorMessage = (error: NativeChartDataError): string => {
    switch (error.code) {
      case "kind-mismatch":
        return t("dialog.nativeChartData.error.kindMismatch");
      case "no-series":
        return t("dialog.nativeChartData.error.noSeries");
      case "too-many-series":
        return t("dialog.nativeChartData.error.tooManySeries");
      case "no-points":
        return t("dialog.nativeChartData.error.noPoints");
      case "too-many-points":
        return t("dialog.nativeChartData.error.tooManyPoints");
      case "invalid-series-identity":
        return t("dialog.nativeChartData.error.invalidSeriesIdentity");
      case "duplicate-series-index":
        return t("dialog.nativeChartData.error.duplicateSeriesIndex");
      case "duplicate-series-order":
        return t("dialog.nativeChartData.error.duplicateSeriesOrder");
      case "invalid-number":
        return t("dialog.nativeChartData.error.invalidNumber");
      case "invalid-shape":
        return t("dialog.nativeChartData.error.invalidShape");
      case "unsupported-formula":
        return t("dialog.nativeChartData.error.unsupportedFormula");
    }
  };

  const errorMessages = createMemo((): string[] => {
    const result = parseResult();
    if (!result || result.ok) return [];
    const messages: string[] = [];
    const seen = new Set<string>();
    for (const error of result.errors) {
      const message = errorMessage(error);
      if (seen.has(message)) continue;
      seen.add(message);
      messages.push(message);
    }
    return messages;
  });

  const cellError = (
    field: "value" | "xValue",
    seriesPosition: number,
    pointIndex: number,
  ): string | undefined => {
    const result = parseResult();
    if (!result || result.ok) return undefined;
    const match = result.errors.find(
      (error): boolean =>
        error.code === "invalid-number" &&
        error.field === field &&
        error.seriesPosition === seriesPosition &&
        error.pointIndex === pointIndex,
    );
    return match ? t("dialog.nativeChartData.error.invalidNumber") : undefined;
  };

  const canApply = createMemo((): boolean => {
    const result = parseResult();
    const baseline = baselineModel();
    if (!result?.ok || !baseline) return false;
    return !nativeChartDataModelEqual(baseline, result.model);
  });

  const seriesIndexes = createMemo((): number[] => {
    const current = draft();
    return Array.from(
      { length: current?.series.length ?? 0 },
      (_, index): number => index,
    );
  });

  const pointIndexes = createMemo((): number[] => {
    const current = draft();
    return Array.from(
      { length: current?.pointCount ?? 0 },
      (_, index): number => index,
    );
  });

  const initialFocusTestId = (): string => {
    const current = draft();
    const seriesCount =
      current?.series.length ?? props.model?.series.length ?? 0;
    if (seriesCount === 0) return "editor-native-chart-data-add-series";
    if (isScatterKind(current, props.model)) {
      return "editor-native-chart-data-x-0-0";
    }
    return "editor-native-chart-data-category-0";
  };

  const focusCell = (
    table: HTMLTableElement | null,
    row: number,
    col: number,
  ): boolean => {
    if (!table) return false;
    const input = table.querySelector<HTMLInputElement>(
      `[data-grid-row="${row}"][data-grid-col="${col}"]`,
    );
    if (!input || input.disabled) return false;
    input.focus();
    input.select();
    return true;
  };

  const handleCellKeyDown = (
    event: KeyboardEvent,
    row: number,
    col: number,
  ): void => {
    const current = draft();
    if (!current) return;
    const target = event.currentTarget as HTMLElement | null;
    const table = target?.closest("table") ?? null;
    const scatter = current.kind === "scatterChart";
    let nextRow = row;
    let nextCol = col;
    switch (event.key) {
      case "ArrowUp":
        nextRow = row - 1;
        break;
      case "ArrowDown":
        nextRow = row + 1;
        break;
      case "ArrowLeft":
        nextCol = row === 0 && scatter ? col - 2 : col - 1;
        break;
      case "ArrowRight":
        nextCol = row === 0 && scatter ? col + 2 : col + 1;
        break;
      case "Enter":
        nextRow = row + 1;
        break;
      default:
        return;
    }
    if (nextRow < 0 || nextRow > current.pointCount) return;
    if (scatter) {
      const maxCol = current.series.length * 2 - 1;
      if (nextCol < 0 || nextCol > maxCol) return;
      if (nextRow === 0 || row === 0) {
        nextCol = Math.floor(nextCol / 2) * 2;
      }
    } else {
      const maxCol = current.series.length;
      if (nextRow === 0 && nextCol === 0) return;
      if (nextCol < 0 || nextCol > maxCol) return;
    }
    if (focusCell(table, nextRow, nextCol)) event.preventDefault();
  };

  /**
   * Multi-cell paste (TSV/CSV) anchored at the focused cell. Single values
   * keep the browser's default text paste. Source-backed charts keep their
   * fixed shape, so a paste that would grow them is ignored.
   */
  const handleGridPaste = (event: ClipboardEvent): void => {
    const current = draft();
    if (!current || current.kind === "scatterChart") return;
    const text = event.clipboardData?.getData("text/plain") ?? "";
    if (!/[\t\r\n]/.test(text.replace(/[\r\n]+$/, ""))) return;
    const cell = (event.target as HTMLElement | null)?.closest<HTMLElement>(
      "[data-grid-row]",
    );
    const row = Number(cell?.getAttribute("data-grid-row"));
    const col = Number(cell?.getAttribute("data-grid-col"));
    if (!cell || !Number.isInteger(row) || !Number.isInteger(col)) return;
    const grid = parseDelimitedGrid(text);
    if (!grid) return;
    const next = pasteGridIntoDraft(current, row, col, grid);
    event.preventDefault();
    if (!next) return;
    if (
      props.sourceBacked &&
      (next.pointCount !== current.pointCount ||
        next.series.length !== current.series.length)
    ) {
      return;
    }
    setDraft(next);
  };

  const transpose = (): void => {
    const current = draft();
    if (!current) return;
    const next = transposeDraft(current);
    if (next) setDraft(next);
  };

  const apply = (): void => {
    const current = draft();
    if (!current || !canApply()) return;
    props.onApply(current);
  };

  const close = (): void => {
    props.onClose();
  };

  return (
    <Dialog
      isOpen={props.isOpen}
      title={t("dialog.nativeChartData.title")}
      onClose={close}
      size="lg"
      class="oasis-editor-native-chart-data-dialog"
      bodyClass="oasis-editor-native-chart-data-dialog-body"
      testId="editor-native-chart-data-dialog"
      closeOnOverlayClick={false}
      initialFocusTestId={initialFocusTestId()}
      footer={
        <DialogFooter
          onCancel={close}
          onConfirm={apply}
          cancelLabel={t("generic.cancel")}
          confirmLabel={t("generic.apply")}
          cancelTestId="editor-native-chart-data-cancel"
          confirmTestId="editor-native-chart-data-apply"
          confirmDisabled={!canApply()}
        />
      }
    >
      <Show when={draft()} fallback={null}>
        {(current) => {
          const scatter = (): boolean => isScatterKind(current(), props.model);
          const fixedShape = (): boolean => Boolean(props.sourceBacked);
          const atLimitSeries = (): boolean =>
            fixedShape() || current().series.length >= NATIVE_CHART_MAX_SERIES;
          const atLimitPoints = (): boolean =>
            fixedShape() || current().pointCount >= NATIVE_CHART_MAX_POINTS;
          return (
            <>
              <div class="oasis-editor-native-chart-data-toolbar">
                <div class="oasis-editor-native-chart-data-actions">
                  <Button
                    variant="secondary"
                    size="sm"
                    icon="plus"
                    disabled={atLimitSeries()}
                    data-testid="editor-native-chart-data-add-series"
                    onClick={(): void =>
                      updateDraft((value) => addNativeChartDataSeries(value))
                    }
                  >
                    {t("dialog.nativeChartData.addSeries")}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    icon="rotate-ccw"
                    disabled={fixedShape() || scatter()}
                    data-testid="editor-native-chart-data-transpose"
                    onClick={transpose}
                  >
                    {t("dialog.nativeChartData.transpose")}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    icon="plus"
                    disabled={atLimitPoints()}
                    data-testid="editor-native-chart-data-add-point"
                    onClick={(): void =>
                      updateDraft((value) => addNativeChartDataPoint(value))
                    }
                  >
                    {scatter()
                      ? t("dialog.nativeChartData.addPoint")
                      : t("dialog.nativeChartData.addCategory")}
                  </Button>
                </div>
                <StatusText tone="muted">
                  {t(
                    props.sourceBacked
                      ? "dialog.nativeChartData.sourceHelp"
                      : "dialog.nativeChartData.help",
                  )}
                </StatusText>
              </div>

              <div
                class="oasis-editor-native-chart-data-grid"
                onPaste={handleGridPaste}
              >
                <Show
                  when={scatter()}
                  fallback={
                    <table
                      class="oasis-editor-native-chart-data-table"
                      aria-label={t("dialog.nativeChartData.title")}
                    >
                      <thead>
                        <tr>
                          <th scope="col">
                            {t("dialog.nativeChartData.category")}
                          </th>
                          <For each={seriesIndexes()}>
                            {(seriesIndex): JSX.Element => (
                              <th scope="col">
                                <div class="oasis-editor-native-chart-data-series-header">
                                  <TextField
                                    class="oasis-editor-native-chart-data-cell"
                                    controlClass="oasis-editor-native-chart-data-input"
                                    value={
                                      current().series[seriesIndex]?.name ?? ""
                                    }
                                    aria-label={`${t("dialog.nativeChartData.seriesName")} ${seriesIndex + 1}`}
                                    data-testid={`editor-native-chart-data-series-name-${seriesIndex}`}
                                    data-grid-row="0"
                                    data-grid-col={String(seriesIndex + 1)}
                                    onChange={(value): void =>
                                      updateDraft((draftValue) =>
                                        setNativeChartDataSeriesName(
                                          draftValue,
                                          seriesIndex,
                                          value,
                                        ),
                                      )
                                    }
                                    onKeyDown={(event): void =>
                                      handleCellKeyDown(
                                        event,
                                        0,
                                        seriesIndex + 1,
                                      )
                                    }
                                  />
                                  <IconButton
                                    icon="x"
                                    size="sm"
                                    label={t(
                                      "dialog.nativeChartData.removeSeries",
                                    )}
                                    disabled={
                                      fixedShape() ||
                                      current().series.length <= 1
                                    }
                                    data-testid={`editor-native-chart-data-remove-series-${seriesIndex}`}
                                    onClick={(): void =>
                                      updateDraft((draftValue) =>
                                        removeNativeChartDataSeries(
                                          draftValue,
                                          seriesIndex,
                                        ),
                                      )
                                    }
                                  />
                                </div>
                              </th>
                            )}
                          </For>
                          <th scope="col" aria-label="Row actions" />
                        </tr>
                      </thead>
                      <tbody>
                        <For each={pointIndexes()}>
                          {(pointIndex): JSX.Element => (
                            <tr>
                              <th scope="row">
                                <TextField
                                  class="oasis-editor-native-chart-data-cell"
                                  controlClass="oasis-editor-native-chart-data-input"
                                  value={
                                    current().series[0]?.categories?.[
                                      pointIndex
                                    ] ?? ""
                                  }
                                  disabled={current().series.length === 0}
                                  aria-label={`${t("dialog.nativeChartData.category")} ${pointIndex + 1}`}
                                  data-testid={`editor-native-chart-data-category-${pointIndex}`}
                                  data-grid-row={String(pointIndex + 1)}
                                  data-grid-col="0"
                                  onChange={(value): void =>
                                    updateDraft((draftValue) =>
                                      setNativeChartDataCategory(
                                        draftValue,
                                        pointIndex,
                                        value,
                                      ),
                                    )
                                  }
                                  onKeyDown={(event): void =>
                                    handleCellKeyDown(event, pointIndex + 1, 0)
                                  }
                                />
                              </th>
                              <For each={seriesIndexes()}>
                                {(seriesIndex): JSX.Element => (
                                  <td>
                                    <TextField
                                      class="oasis-editor-native-chart-data-cell"
                                      controlClass="oasis-editor-native-chart-data-input"
                                      value={
                                        current().series[seriesIndex]?.values[
                                          pointIndex
                                        ] ?? ""
                                      }
                                      error={cellError(
                                        "value",
                                        seriesIndex,
                                        pointIndex,
                                      )}
                                      inputMode="decimal"
                                      aria-label={`${current().series[seriesIndex]?.name || t("dialog.nativeChartData.seriesName")} ${t("dialog.nativeChartData.yValue")} ${pointIndex + 1}`}
                                      data-testid={`editor-native-chart-data-value-${seriesIndex}-${pointIndex}`}
                                      data-grid-row={String(pointIndex + 1)}
                                      data-grid-col={String(seriesIndex + 1)}
                                      onChange={(value): void =>
                                        updateDraft((draftValue) =>
                                          setNativeChartDataValue(
                                            draftValue,
                                            seriesIndex,
                                            pointIndex,
                                            value,
                                          ),
                                        )
                                      }
                                      onKeyDown={(event): void =>
                                        handleCellKeyDown(
                                          event,
                                          pointIndex + 1,
                                          seriesIndex + 1,
                                        )
                                      }
                                    />
                                  </td>
                                )}
                              </For>
                              <td>
                                <IconButton
                                  icon="x"
                                  size="sm"
                                  label={t(
                                    "dialog.nativeChartData.removePoint",
                                  )}
                                  disabled={
                                    fixedShape() || current().pointCount <= 1
                                  }
                                  data-testid={`editor-native-chart-data-remove-point-${pointIndex}`}
                                  onClick={(): void =>
                                    updateDraft((draftValue) =>
                                      removeNativeChartDataPoint(
                                        draftValue,
                                        pointIndex,
                                      ),
                                    )
                                  }
                                />
                              </td>
                            </tr>
                          )}
                        </For>
                      </tbody>
                    </table>
                  }
                >
                  <table
                    class="oasis-editor-native-chart-data-table"
                    aria-label={t("dialog.nativeChartData.title")}
                  >
                    <thead>
                      <tr>
                        <th scope="col" rowSpan="2">
                          {t("dialog.nativeChartData.point")}
                        </th>
                        <For each={seriesIndexes()}>
                          {(seriesIndex): JSX.Element => (
                            <th scope="col" colSpan={2}>
                              <div class="oasis-editor-native-chart-data-series-header">
                                <TextField
                                  class="oasis-editor-native-chart-data-cell"
                                  controlClass="oasis-editor-native-chart-data-input"
                                  value={
                                    current().series[seriesIndex]?.name ?? ""
                                  }
                                  aria-label={`${t("dialog.nativeChartData.seriesName")} ${seriesIndex + 1}`}
                                  data-testid={`editor-native-chart-data-series-name-${seriesIndex}`}
                                  data-grid-row="0"
                                  data-grid-col={String(seriesIndex * 2)}
                                  onChange={(value): void =>
                                    updateDraft((draftValue) =>
                                      setNativeChartDataSeriesName(
                                        draftValue,
                                        seriesIndex,
                                        value,
                                      ),
                                    )
                                  }
                                  onKeyDown={(event): void =>
                                    handleCellKeyDown(event, 0, seriesIndex * 2)
                                  }
                                />
                                <IconButton
                                  icon="x"
                                  size="sm"
                                  label={t(
                                    "dialog.nativeChartData.removeSeries",
                                  )}
                                  disabled={
                                    fixedShape() || current().series.length <= 1
                                  }
                                  data-testid={`editor-native-chart-data-remove-series-${seriesIndex}`}
                                  onClick={(): void =>
                                    updateDraft((draftValue) =>
                                      removeNativeChartDataSeries(
                                        draftValue,
                                        seriesIndex,
                                      ),
                                    )
                                  }
                                />
                              </div>
                            </th>
                          )}
                        </For>
                        <th scope="col" rowSpan={2} aria-label="Row actions" />
                      </tr>
                      <tr>
                        <For each={seriesIndexes()}>
                          {(): JSX.Element => (
                            <>
                              <th scope="col">
                                {t("dialog.nativeChartData.xValue")}
                              </th>
                              <th scope="col">
                                {t("dialog.nativeChartData.yValue")}
                              </th>
                            </>
                          )}
                        </For>
                      </tr>
                    </thead>
                    <tbody>
                      <For each={pointIndexes()}>
                        {(pointIndex): JSX.Element => (
                          <tr>
                            <th scope="row">
                              <div class="oasis-editor-native-chart-data-point-header">
                                <Text
                                  class="oasis-editor-native-chart-data-point-label"
                                  size="sm"
                                  tone="muted"
                                >
                                  {pointIndex + 1}
                                </Text>
                                <IconButton
                                  icon="x"
                                  size="sm"
                                  label={t(
                                    "dialog.nativeChartData.removePoint",
                                  )}
                                  disabled={
                                    fixedShape() || current().pointCount <= 1
                                  }
                                  data-testid={`editor-native-chart-data-remove-point-${pointIndex}`}
                                  onClick={(): void =>
                                    updateDraft((draftValue) =>
                                      removeNativeChartDataPoint(
                                        draftValue,
                                        pointIndex,
                                      ),
                                    )
                                  }
                                />
                              </div>
                            </th>
                            <For each={seriesIndexes()}>
                              {(seriesIndex): JSX.Element => (
                                <>
                                  <td>
                                    <TextField
                                      class="oasis-editor-native-chart-data-cell"
                                      controlClass="oasis-editor-native-chart-data-input"
                                      value={
                                        current().series[seriesIndex]
                                          ?.xValues?.[pointIndex] ?? ""
                                      }
                                      error={cellError(
                                        "xValue",
                                        seriesIndex,
                                        pointIndex,
                                      )}
                                      inputMode="decimal"
                                      aria-label={`${current().series[seriesIndex]?.name || t("dialog.nativeChartData.seriesName")} ${t("dialog.nativeChartData.xValue")} ${pointIndex + 1}`}
                                      data-testid={`editor-native-chart-data-x-${seriesIndex}-${pointIndex}`}
                                      data-grid-row={String(pointIndex + 1)}
                                      data-grid-col={String(seriesIndex * 2)}
                                      onChange={(value): void =>
                                        updateDraft((draftValue) =>
                                          setNativeChartDataXValue(
                                            draftValue,
                                            seriesIndex,
                                            pointIndex,
                                            value,
                                          ),
                                        )
                                      }
                                      onKeyDown={(event): void =>
                                        handleCellKeyDown(
                                          event,
                                          pointIndex + 1,
                                          seriesIndex * 2,
                                        )
                                      }
                                    />
                                  </td>
                                  <td>
                                    <TextField
                                      class="oasis-editor-native-chart-data-cell"
                                      controlClass="oasis-editor-native-chart-data-input"
                                      value={
                                        current().series[seriesIndex]?.values[
                                          pointIndex
                                        ] ?? ""
                                      }
                                      error={cellError(
                                        "value",
                                        seriesIndex,
                                        pointIndex,
                                      )}
                                      inputMode="decimal"
                                      aria-label={`${current().series[seriesIndex]?.name || t("dialog.nativeChartData.seriesName")} ${t("dialog.nativeChartData.yValue")} ${pointIndex + 1}`}
                                      data-testid={`editor-native-chart-data-y-${seriesIndex}-${pointIndex}`}
                                      data-grid-row={String(pointIndex + 1)}
                                      data-grid-col={String(
                                        seriesIndex * 2 + 1,
                                      )}
                                      onChange={(value): void =>
                                        updateDraft((draftValue) =>
                                          setNativeChartDataValue(
                                            draftValue,
                                            seriesIndex,
                                            pointIndex,
                                            value,
                                          ),
                                        )
                                      }
                                      onKeyDown={(event): void =>
                                        handleCellKeyDown(
                                          event,
                                          pointIndex + 1,
                                          seriesIndex * 2 + 1,
                                        )
                                      }
                                    />
                                  </td>
                                </>
                              )}
                            </For>
                            <td />
                          </tr>
                        )}
                      </For>
                    </tbody>
                  </table>
                </Show>
              </div>

              <Show when={errorMessages().length > 0}>
                <div class="oasis-editor-native-chart-data-errors" role="alert">
                  <For each={errorMessages()}>
                    {(message): JSX.Element => (
                      <StatusText tone="danger" as="p">
                        {message}
                      </StatusText>
                    )}
                  </For>
                </div>
              </Show>
            </>
          );
        }}
      </Show>
    </Dialog>
  );
}
