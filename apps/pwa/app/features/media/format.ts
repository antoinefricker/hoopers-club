const number = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

/** A file size as a person reads it: "850 Ko", "2,3 Mo". Binary units, French symbols. */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${number.format(bytes)} o`;
  if (bytes < 1024 * 1024) return `${number.format(bytes / 1024)} Ko`;
  return `${number.format(bytes / (1024 * 1024))} Mo`;
}

/** "1600 × 900 px". */
export function formatDimensions(width: number, height: number): string {
  return `${new Intl.NumberFormat('fr-FR', { useGrouping: false }).format(width)} × ${new Intl.NumberFormat('fr-FR', { useGrouping: false }).format(height)} px`;
}

/** The longest alternative text shown in full, in the panel of an image. */
export const ALT_TEXT_PREVIEW_LENGTH = 180;

/**
 * A text cut after `limit` characters, at the end of the word it ends in, and followed by "…".
 * The cut never falls inside a word. A text that fits, or whose last word is the one the limit
 * falls in, is returned as it is.
 */
export function truncateAtWord(text: string, limit = ALT_TEXT_PREVIEW_LENGTH): string {
  if (text.length <= limit) return text;
  const end = text.slice(limit).search(/\s/);
  if (end === -1) return text;
  return `${text.slice(0, limit + end).trimEnd()}…`;
}
