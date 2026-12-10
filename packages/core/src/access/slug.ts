// The slug of a scope name. A pure function with no database and no request, and nothing that only
// runs on the server, so the web app shows the same result as the mutations store.

/** The longest name a scope can have, before and after the conversion to a slug. */
export const SCOPE_NAME_MAX_LENGTH = 60;

// Letters that do not split into a base letter and an accent, written in plain letters.
const PLAIN_LETTERS: Record<string, string> = { œ: 'oe', æ: 'ae', ß: 'ss' };

/**
 * Turns a text into a slug: lower case letters and digits separated by single hyphens, at most
 * `SCOPE_NAME_MAX_LENGTH` characters, with no hyphen at either end. Accents are removed
 * (`Équipe` gives `equipe`), and anything that is not a Latin letter or a digit (spaces, symbols,
 * emoji, other alphabets) separates words and is dropped. It gives an empty string when nothing is
 * left, and slugifying a slug returns it unchanged.
 */
export function slugifyScopeName(input: string): string {
  const slug = input
    .toLowerCase()
    .replace(/[œæß]/g, (letter) => PLAIN_LETTERS[letter]!)
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  // The cut can leave a hyphen at the end: `aaa-bbb` cut after the hyphen.
  return slug.slice(0, SCOPE_NAME_MAX_LENGTH).replace(/-+$/, '');
}
