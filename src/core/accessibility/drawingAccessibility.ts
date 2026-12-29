interface AccessibleDrawingMetadata {
  hidden?: boolean;
  decorative?: boolean;
  alt?: string;
}

/**
 * Resolves the accessible name exposed for a drawing. Decorative or hidden
 * drawings are ignored by assistive technology and carry no accessible name.
 */
export function resolveImageAccessibleName(
  image: AccessibleDrawingMetadata | undefined,
): string | undefined {
  if (!image || image.hidden || image.decorative) return undefined;
  const alt = image.alt?.trim();
  return alt ? alt : undefined;
}

/** Text box counterpart of {@link resolveImageAccessibleName}. */
export function resolveTextBoxAccessibleName(
  textBox: AccessibleDrawingMetadata | undefined,
): string | undefined {
  if (!textBox || textBox.hidden || textBox.decorative) return undefined;
  const alt = textBox.alt?.trim();
  return alt ? alt : undefined;
}
