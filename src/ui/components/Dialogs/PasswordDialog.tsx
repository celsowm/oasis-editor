import { createEffect, createSignal } from "solid-js";
import { useI18n } from "@/i18n/I18nContext.js";
import { TextField } from "@/ui/public/TextField.js";
import { Dialog } from "./Dialog.js";
import { DialogFooter } from "./DialogFooter.js";
import { JSX } from "solid-js";

export type PasswordDialogPurpose = "import" | "export";

export interface PasswordDialogProps {
  isOpen: boolean;
  purpose: PasswordDialogPurpose;
  onClose: () => void;
  onConfirm: (password: string) => void;
  error?: string;
  testIds?: {
    input?: string;
    cancel?: string;
    confirm?: string;
  };
}

export function PasswordDialog(props: PasswordDialogProps): JSX.Element {
  const t = useI18n();
  const [value, setValue] = createSignal("");
  let inputRef: HTMLInputElement | undefined;

  const title =
    props.purpose === "import"
      ? t("dialog.password.importTitle")
      : t("dialog.password.exportTitle");

  createEffect((): void => {
    if (props.isOpen) {
      setValue("");
      setTimeout((): void | undefined => inputRef?.focus(), 50);
    }
  });

  const handleConfirm = (): void => {
    props.onConfirm(value());
    props.onClose();
  };

  return (
    <Dialog
      isOpen={props.isOpen}
      title={title}
      onClose={props.onClose}
      footer={
        <DialogFooter
          onCancel={props.onClose}
          onConfirm={handleConfirm}
          cancelLabel={t("generic.cancel")}
          confirmLabel={t("generic.ok")}
          cancelTestId={props.testIds?.cancel}
          confirmTestId={props.testIds?.confirm}
          confirmDisabled={value().length === 0}
        />
      }
    >
      <TextField
        ref={inputRef}
        type="password"
        label={t("dialog.password.label")}
        value={value()}
        onChange={setValue}
        placeholder={t("dialog.password.placeholder")}
        error={props.error}
        onKeyDown={(e): false | void => {
          if (e.key === "Enter") {
            if (value().length > 0) handleConfirm();
            return false;
          }
          return undefined;
        }}
        data-testid={props.testIds?.input}
      />
    </Dialog>
  );
}
