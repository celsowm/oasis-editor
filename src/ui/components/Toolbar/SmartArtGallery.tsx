import {
  isAllowedSourceSmartArtText,
  type SmartArtSourceTextNode,
} from "@/ooxml/word/nativeSmartArtTextEdit.js";
import { For, Show, createEffect, createSignal, type JSX } from "solid-js";
import { useI18n } from "@/i18n/I18nContext.js";
import type { TranslationKey } from "@/i18n/index.js";
import type {
  SmartArtLayout,
  SmartArtPalette,
  SmartArtModel,
  SmartArtNode,
} from "@/ooxml/word/smartArtModel.js";
import {
  canPromoteSmartArtNode,
  canDemoteSmartArtNode,
  canMoveSmartArtNode,
  orderedSmartArtNodes,
} from "@/ooxml/word/smartArtHierarchy.js";
import { SMARTART_PALETTES } from "@/ooxml/word/smartArtPalette.js";
import type { ToolbarActionApi } from "./schema/items.js";
import { SurfaceButton } from "@/ui/public/SurfaceButton.js";
import { SelectField } from "@/ui/public/SelectField.js";
import { NumberField } from "@/ui/public/NumberField.js";
import { TextField } from "@/ui/public/TextField.js";
import { Text } from "@/ui/public/Text.js";

const layouts = [
  "orgChart",
  "process",
  "cycle",
  "pyramid",
  "list",
  "hierarchy",
  "matrix",
  "relationship",
] as const;

function ImportedSmartArtTextPanel(props: {
  api: ToolbarActionApi;
  nodes: SmartArtSourceTextNode[];
}): JSX.Element {
  const t = useI18n(),
    [draft, setDraft] = createSignal<string | undefined>(undefined);
  const active = (): SmartArtSourceTextNode | undefined => {
    const selected = props.api.commands.state("selectSmartArtNode").value;
    return props.nodes.find((n) => n.id === selected) ?? props.nodes[0];
  };
  createEffect(() => {
    active()?.id;
    active()?.text;
    setDraft(undefined);
  });
  const valid = (): boolean => {
    const text = draft();
    return isAllowedSourceSmartArtText(text) && text !== active()?.text;
  };
  return (
    <div
      class="oasis-editor-toolbar-list-options"
      style={{
        display: "grid",
        gap: "8px",
        padding: "12px",
        "min-width": "240px",
      }}
      data-testid="editor-smartart-source-node-editor"
    >
      <Text>{t("toolbar.smartArt.editSourceText")}</Text>
      <Show
        when={props.api.commands.state("convertImportedSmartArt").isEnabled}
      >
        <SurfaceButton
          data-testid="editor-smartart-convert"
          onClick={() => props.api.commands.execute("convertImportedSmartArt")}
        >
          {t("toolbar.smartArt.convert")}
        </SurfaceButton>
      </Show>
      <SelectField
        label={t("toolbar.smartArt.node")}
        value={active()?.id}
        options={props.nodes.map((n) => ({
          value: n.id,
          label: n.text || n.id,
        }))}
        onChange={(id) => {
          if (props.api.commands.canExecute("selectSmartArtNode", id))
            props.api.commands.execute("selectSmartArtNode", id);
          setDraft(undefined);
        }}
      />
      <TextField
        label={t("toolbar.smartArt.text")}
        data-testid="editor-smartart-source-node-text"
        maxLength={4096}
        value={draft() ?? active()?.text ?? ""}
        onChange={setDraft}
      />
      <SurfaceButton
        data-testid="editor-smartart-source-apply-text"
        disabled={!valid() || !active()}
        onClick={() => {
          const node = active();
          if (
            node &&
            valid() &&
            props.api.commands.canExecute("setSmartArtNodeText", {
              nodeId: node.id,
              text: draft(),
            })
          )
            props.api.commands.execute("setSmartArtNodeText", {
              nodeId: node.id,
              text: draft(),
            });
        }}
      >
        {t("generic.save")}
      </SurfaceButton>
    </div>
  );
}

export type SmartArtGallerySection = "nodes" | "layout" | "colors" | "size";

export function SmartArtGallery(props: {
  api: ToolbarActionApi;
  section?: SmartArtGallerySection;
}): JSX.Element {
  const t = useI18n();
  const show = (section: SmartArtGallerySection): boolean =>
    props.section === undefined || props.section === section;
  const model = (): SmartArtModel | null =>
    props.api.commands.state("setSmartArtLayout").value as SmartArtModel | null;
  const sourceNodes = (): SmartArtSourceTextNode[] => {
    const value = props.api.commands.state("setSmartArtNodeText").value;
    return Array.isArray(value) ? (value as SmartArtSourceTextNode[]) : [];
  };
  const [selected, setSelected] = createSignal("");
  const [draft, setDraft] = createSignal<string | undefined>(undefined);
  const size = (): { width: number; height: number } | null =>
    props.api.commands.state("resizeNativeSmartArt").value as {
      width: number;
      height: number;
    } | null;
  const [width, setWidth] = createSignal<number | null>(null);
  const [height, setHeight] = createSignal<number | null>(null);
  const nodeId = (): string => {
    const m = model();
    const active = props.api.commands.state("selectSmartArtNode").value;
    if (typeof active === "string" && m?.nodes.has(active)) return active;
    return m?.nodes.has(selected()) ? selected() : (m?.roots[0] ?? "");
  };
  const node = (): SmartArtNode | undefined => model()?.nodes.get(nodeId());
  const ordered = (): ReturnType<typeof orderedSmartArtNodes> => {
    const m = model();
    try {
      return m ? orderedSmartArtNodes(m) : [];
    } catch {
      return [];
    }
  };
  const canPromote = (): boolean => {
    const m = model();
    return !!m && canPromoteSmartArtNode(m, nodeId());
  };
  const canDemote = (): boolean => {
    const m = model();
    return !!m && canDemoteSmartArtNode(m, nodeId());
  };
  createEffect((): void => {
    nodeId();
    setDraft(undefined);
  });
  const doAction = (command: string, payload: unknown): void => {
    if (props.api.commands.canExecute(command, payload))
      props.api.commands.execute(command, payload);
  };
  const label = (layout: SmartArtLayout): string =>
    t(`toolbar.smartArt.${layout}` as TranslationKey);
  const add = (parentId?: string): void => {
    const m = model();
    if (!m) return;
    let n = 1;
    while (m.nodes.has(String(n))) n++;
    const id = String(n);
    doAction("addSmartArtShape", { id, parentId, text: "" });
    setSelected(id);
    doAction("selectSmartArtNode", id);
    setDraft(undefined);
  };
  return (
    <Show
      when={model()}
      fallback={
        <Show
          when={show("nodes") && sourceNodes().length > 0}
          fallback={
            <Show when={show("nodes")}>
              <div class="oasis-editor-chart-gallery">
                <Show
                  when={
                    props.api.commands.state("convertImportedSmartArt")
                      .isEnabled
                  }
                >
                  <SurfaceButton
                    class="oasis-editor-chart-gallery-tile oasis-editor-toolbar-list-options"
                    data-testid="editor-smartart-convert"
                    onClick={() =>
                      props.api.commands.execute("convertImportedSmartArt")
                    }
                  >
                    <Text size="sm">{t("toolbar.smartArt.convert")}</Text>
                  </SurfaceButton>
                </Show>
                <Show when={props.section === undefined}>
                  <For each={layouts}>
                    {(layout) => (
                      <SurfaceButton
                        class="oasis-editor-chart-gallery-tile"
                        icon="shapes"
                        label={label(layout)}
                        data-testid={`editor-toolbar-smartart-${layout}`}
                        disabled={
                          !props.api.commands.canExecute("insertNativeSmartArt")
                        }
                        onClick={() => {
                          if (
                            props.api.commands.canExecute(
                              "insertNativeSmartArt",
                            )
                          )
                            props.api.commands.execute(
                              "insertNativeSmartArt",
                              layout,
                            );
                          props.api.focusEditor();
                        }}
                      >
                        <Text size="sm">{label(layout)}</Text>
                      </SurfaceButton>
                    )}
                  </For>
                </Show>
              </div>
            </Show>
          }
        >
          <ImportedSmartArtTextPanel api={props.api} nodes={sourceNodes()} />
        </Show>
      }
    >
      <div
        class="oasis-editor-toolbar-list-options"
        style={{
          display: "grid",
          gap: "8px",
          padding: "12px",
          "min-width": "240px",
        }}
        data-testid="editor-smartart-node-editor"
      >
        <Show when={props.section === undefined || props.section === "nodes"}>
          <Text>{t("toolbar.smartArt.edit")}</Text>
        </Show>
        <Show when={show("layout")}>
          <SelectField
            data-testid="editor-smartart-layout"
            label={t("toolbar.smartArt.layout")}
            disabled={!props.api.commands.state("setSmartArtLayout").isEnabled}
            value={model()?.layout}
            options={layouts.map((layout) => ({
              value: layout,
              label: label(layout),
            }))}
            onChange={(layout) => doAction("setSmartArtLayout", { layout })}
          />
        </Show>
        <Show when={show("colors")}>
          <Text>{t("toolbar.smartArt.changeColors")}</Text>
          <div
            role="group"
            aria-label={t("toolbar.smartArt.changeColors")}
            style={{
              display: "grid",
              "grid-template-columns": "repeat(3, 1fr)",
              gap: "4px",
            }}
          >
            <For each={Object.keys(SMARTART_PALETTES) as SmartArtPalette[]}>
              {(palette) => (
                <SurfaceButton
                  data-testid={`editor-smartart-palette-${palette}`}
                  title={t(
                    `toolbar.smartArt.palette.${palette}` as TranslationKey,
                  )}
                  aria-label={t(
                    `toolbar.smartArt.palette.${palette}` as TranslationKey,
                  )}
                  active={(model()?.palette ?? "blue") === palette}
                  aria-pressed={(model()?.palette ?? "blue") === palette}
                  disabled={
                    !props.api.commands.canExecute("setSmartArtPalette", {
                      palette,
                    })
                  }
                  onClick={() => doAction("setSmartArtPalette", { palette })}
                >
                  <Text
                    aria-hidden="true"
                    style={{
                      display: "inline-block",
                      width: "30px",
                      height: "18px",
                      "border-radius": "3px",
                      background: SMARTART_PALETTES[palette].fill,
                      border: `2px solid ${SMARTART_PALETTES[palette].stroke}`,
                      color: SMARTART_PALETTES[palette].text,
                      "font-size": "12px",
                      "line-height": "14px",
                      "text-align": "center",
                    }}
                  >
                    Aa
                  </Text>
                </SurfaceButton>
              )}
            </For>
          </div>
          <SurfaceButton
            data-testid="editor-smartart-reset-formatting"
            disabled={
              !props.api.commands.state("resetSmartArtFormatting").isEnabled
            }
            onClick={() => doAction("resetSmartArtFormatting", undefined)}
          >
            {t("toolbar.smartArt.resetFormatting")}
          </SurfaceButton>
        </Show>
        <Show when={show("size") && size()}>
          <NumberField
            data-testid="editor-smartart-width"
            label={t("toolbar.smartArt.width")}
            min={1}
            max={4096}
            value={width() ?? size()?.width ?? ""}
            onChange={setWidth}
          />
          <NumberField
            data-testid="editor-smartart-height"
            label={t("toolbar.smartArt.height")}
            min={1}
            max={4096}
            value={height() ?? size()?.height ?? ""}
            onChange={setHeight}
          />
          <SurfaceButton
            data-testid="editor-smartart-resize"
            disabled={width() === null && height() === null}
            onClick={() => {
              const current = size();
              if (current)
                doAction("resizeNativeSmartArt", {
                  width: width() ?? current.width,
                  height: height() ?? current.height,
                });
              setWidth(null);
              setHeight(null);
            }}
          >
            {t("toolbar.smartArt.resize")}
          </SurfaceButton>
        </Show>
        <Show when={show("nodes")}>
          <SelectField
            data-testid="editor-smartart-node-select"
            label={t("toolbar.smartArt.node")}
            value={nodeId()}
            options={ordered().map(({ node: entry, depth }) => ({
              value: entry.id,
              label:
                (depth
                  ? "\u00a0\u00a0".repeat(Math.min(depth, 8)) + "↳ "
                  : "") + (entry.text || entry.id),
            }))}
            onChange={(id) => {
              setSelected(id);
              doAction("selectSmartArtNode", id);
              setDraft(undefined);
            }}
          />
          <Show when={node()}>
            <TextField
              label={t("toolbar.smartArt.text")}
              data-testid="editor-smartart-node-text"
              value={draft() ?? node()?.text ?? ""}
              maxLength={4096}
              onChange={setDraft}
            />
            <SurfaceButton
              disabled={draft() === undefined}
              data-testid="editor-smartart-apply-text"
              onClick={() => {
                doAction("setSmartArtNodeText", {
                  nodeId: nodeId(),
                  text: draft(),
                });
                setDraft(undefined);
              }}
            >
              {t("generic.save")}
            </SurfaceButton>
            <SurfaceButton onClick={() => add(nodeId())}>
              {t("toolbar.smartArt.add")}
            </SurfaceButton>
            <SurfaceButton
              data-testid="editor-smartart-promote"
              disabled={
                !canPromote() ||
                !props.api.commands.canExecute("promoteSmartArtNode", nodeId())
              }
              onClick={() => doAction("promoteSmartArtNode", nodeId())}
            >
              {t("toolbar.smartArt.promote")}
            </SurfaceButton>
            <SurfaceButton
              data-testid="editor-smartart-demote"
              disabled={
                !canDemote() ||
                !props.api.commands.canExecute("demoteSmartArtNode", nodeId())
              }
              onClick={() => doAction("demoteSmartArtNode", nodeId())}
            >
              {t("toolbar.smartArt.demote")}
            </SurfaceButton>
            <For each={["up", "down"] as const}>
              {(direction) => (
                <SurfaceButton
                  data-testid={`editor-smartart-move-${direction}`}
                  disabled={
                    !model() ||
                    !canMoveSmartArtNode(model()!, nodeId(), direction) ||
                    !props.api.commands.canExecute("moveSmartArtNode", {
                      nodeId: nodeId(),
                      direction,
                    })
                  }
                  onClick={() =>
                    doAction("moveSmartArtNode", {
                      nodeId: nodeId(),
                      direction,
                    })
                  }
                >
                  {t(
                    direction === "up"
                      ? "toolbar.smartArt.moveUp"
                      : "toolbar.smartArt.moveDown",
                  )}
                </SurfaceButton>
              )}
            </For>
            <SurfaceButton
              onClick={() => {
                doAction("removeSmartArtNode", nodeId());
                setSelected("");
                setDraft(undefined);
              }}
            >
              {t("toolbar.smartArt.remove")}
            </SurfaceButton>
          </Show>
          <SurfaceButton onClick={() => add()}>
            {t("toolbar.smartArt.addRoot")}
          </SurfaceButton>
        </Show>
      </div>
    </Show>
  );
}
