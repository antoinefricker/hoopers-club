// Zod schemas shared by the form and the mutations, and the reading of the page form.
import { z } from 'zod';

import { MAX_SCOPES, ROLES } from '../access/types';
import { parseSaveLayoutInput } from '../layouts/schemas';
import type { SaveLayoutInput } from '../layouts/types';
import { parseParisDateTime } from './dates';
import { PageError } from './errors';
import { PAGE_SCOPE_MODES, PUBLICATION_STATUSES } from './types';

export const MAX_TITLE_LENGTH = 120;
export const MAX_SEO_TITLE_LENGTH = 70;
export const MAX_SEO_DESCRIPTION_LENGTH = 200;
/** The lengths that search engines show in full, offered as a hint in the form. */
export const RECOMMENDED_SEO_TITLE_LENGTH = 60;
export const RECOMMENDED_SEO_DESCRIPTION_LENGTH = 160;

/** Optional text: trimmed, and blank means none. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => (value === '' ? null : value))
    .nullable();

/** `inherit` carries no scope; `own` carries any number of distinct scopes, none meaning no scope. */
const scopeSchema = z
  .strictObject({
    mode: z.enum(PAGE_SCOPE_MODES),
    scopeIds: z.array(z.uuid()).max(MAX_SCOPES),
  })
  .refine((scope) => new Set(scope.scopeIds).size === scope.scopeIds.length)
  .refine((scope) => scope.mode === 'own' || scope.scopeIds.length === 0);

/**
 * What an editor gives for a page. The slug is checked by `validateSlug` (an empty slug is the home
 * page), and the rules decide what each person may change.
 */
export const pageInputSchema = z.strictObject({
  title: z.string().trim().min(1).max(MAX_TITLE_LENGTH),
  slug: z.string().trim(),
  parentId: z.uuid().nullable(),
  publicationStatus: z.enum(PUBLICATION_STATUSES),
  publicationStartDate: z.date().nullable(),
  publicationEndDate: z.date().nullable(),
  scope: scopeSchema,
  /** Null: inherit the role of the parent. */
  minRole: z.enum(ROLES).nullable(),
  seoTitle: optionalText(MAX_SEO_TITLE_LENGTH),
  seoDescription: optionalText(MAX_SEO_DESCRIPTION_LENGTH),
  seoImageId: z.uuid().nullable(),
});

export const updatePageInputSchema = pageInputSchema.extend({
  /** The version of the page when the form was loaded. */
  expectedVersion: z.int().positive(),
});

export type PageInput = z.output<typeof pageInputSchema>;
export type UpdatePageInput = z.output<typeof updatePageInputSchema>;

/**
 * Checks an input and gives `invalid_input` for anything that does not match. The page form
 * carries an `expectedVersion` for every page, and a new page has no version to compare, so it is
 * dropped here.
 */
export function parsePageInput(raw: unknown): PageInput {
  let fields = raw;
  if (typeof raw === 'object' && raw !== null) {
    fields = { ...raw } as Record<string, unknown>;
    delete (fields as Record<string, unknown>).expectedVersion;
  }
  const parsed = pageInputSchema.safeParse(fields);
  if (!parsed.success) throw new PageError('invalid_input');
  return parsed.data;
}

export function parseUpdatePageInput(raw: unknown): UpdatePageInput {
  const parsed = updatePageInputSchema.safeParse(raw);
  if (!parsed.success) throw new PageError('invalid_input');
  return parsed.data;
}

export const repositionPageInputSchema = z.strictObject({
  /** The new parent; none for a root page. */
  parentId: z.uuid().nullable(),
  /** The sibling the page goes after; none to put it first. */
  afterId: z.uuid().nullable(),
});
export type RepositionPageInput = z.infer<typeof repositionPageInputSchema>;

export function parseRepositionPageInput(raw: unknown): RepositionPageInput {
  const parsed = repositionPageInputSchema.safeParse(raw);
  if (!parsed.success) throw new PageError('invalid_input');
  return parsed.data;
}

/** Something that reads form values by name, like `FormData`. */
export type FormValues = { get(name: string): unknown; getAll?(name: string): unknown[] };

export type ParsedPageForm = {
  input: UpdatePageInput;
  /** The layout field of the editor, when the form carries one. */
  layout: SaveLayoutInput | undefined;
};

/**
 * Reads the page form. Text fields are strings, a blank parent or role is none, the dates are
 * `datetime-local` values in Paris time, and the scope is `scopeMode` (`inherit` or `own`) with the
 * repeated `scopeIds` fields. A new
 * page has no `expectedVersion`, so it reads as 1 and `createPage` ignores it. Anything that does
 * not match gives `invalid_input`; the layout field is read by `parseSaveLayoutInput`.
 */
export function parsePageForm(form: FormValues): ParsedPageForm {
  const text = (name: string) => {
    const value = form.get(name);
    return typeof value === 'string' ? value : '';
  };
  const orNull = (name: string) => text(name).trim() || null;
  const date = (name: string) => {
    const parsed = parseParisDateTime(text(name));
    if (parsed === undefined) throw new PageError('invalid_input');
    return parsed;
  };

  const scopeMode = text('scopeMode').trim() || 'inherit';
  const scopeIds = form.getAll?.('scopeIds') ?? [];
  const raw = {
    title: text('title'),
    slug: text('slug'),
    parentId: orNull('parentId'),
    publicationStatus: text('publicationStatus') || 'draft',
    publicationStartDate: date('publicationStartDate'),
    publicationEndDate: date('publicationEndDate'),
    scope: {
      mode: scopeMode,
      scopeIds: scopeIds.filter((id): id is string => typeof id === 'string' && id !== ''),
    },
    minRole: orNull('minRole'),
    seoTitle: text('seoTitle'),
    seoDescription: text('seoDescription'),
    seoImageId: orNull('seoImageId'),
    expectedVersion: Number(text('expectedVersion') || 1),
  };

  const layoutField = form.get('layout');
  return {
    input: parseUpdatePageInput(raw),
    layout:
      typeof layoutField === 'string' && layoutField !== ''
        ? parseSaveLayoutInput(layoutField)
        : undefined,
  };
}
