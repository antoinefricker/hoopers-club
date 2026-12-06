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
