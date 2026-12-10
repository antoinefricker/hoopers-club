// Pure rules of the site settings: no database, no request. The header of the public site, the
// live preview in the admin form and the tests all apply them.
import type { Actor } from '../access/types';

/** The settings of the site are changed by an admin, globally. Everyone can read them. */
export function canManageSiteSettings(actor: Actor): boolean {
  return actor.assignments.some(
    (assignment) => assignment.role === 'admin' && assignment.scopeId === null,
  );
}

/** The colour of the header on a fresh install: a near-black that matches the neutral theme. */
export const DEFAULT_HEADER_COLOR = '#18181b';

const FULL_HEX = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;
const SHORT_HEX = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i;

/**
 * The stored form of a colour typed as `#rgb` or `#rrggbb`, in any case: `#rrggbb` in lower case.
 * Anything else (no `#`, another length, a name, spaces around it) gives `null`.
 */
export function normalizeHexColor(input: string): string | null {
  const full = FULL_HEX.exec(input);
  if (full) return `#${full[1]}${full[2]}${full[3]}`.toLowerCase();
  const short = SHORT_HEX.exec(input);
  if (short)
    return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`.toLowerCase();
  return null;
}

/** The WCAG relative luminance of a `#rrggbb` colour, from 0 (black) to 1 (white). */
function relativeLuminance(color: string): number {
  const [, r, g, b] = FULL_HEX.exec(color)!;
  const channel = (hex: string) => {
    const value = parseInt(hex, 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r!) + 0.7152 * channel(g!) + 0.0722 * channel(b!);
}

function requireColor(input: string): string {
  const color = normalizeHexColor(input);
  if (color === null) throw new RangeError(`Not a hexadecimal colour: ${JSON.stringify(input)}`);
  return color;
}

/** The WCAG contrast ratio of two colours, from 1 (the same) to 21 (black on white). */
export function contrastRatio(first: string, second: string): number {
  const a = relativeLuminance(requireColor(first));
  const b = relativeLuminance(requireColor(second));
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/**
 * The text colour for a header of this background: white or black, whichever has the higher
 * contrast ratio with it. Whatever the background, the ratio is at least 4.5, which is the level
 * that WCAG asks of normal text.
 */
export function readableTextColor(background: string): '#ffffff' | '#000000' {
  const color = requireColor(background);
  return contrastRatio(color, '#ffffff') >= contrastRatio(color, '#000000') ? '#ffffff' : '#000000';
}

/** The contrast ratio that WCAG asks of normal text. */
export const MIN_TEXT_CONTRAST = 4.5;

/** Whether this text colour is readable on this background (WCAG level AA for normal text). */
export function isReadableOn(text: string, background: string): boolean {
  return contrastRatio(text, background) >= MIN_TEXT_CONTRAST;
}

/**
 * The text colour of the header: the one an admin chose, else white or black from the background.
 * A chosen colour is used as it is, even when it is hard to read (the screen warns about it).
 */
export function headerTextColorOf(background: string, chosen: string | null): string {
  return chosen ?? readableTextColor(background);
}
