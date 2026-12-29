import { createSignal, Show, type JSX } from "solid-js";
import { useI18n } from "@/i18n/I18nContext.js";
import { TextField } from "@/ui/public/TextField.js";
import { SelectField } from "@/ui/public/SelectField.js";
import { SurfaceButton } from "@/ui/public/SurfaceButton.js";
import { Text } from "@/ui/public/Text.js";
import type { EditorRubyAlign } from "@/core/model.js";
import type { PhoneticGuideTarget } from "@/core/commands/phoneticGuide.js";
import type { ToolbarActionApi } from "./schema/items.js";

export function PhoneticGuidePanel(props: {
  api: ToolbarActionApi;
}): JSX.Element {
  const t = useI18n();
  const initial = props.api.commands.state("setPhoneticGuide").value as
    PhoneticGuideTarget | undefined;
  const [reading, setReading] = createSignal(initial?.ruby ?? "");
  const [size, setSize] = createSignal(String(initial?.size ?? 6));
  const [offset, setOffset] = createSignal(
    String(Number((initial?.offset ?? 0).toFixed(2))),
  );
  const [align, setAlign] = createSignal<EditorRubyAlign>(
    initial?.align ?? "center",
  );
  const [error, setError] = createSignal(false);
  const apply = (remove = false): boolean => {
    const text = reading();
    const numericSize = Number(size());
    const numericOffset = Number(offset());
    if (
      !remove &&
      (!text ||
        (Array.from(text).length > 255 && text !== initial?.ruby) ||
        !Number.isFinite(numericSize) ||
        numericSize < 1 ||
        !Number.isFinite(numericOffset))
    ) {
      setError(true);
      return false;
    }
    const current = props.api.commands.state("setPhoneticGuide").value as
      PhoneticGuideTarget | undefined;
    if (
      !current ||
      current.key !== initial?.key ||
      current.base !== initial?.base ||
      current.ruby !== initial?.ruby
    ) {
      setError(true);
      return false;
    }
    if (
      !remove &&
      current.ruby === text &&
      current.align === align() &&
      current.size === numericSize &&
      Math.abs(current.offset - numericOffset) < 0.000001
    ) {
      props.api.focusEditor();
      return true;
    }
    const success = props.api.commands.execute(
      "setPhoneticGuide",
      remove
        ? { ruby: null }
        : {
            ruby: text,
            size: numericSize,
            offset: numericOffset,
            align: align(),
          },
    );
    if (!success) {
      setError(true);
      return false;
    }
    props.api.focusEditor();
    return true;
  };
  return (
    <div
      role="dialog"
      aria-label={t("ruby.title")}
      style={{
        padding: "12px",
        display: "grid",
        gap: "8px",
        "min-width": "240px",
      }}
    >
      <Show when={initial} fallback={<Text>{t("ruby.selectText")}</Text>}>
        <TextField
          label={t("ruby.base")}
          value={initial?.base ?? ""}
          readonly
        />
        <TextField
          label={t("ruby.reading")}
          value={reading()}
          onChange={setReading}
        />
        <SelectField
          label={t("ruby.alignment")}
          value={align()}
          onChange={(value) => setAlign(value as EditorRubyAlign)}
          options={[
            { value: "center", label: t("ruby.center") },
            { value: "left", label: t("ruby.left") },
            { value: "right", label: t("ruby.right") },
            { value: "rightVertical", label: t("ruby.right") },
            { value: "distributeLetter", label: t("ruby.distributeLetter") },
            { value: "distributeSpace", label: t("ruby.distributeSpace") },
          ]}
        />
        <TextField
          label={t("ruby.size")}
          type="number"
          min="1"
          max="1584"
          step="0.5"
          value={size()}
          onChange={setSize}
        />
        <TextField
          label={t("ruby.offset")}
          type="number"
          step="0.5"
          value={offset()}
          onChange={setOffset}
        />
        <Show when={error()}>
          <Text role="alert" tone="danger">
            {t("ruby.invalid")}
          </Text>
        </Show>
        <div>
          <SurfaceButton
            onClick={(event) => {
              if (!apply()) event.stopPropagation();
            }}
          >
            {t("ruby.apply")}
          </SurfaceButton>{" "}
          <Show when={initial?.ruby !== undefined}>
            <SurfaceButton
              onClick={(event) => {
                if (!apply(true)) event.stopPropagation();
              }}
            >
              {t("ruby.remove")}
            </SurfaceButton>
          </Show>
        </div>
      </Show>
    </div>
  );
}
