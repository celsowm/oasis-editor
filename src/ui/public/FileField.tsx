import { Show, createUniqueId, splitProps, type JSX } from "solid-js";

export interface FileFieldProps extends Omit<
  JSX.InputHTMLAttributes<HTMLInputElement>,
  "onChange" | "type"
> {
  label?: string;
  description?: string;
  error?: string;
  onFile?: (file: File) => void;
}

export function FileField(props: FileFieldProps): JSX.Element {
  const fallbackId = createUniqueId();
  const [local, others] = splitProps(props, [
    "label",
    "description",
    "error",
    "onFile",
    "class",
    "classList",
    "id",
  ]);
  const id = (): string => local.id ?? fallbackId;
  const descriptionId = (): string => `${id()}-description`;
  const errorId = (): string => `${id()}-error`;
  return (
    <label
      class={`oasis-editor-ui-field ${local.class ?? ""}`}
      classList={local.classList}
      for={id()}
    >
      <Show when={local.label}>
        <span class="oasis-editor-ui-field-label">{local.label}</span>
      </Show>
      <input
        id={id()}
        type="file"
        class="oasis-editor-ui-input"
        aria-invalid={local.error ? "true" : undefined}
        aria-describedby={[
          local.description ? descriptionId() : null,
          local.error ? errorId() : null,
        ]
          .filter(Boolean)
          .join(" ")}
        onChange={(event): void => {
          const file = event.currentTarget.files?.[0];
          if (file) local.onFile?.(file);
        }}
        {...others}
      />
      <Show when={local.description}>
        <span id={descriptionId()} class="oasis-editor-ui-field-description">
          {local.description}
        </span>
      </Show>
      <Show when={local.error}>
        <span id={errorId()} class="oasis-editor-ui-field-error">
          {local.error}
        </span>
      </Show>
    </label>
  );
}
