import { createSignal, For, Show, useContext, type JSX } from "solid-js";
import { TextField } from "@/ui/public/TextField.js";
import { FileField } from "@/ui/public/FileField.js";
import { Button } from "@/ui/public/Button.js";
import { Checkbox } from "@/ui/public/Checkbox.js";
import { SelectField } from "@/ui/public/SelectField.js";
import { Text } from "@/ui/public/Text.js";
import { StatusText } from "@/ui/public/StatusText.js";
import { PopoverBranchContext } from "../primitives/popoverBranch.js";
import type { ToolbarActionApi } from "../schema/items.js";
import type { InlineContentControlKind } from "@/core/commands/contentControlInsertion.js";

const KINDS: readonly InlineContentControlKind[] = [
  "text",
  "richText",
  "buildingBlock",
  "picture",
  "group",
  "equation",
  "citation",
  "bibliography",
  "comboBox",
  "dropDownList",
  "date",
  "checkbox",
];

/**
 * In-ribbon authoring surface for `insertContentControl` (OX-012 slice A).
 * The picker builds a typed payload; validation mirrors the command-group
 * guard, so an invalid request never reaches the transaction layer.
 */
export function ContentControlPanel(props: {
  api: ToolbarActionApi;
}): JSX.Element {
  const t = props.api.t;
  const branch = useContext(PopoverBranchContext);
  const command = "insertContentControl";
  const [kind, setKind] = createSignal<InlineContentControlKind>("text");
  const [alias, setAlias] = createSignal("");
  const [tag, setTag] = createSignal("");
  const [listItems, setListItems] = createSignal("");
  const [checked, setChecked] = createSignal(false);
  const [error, setError] = createSignal(false);
  const [pictureError, setPictureError] = createSignal(false);
  const [buildingBlockName, setBuildingBlockName] = createSignal("");
  const [buildingBlockError, setBuildingBlockError] = createSignal(false);
  const buildingBlocks = (): string[] => {
    const value = props.api.commands.state("buildingBlocks").value;
    return Array.isArray(value)
      ? value.filter((entry): entry is string => typeof entry === "string")
      : [];
  };

  const enabled = (): boolean => props.api.commands.state(command).isEnabled;
  const payload = (): unknown => {
    const items = listItems()
      .split(",")
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
    const value: Record<string, unknown> = { kind: kind() };
    if (alias().trim()) value.alias = alias().trim();
    if (tag().trim()) value.tag = tag().trim();
    if (items.length) value.listItems = items;
    if (kind() === "checkbox") value.checked = checked();
    return value;
  };
  const valid = (): boolean => {
    if (!enabled()) return false;
    const value = payload() as Record<string, unknown>;
    return (
      KINDS.includes(value.kind as InlineContentControlKind) &&
      (value.listItems === undefined ||
        (Array.isArray(value.listItems) && value.listItems.length <= 100)) &&
      JSON.stringify(value).length <= 4096
    );
  };

  function submit(): void {
    if (!valid() || !props.api.commands.canExecute(command, payload())) {
      setError(true);
      return;
    }
    if (props.api.commands.execute(command, payload()) !== true) {
      setError(true);
      return;
    }
    branch?.closeAll();
    props.api.focusEditor();
  }

  async function replacePicture(file: File): Promise<void> {
    setPictureError(false);
    const src = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (): void => {
        if (typeof reader.result === "string") resolve(reader.result);
        else reject(new Error("unreadable"));
      };
      reader.onerror = (): void => reject(new Error("unreadable"));
      reader.readAsDataURL(file);
    }).catch(() => "");
    if (!src) {
      setPictureError(true);
      return;
    }
    const dimensions = await new Promise<{ width: number; height: number }>(
      (resolve) => {
        if (typeof Image === "undefined") {
          resolve({ width: 96, height: 96 });
          return;
        }
        const image = new Image();
        image.onload = (): void =>
          resolve({
            width: image.naturalWidth || 96,
            height: image.naturalHeight || 96,
          });
        image.onerror = (): void => resolve({ width: 96, height: 96 });
        image.src = src;
      },
    );
    const payload = { src, ...dimensions, alt: file.name };
    if (
      !props.api.commands.canExecute("setContentControlPicture", payload) ||
      props.api.commands.execute("setContentControlPicture", payload) !== true
    ) {
      setPictureError(true);
      return;
    }
    branch?.closeAll();
    props.api.focusEditor();
  }

  function saveBlock(): void {
    const name = buildingBlockName().trim();
    if (
      !name ||
      !props.api.commands.canExecute("saveBuildingBlock", { name }) ||
      props.api.commands.execute("saveBuildingBlock", { name }) !== true
    ) {
      setBuildingBlockError(true);
      return;
    }
    setBuildingBlockError(false);
    setBuildingBlockName("");
    props.api.focusEditor();
  }

  function insertBlock(name: string): void {
    if (
      !props.api.commands.canExecute("insertBuildingBlock", name) ||
      props.api.commands.execute("insertBuildingBlock", name) !== true
    ) {
      setBuildingBlockError(true);
      return;
    }
    setBuildingBlockError(false);
    branch?.closeAll();
    props.api.focusEditor();
  }

  function deleteBlock(name: string): void {
    if (
      !props.api.commands.canExecute("deleteBuildingBlock", name) ||
      props.api.commands.execute("deleteBuildingBlock", name) !== true
    ) {
      setBuildingBlockError(true);
      return;
    }
    setBuildingBlockError(false);
  }

  return (
    <>
      <form
        class="oasis-index-entry-panel"
        data-testid="editor-content-control-panel"
        onClick={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          submit();
        }}
      >
        <Text as="p" size="sm">
          {t("ribbon.insertContentControl")}
        </Text>
        <SelectField
          label={t("contentControl.panel.kind")}
          value={kind()}
          onChange={(value) => {
            setKind(value as InlineContentControlKind);
            setError(false);
          }}
          options={KINDS.map((item) => ({ value: item, label: item }))}
          data-testid="editor-content-control-kind"
        />
        <TextField
          label={t("contentControl.panel.alias")}
          value={alias()}
          onChange={(value) => {
            setAlias(value);
            setError(false);
          }}
          data-testid="editor-content-control-alias"
        />
        <TextField
          label={t("contentControl.panel.tag")}
          value={tag()}
          onChange={(value) => {
            setTag(value);
            setError(false);
          }}
          data-testid="editor-content-control-tag"
        />
        <TextField
          label={t("contentControl.panel.listItems")}
          value={listItems()}
          onChange={(value) => {
            setListItems(value);
            setError(false);
          }}
          data-testid="editor-content-control-list"
        />
        <Checkbox
          label={t("contentControl.panel.checked")}
          checked={checked()}
          onChange={setChecked}
        />
        <Button type="submit" disabled={!valid()}>
          {t("contentControl.panel.insert")}
        </Button>
        <Show when={error()}>
          <StatusText tone="danger">
            {t("contentControl.panel.error")}
          </StatusText>
        </Show>
      </form>
      <form
        class="oasis-index-entry-panel"
        data-testid="editor-picture-content-control-panel"
        onClick={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        <Text as="p" size="sm">
          {t("contentControl.panel.replacePicture")}
        </Text>
        <FileField
          label={t("contentControl.panel.pictureFile")}
          accept="image/*"
          data-testid="editor-content-control-picture-file"
          onFile={(file) => void replacePicture(file)}
        />
        <Show when={pictureError()}>
          <StatusText tone="danger">
            {t("contentControl.panel.replaceError")}
          </StatusText>
        </Show>
      </form>
      <form
        class="oasis-index-entry-panel"
        data-testid="editor-building-block-gallery"
        onClick={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          saveBlock();
        }}
      >
        <Text as="p" size="sm">
          {t("contentControl.panel.buildingBlocks")}
        </Text>
        <For each={buildingBlocks()}>
          {(name) => (
            <div>
              <Button
                type="button"
                onClick={() => insertBlock(name)}
                data-testid={`editor-building-block-insert-${name}`}
              >
                {name}
              </Button>
              <Button
                type="button"
                onClick={() => deleteBlock(name)}
                data-testid={`editor-building-block-delete-${name}`}
              >
                {t("contentControl.panel.deleteBuildingBlock")}
              </Button>
            </div>
          )}
        </For>
        <TextField
          label={t("contentControl.panel.buildingBlockName")}
          value={buildingBlockName()}
          onChange={(value) => {
            setBuildingBlockName(value);
            setBuildingBlockError(false);
          }}
          data-testid="editor-building-block-name"
        />
        <Button type="submit" disabled={!buildingBlockName().trim()}>
          {t("contentControl.panel.saveBuildingBlock")}
        </Button>
        <Show when={buildingBlockError()}>
          <StatusText tone="danger">
            {t("contentControl.panel.replaceError")}
          </StatusText>
        </Show>
      </form>
    </>
  );
}
