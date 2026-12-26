import type { ToolbarItem } from "@/ui/components/Toolbar/schema/items.js";
import {
  ImageSizeField,
  ImageCropMenu,
} from "@/ui/components/Toolbar/controls/ImageSizeControls.js";

export function appendImageFormatItems(items: ToolbarItem[]): void {
  // --- Image Format (contextual tab): Size group (crop + height/width) ---
  items.push({
    type: "menu",
    id: "editor-toolbar-image-crop",
    testId: "editor-toolbar-image-crop",
    iconName: "crop",
    tooltipKey: "image.crop",
    labelKey: "image.crop",
    ribbonSize: "large",
    isActive: (api) => api.commands.state("imageCrop").isActive,
    panelClass: "oasis-editor-image-crop-panel",
    content: { kind: "custom", render: (api) => ImageCropMenu({ api }) },
  });
  items.push({
    type: "custom",
    id: "editor-toolbar-image-height",
    testId: "editor-toolbar-image-height",
    render: (api) => ImageSizeField({ api, dimension: "height" }),
  });
  items.push({
    type: "custom",
    id: "editor-toolbar-image-width",
    testId: "editor-toolbar-image-width",
    render: (api) => ImageSizeField({ api, dimension: "width" }),
  });

  // --- Image Format (contextual tab): Picture Styles group ---
  items.push({
    type: "pictureBorder",
    id: "editor-toolbar-image-border",
    testId: "editor-toolbar-image-border",
    command: "imageBorder",
    labelKey: "image.border",
    tooltipKey: "image.border",
    ribbonSize: "large",
  });
}
