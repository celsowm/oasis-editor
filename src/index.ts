import "./styles/oasis-editor.css";

export { createOasisEditor } from "./app/bootstrap/createOasisEditorApp.js";
export type { OasisEditorInstance } from "./app/bootstrap/createOasisEditorApp.js";
export type {
  OasisEditorClient,
  OasisEditorClientEvent,
  OasisEditorClientEvents,
  OasisEditorClientEventHandler,
  OasisEditorDocumentApi,
  OasisEditorExportApi,
  OasisEditorFocusApi,
  OasisEditorHistoryApi,
  OasisEditorImportApi,
  OasisEditorDataIoApi,
  OasisEditorEditApi,
  OasisEditorQueryApi,
  OasisEditorSelectionApi,
  OasisEditorUiApi,
  OasisEditorUiState,
} from "./app/client/OasisEditorClient.js";

export { createOasisEditorContainer } from "./app/bootstrap/createOasisEditorContainer.js";
export type { OasisEditorContainerInstance } from "./app/bootstrap/createOasisEditorContainer.js";

export { OasisEditorContainer } from "./ui/OasisEditorContainer.js";
export type { OasisEditorContainerProps } from "./ui/OasisEditorContainer.js";

export { OasisEditorAppLazy } from "./ui/OasisEditorAppLazy.js";
export { OasisEditorLoading } from "./ui/OasisEditorLoading.js";
export type { OasisEditorLoadingProps } from "./ui/OasisEditorLoading.js";
export { Editor } from "./core/Editor.js";
export { CommandRegistry } from "./core/commands/CommandRegistry.js";
export {
  commandRefName,
  resolveCommandRef,
} from "./core/commands/CommandRef.js";
export * as Proofing from "./core/proofing/index.js";
export { createEditorCommandBus } from "./core/commands/CommandBus.js";
export { OASIS_BUILTIN_COMMANDS } from "./core/commands/builtinCommands.js";
export type { OasisBuiltinCommand } from "./core/commands/builtinCommands.js";
export type {
  PhoneticGuidePayload,
  PhoneticGuideTarget,
} from "./core/commands/phoneticGuide.js";
export type {
  CommandPayloadArgs,
  InsertTablePayload,
  OasisCommandName,
  OasisCommandPayloads,
  OasisCommandResults,
  SetFontSizePayload,
  SetPageMarginsPayload,
  SetSpecialIndentPayload,
  TypedCommandBus,
} from "./core/commands/publicCommandTypes.js";
export type {
  EditorImageCropFit,
  EditorImageCropShape,
  EditorMathExpression,
  EditorMathNode,
} from "./core/model.js";
export { PluginCollection } from "./core/plugins/PluginCollection.js";
export { mount } from "./ui/mount.js";
export { DocumentShell } from "./ui/shells/DocumentShell.js";
export { InlineShell } from "./ui/shells/InlineShell.js";
export { BalloonShell } from "./ui/shells/BalloonShell.js";
export { Dialog } from "./ui/components/Dialogs/Dialog.js";
export type { DialogProps } from "./ui/components/Dialogs/Dialog.js";
export { Tabs } from "./ui/components/Tabs/Tabs.js";
export type { TabsItem, TabsProps } from "./ui/components/Tabs/Tabs.js";
export {
  ActionRow,
  Button,
  Checkbox,
  ColorField,
  DialogFooter,
  FieldGroup,
  FieldRow,
  FloatingActionButton,
  FormField,
  Grid,
  Heading,
  IconButton,
  NumberField,
  Radio,
  RadioGroup,
  Stack,
  StatusText,
  SurfaceButton,
  SelectField,
  SidePanel,
  SidePanelBody,
  SidePanelFooter,
  SidePanelHeader,
  Text,
  TextAreaField,
  TextField,
  ToggleChip,
} from "./ui/public/index.js";
export type {
  ActionRowProps,
  ButtonProps,
  CheckboxProps,
  ColorFieldProps,
  DialogFooterProps,
  FieldGroupProps,
  FieldRowProps,
  FloatingActionButtonProps,
  FormFieldProps,
  GridOffset,
  GridProps,
  GridSize,
  HeadingProps,
  IconButtonProps,
  NumberFieldProps,
  RadioGroupOption,
  RadioGroupProps,
  RadioProps,
  ResponsiveValue,
  StatusTextProps,
  StackProps,
  SurfaceButtonProps,
  SelectFieldOption,
  SelectFieldProps,
  SidePanelProps,
  SidePanelSectionProps,
  TextAreaFieldProps,
  TextProps,
  TextFieldProps,
  ToggleChipProps,
} from "./ui/public/index.js";
export type {
  OasisPlugin,
  OasisEditor,
  OasisCommand,
  OasisCommandContext,
  OasisCommandRegistry,
  CommandState,
  FloatingActionContribution,
  FloatingActionPlacement,
  FloatingActionScope,
  OasisPluginUiContributions,
  OasisPluginUiRegistry,
  OasisPluginUiSnapshot,
  PluginUiRenderContext,
  PluginReference,
  SidePanelContribution,
  SidePanelMode,
  Unsubscribe,
} from "./core/plugin.js";
export type { EditorDocument, EditorState } from "./core/model.js";
export { importDocxToEditorDocument } from "./import/docx/importDocxToEditorDocument.js";
export {
  exportEditorDocumentToDocx,
  exportEditorDocumentToDocxBlob,
} from "./export/docx/exportEditorDocumentToDocx.js";
export {
  exportEditorDocumentToDocxPreservingSource,
  exportEditorDocumentToDocxBlobPreservingSource,
} from "./export/docx/exportEditorDocumentToDocxPreservingSource.js";
export {
  exportEditorDocumentToFlatOpc,
  exportEditorDocumentToFlatOpcBlob,
} from "./export/docx/exportEditorDocumentToFlatOpc.js";
export { importHtmlToEditorDocument } from "./import/html/importHtmlToEditorDocument.js";
export { exportEditorDocumentToHtml } from "./export/html/exportEditorDocumentToHtml.js";
export type { HtmlExportOptions } from "./export/html/exportEditorDocumentToHtml.js";
export {
  EDITOR_SCHEMA_VERSION,
  createDocument,
  createParagraph,
  createHeading,
  createTable,
  cloneDocument,
  normalizeDocument,
  validateDocument,
} from "./app/client/publicDocumentApi.js";
export type {
  ApplyEditRequest,
  ApplyEditValue,
  DocumentMatch,
  DocumentOutlineItem,
  DocumentRange,
  DocumentSelector,
  EditActor,
  EditOperation,
  OasisError,
  OasisErrorCode,
  OasisResult,
  OasisWarning,
  SemanticDocumentSnapshot,
  SemanticNode,
} from "./app/client/publicDocumentApi.js";
export {
  projectTrackedRevisions,
  resolveAllTrackedRevisions,
  resolveTrackedRevision,
} from "./core/document/trackedRevisions.js";
export type {
  EditorTrackedRevisionAction,
  EditorTrackedRevisionIssue,
  EditorTrackedRevisionIssueKind,
  EditorTrackedRevisionResolutionResult,
  EditorTrackedRevisionView,
} from "./core/document/trackedRevisions.js";

export type { DocumentPersistence } from "./app/controllers/useEditorPersistence.js";
export type { ImportProgressState } from "./app/controllers/useEditorDocumentIO.js";
export type {
  CommandRef,
  ResolvedCommandRef,
} from "./core/commands/CommandRef.js";
export type { CommandBus } from "./core/commands/CommandBus.js";

// ---------------------------------------------------------------------------
// Toolbar subsystem — public, client-extensible API
// ---------------------------------------------------------------------------
export type {
  OasisEditorAppProps,
  ToolbarLayoutMode,
  ToolbarViewMode,
} from "./ui/OasisEditorApp.js";

export type {
  RibbonRow,
  RibbonGroupLayout,
  RibbonGroupGrid,
  RibbonGroupResizePolicy,
  RibbonGroupResizeState,
  RibbonTabId,
  RibbonSize,
  ToolbarItem,
  ToolbarItemType,
  ButtonItem,
  ToggleItem,
  SplitItem,
  MenuItem,
  MenuContent,
  SelectItem,
  SelectOption,
  StyleGalleryItem,
  ToolbarDocumentStyle,
  ColorPickerItem,
  GridPickerItem,
  SeparatorItem,
  GroupItem,
  CustomItem,
  ToolbarActionApi,
  ToolbarCommandState,
  ItemReactiveOverrides,
} from "./ui/components/Toolbar/schema/items.js";
export { RIBBON_TABS } from "./ui/components/Toolbar/schema/items.js";
export type {
  ColorPalette,
  ColorSwatch,
  ThemeColor,
} from "./ui/components/Toolbar/schema/palette.js";

export { createToolbarRegistry } from "./ui/components/Toolbar/registry/ToolbarRegistry.js";
export type {
  ToolbarMoveTarget,
  ToolbarRegistry,
} from "./ui/components/Toolbar/registry/ToolbarRegistry.js";

export { MenuRegistry } from "./ui/components/Menubar/menuRegistry.js";
export type {
  MenubarHost,
  MenuItem as MenubarItem,
} from "./ui/components/Menubar/menuRegistry.js";

export { DEFAULT_PALETTE } from "./ui/components/Toolbar/presets/defaultPalette.js";
export { createDefaultToolbarPreset } from "./ui/components/Toolbar/presets/defaultToolbar.js";
export { OASIS_TOOLBAR_ITEMS } from "./ui/components/Toolbar/presets/builtinToolbarIds.js";
export type { OasisToolbarItemId } from "./ui/components/Toolbar/presets/builtinToolbarIds.js";
export { OASIS_MENU_ITEMS } from "./ui/components/Menubar/builtinMenuIds.js";
export type { OasisMenuItemId } from "./ui/components/Menubar/builtinMenuIds.js";

export { Toolbar } from "./ui/components/Toolbar/Toolbar.js";
export type { ToolbarProps } from "./ui/components/Toolbar/Toolbar.js";
export { buildRibbonTabDefinitions } from "./ui/components/Toolbar/ribbon/ribbonModel.js";
export type {
  RibbonGroupModel,
  ResolvedRibbonGroupModel,
  RibbonGroupWidth,
  RibbonTabDefinition,
} from "./ui/components/Toolbar/ribbon/ribbonModel.js";

export { registerToolbarRenderer } from "./ui/components/Toolbar/renderers/renderers.js";
export type { RendererProps } from "./ui/components/Toolbar/renderers/renderers.js";
export { StyleGallery } from "./ui/components/Toolbar/StyleGallery.js";
export type { StyleGalleryProps } from "./ui/components/Toolbar/StyleGallery.js";

// Toolbar UI primitives — for building custom controls consistent with built-ins.
export { Popover } from "./ui/components/Toolbar/primitives/Popover.js";
export type {
  PopoverProps,
  PopoverTriggerApi,
} from "./ui/components/Toolbar/primitives/Popover.js";
export {
  Menu,
  Menu as ToolbarMenu,
} from "./ui/components/Toolbar/primitives/Menu.js";
export type { MenuProps } from "./ui/components/Toolbar/primitives/Menu.js";
export { Button as ToolbarButton } from "./ui/components/Toolbar/primitives/Button.js";
export type { ToolbarButtonProps } from "./ui/components/Toolbar/primitives/Button.js";
export {
  Select,
  Select as ToolbarSelect,
} from "./ui/components/Toolbar/primitives/Select.js";
export type { ToolbarSelectProps } from "./ui/components/Toolbar/primitives/Select.js";
export {
  Separator,
  Separator as ToolbarSeparator,
} from "./ui/components/Toolbar/primitives/Separator.js";
export type { SeparatorProps } from "./ui/components/Toolbar/primitives/Separator.js";
export {
  SplitButton,
  SplitButton as ToolbarSplitButton,
} from "./ui/components/Toolbar/primitives/SplitButton.js";
export type { SplitButtonProps } from "./ui/components/Toolbar/primitives/SplitButton.js";
export {
  ColorPicker,
  ColorPicker as ToolbarColorPicker,
} from "./ui/components/Toolbar/primitives/ColorPicker.js";
export type {
  ColorPickerKind,
  ColorPickerProps,
} from "./ui/components/Toolbar/primitives/ColorPicker.js";
export {
  GridPicker,
  GridPicker as ToolbarGridPicker,
} from "./ui/components/Toolbar/primitives/GridPicker.js";
export type { GridPickerProps } from "./ui/components/Toolbar/primitives/GridPicker.js";
