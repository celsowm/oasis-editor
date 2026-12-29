import type { EditorImageBorder } from "@/core/model.js";
import type { EssentialsImageCapability } from "@/plugins/internal/essentialsCapabilities.js";
import { MERGE_KEYS } from "@/core/transactionMergeKeys.js";
import {
  getSelectedImageCropShape,
  getSelectedImageBorder,
  getSelectedImageSizeCm,
  getSelectedImageTransparency,
  canResetSelectedImage,
  getSelectedImageDecorative,
  setSelectedImageDecorative,
} from "@/core/commands/image.js";
import type { CreateEditorEssentialsPluginOptions } from "./types.js";

export function buildEssentialsImage(
  options: CreateEditorEssentialsPluginOptions,
): EssentialsImageCapability {
  return {
    promptAlt: (): void => options.commandsController.promptForImageAlt(),
    getDecorative: (): boolean | null =>
      getSelectedImageDecorative(options.state()),
    setDecorative: (decorative): void =>
      options.applyTransactionalState(
        (current) => setSelectedImageDecorative(current, decorative),
        { mergeKey: MERGE_KEYS.imageDecorative },
      ),
    promptCaption: (): void =>
      options.commandsController.promptForImageCaption(),
    isSelected: (): boolean => Boolean(options.selectedImageRun()),
    getSizeCm: (): { width: number; height: number } | null =>
      getSelectedImageSizeCm(options.state()),
    setWidthCm: (cm): void =>
      options.commandsController.applyImageWidthCmCommand(cm),
    setHeightCm: (cm): void =>
      options.commandsController.applyImageHeightCmCommand(cm),
    isCropActive: (): boolean => options.imageCropMode.isActive(),
    toggleCrop: (): void => options.imageCropMode.toggle(),
    applyCropAspect: (preset): void =>
      options.commandsController.applyImageCropAspectCommand(preset),
    getCropShape: (): string | null =>
      getSelectedImageCropShape(options.state())?.preset ?? null,
    applyCropShape: (preset): void =>
      options.commandsController.applyImageCropShapeCommand(preset),
    applyCropFill: (): void =>
      options.commandsController.applyImageCropFillCommand(),
    applyCropFit: (): void =>
      options.commandsController.applyImageCropFitCommand(),
    resetCrop: (): void => options.commandsController.resetImageCropCommand(),
    getBorder: (): EditorImageBorder | null =>
      getSelectedImageBorder(options.state()),
    setBorder: (patch): void =>
      options.commandsController.applyImageBorderCommand(patch),
    flip: (axis): void => options.commandsController.flipImageCommand(axis),
    rotate: (direction): void =>
      options.commandsController.rotateImageCommand(direction),
    getTransparency: (): number | null =>
      getSelectedImageTransparency(options.state()),
    setTransparency: (transparency): void =>
      options.commandsController.applyImageTransparencyCommand(transparency),
    reset: (): void => options.commandsController.resetImageCommand(),
    canReset: (): boolean => canResetSelectedImage(options.state()),
  };
}
