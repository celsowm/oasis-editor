import type { ComponentProps } from "solid-js";
import { LinkDialog } from "@/ui/components/Dialogs/LinkDialog.js";
import { ImageAltDialog } from "@/ui/components/Dialogs/ImageAltDialog.js";
import { ImageCaptionDialog } from "@/ui/components/Dialogs/ImageCaptionDialog.js";
import { CommentComposerDialog } from "@/ui/components/Dialogs/CommentComposerDialog.js";
import type { EditorCommentComposer } from "./createEditorCommentComposer.js";
import { FontDialog } from "@/ui/components/Dialogs/FontDialog.js";
import { ParagraphDialog } from "@/ui/components/Dialogs/ParagraphDialog.js";
import { TablePropertiesDialog } from "@/ui/components/Dialogs/TablePropertiesDialog.js";
import { NewDocumentConfirmationDialog } from "@/ui/components/Dialogs/NewDocumentConfirmationDialog.js";
import { RevisionBulkDialog } from "@/ui/components/Dialogs/RevisionBulkDialog.js";
import { SymbolDialog } from "@/ui/components/Dialogs/SymbolDialog.js";
import { EquationDialog } from "@/ui/components/Dialogs/EquationDialog.js";
import { NativeChartDataDialog } from "@/ui/components/Dialogs/NativeChartDataDialog.js";
import { PasswordDialog } from "@/ui/components/Dialogs/PasswordDialog.js";
import type { EditorMathExpression } from "@/core/model.js";
import type { NativeChartDataDraft } from "@/core/commands/nativeChartData.js";
import { FindReplaceDialog } from "@/ui/components/FindReplace/FindReplaceDialog.js";
import { ContextMenu } from "@/ui/components/ContextMenu/ContextMenu.js";
import type { createEditorDialogs } from "./useEditorDialogs.js";
import { JSX } from "solid-js";

type EditorDialogsState = ReturnType<typeof createEditorDialogs>;

export interface EditorDialogsLayerProps {
  dialogs: EditorDialogsState;
  commentComposer: EditorCommentComposer;
  findReplace: ComponentProps<typeof FindReplaceDialog>["fr"];
  fontFamilyOptions: () => string[];
  fontSizeOptions: () => number[];
  contextMenuItems: () => ComponentProps<typeof ContextMenu>["items"];
  focusInput: () => void;
  applyLinkCommand: (href: string | null) => void;
  applyImageAltCommand: (alt: string) => void;
  applyImageCaptionCommand: (caption: string) => void;
  applyFontDialogValues: ComponentProps<typeof FontDialog>["onApply"];
  applyParagraphDialogValues: ComponentProps<typeof ParagraphDialog>["onApply"];
  setParagraphDialogDefault: NonNullable<
    ComponentProps<typeof ParagraphDialog>["onSetDefault"]
  >;
  applyTablePropertiesDialogValues: ComponentProps<
    typeof TablePropertiesDialog
  >["onApply"];
  confirmNewDocument: () => void;
  applyBulkRevisions: (action: "accept" | "reject") => void;
  insertSymbol: (symbol: string, fontFamily: string) => void;
  applyEquation: (
    expression: EditorMathExpression,
    targetRunId?: string,
  ) => void;
  applyNativeChartData: (draft: NativeChartDataDraft) => void;
  confirmPassword: (password: string) => void;
  cancelPassword: () => void;
  closeContextMenu: () => void;
}

/**
 * Presentational layer that mounts the editor's modal dialogs and context menu.
 * Holds no editor logic — it only binds dialog signals and command callbacks to
 * their respective UI components.
 */
export function EditorDialogsLayer(
  props: EditorDialogsLayerProps,
): JSX.Element {
  const {
    linkDialog,
    setLinkDialog,
    imageAltDialog,
    setImageAltDialog,
    imageCaptionDialog,
    setImageCaptionDialog,
    contextMenu,
    fontDialog,
    setFontDialog,
    paragraphDialog,
    setParagraphDialog,
    tablePropertiesDialog,
    setTablePropertiesDialog,
    newDocumentDialog,
    setNewDocumentDialog,
    revisionBulkDialog,
    setRevisionBulkDialog,
    symbolDialog,
    setSymbolDialog,
    equationDialog,
    setEquationDialog,
    nativeChartDataDialog,
    setNativeChartDataDialog,
    passwordDialog,
    setPasswordDialog,
  } = props.dialogs;

  return (
    <>
      <NewDocumentConfirmationDialog
        isOpen={newDocumentDialog().isOpen}
        onClose={(): void => {
          setNewDocumentDialog({ isOpen: false });
          props.focusInput();
        }}
        onConfirm={(): void => {
          setNewDocumentDialog({ isOpen: false });
          props.confirmNewDocument();
        }}
      />

      <RevisionBulkDialog
        isOpen={revisionBulkDialog().isOpen}
        action={revisionBulkDialog().action}
        count={revisionBulkDialog().count}
        onClose={(): void => {
          setRevisionBulkDialog({ ...revisionBulkDialog(), isOpen: false });
          props.focusInput();
        }}
        onConfirm={(): void => {
          const action = revisionBulkDialog().action;
          setRevisionBulkDialog({ ...revisionBulkDialog(), isOpen: false });
          props.applyBulkRevisions(action);
        }}
      />

      <SymbolDialog
        isOpen={symbolDialog().isOpen}
        onClose={(): void => {
          setSymbolDialog({ isOpen: false });
          props.focusInput();
        }}
        onInsert={(symbol, fontFamily): void => {
          setSymbolDialog({ isOpen: false });
          props.insertSymbol(symbol, fontFamily);
        }}
      />

      <EquationDialog
        isOpen={equationDialog().isOpen}
        initial={equationDialog().initial}
        onClose={(): void => {
          setEquationDialog({ isOpen: false });
          props.focusInput();
        }}
        onApply={(expression): void => {
          setEquationDialog({ isOpen: false });
          props.applyEquation(expression, equationDialog().targetRunId);
        }}
      />

      <NativeChartDataDialog
        isOpen={nativeChartDataDialog().isOpen}
        model={nativeChartDataDialog().model}
        initialDraft={nativeChartDataDialog().initialDraft}
        sourceBacked={nativeChartDataDialog().sourceBacked}
        onClose={(): void => {
          setNativeChartDataDialog({ isOpen: false });
          props.focusInput();
        }}
        onApply={(draft): void => {
          setNativeChartDataDialog({ isOpen: false });
          props.applyNativeChartData(draft);
        }}
      />

      <PasswordDialog
        isOpen={passwordDialog().isOpen}
        purpose={passwordDialog().purpose}
        error={passwordDialog().error}
        onClose={(): void => {
          setPasswordDialog({
            isOpen: false,
            purpose: "import",
            error: undefined,
          });
          props.focusInput();
          props.cancelPassword();
        }}
        onConfirm={(password): void => {
          setPasswordDialog({
            isOpen: false,
            purpose: "import",
            error: undefined,
          });
          props.focusInput();
          props.confirmPassword(password);
        }}
        testIds={{
          input: "editor-password-input",
          cancel: "editor-password-cancel",
          confirm: "editor-password-confirm",
        }}
      />

      <LinkDialog
        isOpen={linkDialog().isOpen}
        initialHref={linkDialog().initialHref}
        onClose={(): void => {
          setLinkDialog({ ...linkDialog(), isOpen: false });
          props.focusInput();
        }}
        onConfirm={(href): void => props.applyLinkCommand(href.trim() || null)}
      />

      <ImageAltDialog
        isOpen={imageAltDialog().isOpen}
        initialAlt={imageAltDialog().initialAlt}
        onClose={(): void => {
          setImageAltDialog({ ...imageAltDialog(), isOpen: false });
          props.focusInput();
        }}
        onConfirm={(alt): void => props.applyImageAltCommand(alt.trim())}
      />

      <ImageCaptionDialog
        isOpen={imageCaptionDialog().isOpen}
        initialCaption={imageCaptionDialog().initialCaption}
        onClose={(): void => {
          setImageCaptionDialog({ ...imageCaptionDialog(), isOpen: false });
          props.focusInput();
        }}
        onConfirm={(caption): void =>
          props.applyImageCaptionCommand(caption.trim())
        }
      />

      <CommentComposerDialog composer={props.commentComposer} />

      <FindReplaceDialog fr={props.findReplace} />

      <FontDialog
        isOpen={fontDialog().isOpen}
        initial={fontDialog().initial}
        familyOptions={props.fontFamilyOptions()}
        sizeOptions={props.fontSizeOptions()}
        onClose={(): void => {
          setFontDialog({ ...fontDialog(), isOpen: false });
          props.focusInput();
        }}
        onApply={props.applyFontDialogValues}
      />

      <ParagraphDialog
        isOpen={paragraphDialog().isOpen}
        initial={paragraphDialog().initial}
        onClose={(): void => {
          setParagraphDialog({ ...paragraphDialog(), isOpen: false });
          props.focusInput();
        }}
        onApply={props.applyParagraphDialogValues}
        onSetDefault={props.setParagraphDialogDefault}
      />

      <TablePropertiesDialog
        isOpen={tablePropertiesDialog().isOpen}
        initial={tablePropertiesDialog().initial}
        onClose={(): void => {
          setTablePropertiesDialog({
            ...tablePropertiesDialog(),
            isOpen: false,
          });
          props.focusInput();
        }}
        onApply={props.applyTablePropertiesDialogValues}
      />

      <ContextMenu
        isOpen={contextMenu().isOpen}
        x={contextMenu().x}
        y={contextMenu().y}
        items={props.contextMenuItems()}
        onClose={props.closeContextMenu}
      />
    </>
  );
}
