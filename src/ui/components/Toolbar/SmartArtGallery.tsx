import { For, Show, createSignal, type JSX } from "solid-js";
import { useI18n } from "@/i18n/I18nContext.js";
import type { TranslationKey } from "@/i18n/index.js";
import type {
  SmartArtLayout,
  SmartArtModel,
} from "@/ooxml/word/smartArtModel.js";
import type { ToolbarActionApi } from "./schema/items.js";
import { SurfaceButton } from "@/ui/public/SurfaceButton.js";
import { SelectField } from "@/ui/public/SelectField.js";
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

export function SmartArtGallery(props: { api: ToolbarActionApi }): JSX.Element {
  const t = useI18n();
  const model = (): SmartArtModel | null =>
    props.api.commands.state("setSmartArtLayout").value as SmartArtModel | null;
  const [selected, setSelected] = createSignal("");
  const [draft, setDraft] = createSignal<string | undefined>(undefined);
  const nodeId = (): string => {
    const m = model();
    return m?.nodes.has(selected()) ? selected() : (m?.roots[0] ?? "");
  };
  const node = () => model()?.nodes.get(nodeId());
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
    setDraft(undefined);
  };
  return (
    <Show
      when={model()}
      fallback={
        <div class="oasis-editor-chart-gallery">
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
                  if (props.api.commands.canExecute("insertNativeSmartArt"))
                    props.api.commands.execute("insertNativeSmartArt", layout);
                  props.api.focusEditor();
                }}
              >
                <Text size="sm">{label(layout)}</Text>
              </SurfaceButton>
            )}
          </For>
        </div>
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
        <Text>{t("toolbar.smartArt.edit")}</Text>
        <SelectField
          label={t("toolbar.smartArt.layout")}
          value={model()?.layout}
          options={layouts.map((layout) => ({
            value: layout,
            label: label(layout),
          }))}
          onChange={(layout) => doAction("setSmartArtLayout", { layout })}
        />
        <SelectField
          label={t("toolbar.smartArt.node")}
          value={nodeId()}
          options={Array.from(model()?.nodes.values() ?? []).map((entry) => ({
            value: entry.id,
            label: entry.text || entry.id,
          }))}
          onChange={(id) => {
            setSelected(id);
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
            onClick={() => doAction("promoteSmartArtNode", nodeId())}
          >
            {t("toolbar.smartArt.promote")}
          </SurfaceButton>
          <SurfaceButton
            onClick={() => doAction("demoteSmartArtNode", nodeId())}
          >
            {t("toolbar.smartArt.demote")}
          </SurfaceButton>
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
      </div>
    </Show>
  );
}
