// Zod schemas shared by the form and the mutations, and the reading of the post form.
import { z } from 'zod';

import { MAX_SCOPES, ROLES } from '../access/types';
import { parseSaveLayoutInput } from '../layouts/schemas';
import type { SaveLayoutInput } from '../layouts/types';
import { parseParisDateTime } from '../pages/dates';
import { validateSlug } from '../pages/rules';
import {
  MAX_SEO_DESCRIPTION_LENGTH,
  MAX_SEO_TITLE_LENGTH,
  MAX_TITLE_LENGTH,
} from '../pages/schemas';
import { PUBLICATION_STATUSES } from '../pages/types';
import { PostError, TaxonomyError } from './errors';
import { MAX_EXCERPT_LENGTH } from './excerpt';
import { MAX_CATEGORIES_PER_POST, MAX_TAGS_PER_POST } from './rules';

export { MAX_EXCERPT_LENGTH };
export const MAX_LABEL_LENGTH = 60;

/** Optional text: trimmed, and blank means none. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => (value === '' ? null : value))
    .nullable();

/** A list of ids without duplicates. The cap on its length is checked apart, to name the list. */
const idList = z
  .array(z.uuid())
  .max(100)
  .transform((ids) => [...new Set(ids)]);

/**
 * What an editor gives for a post. The slug is checked by `validateSlug`, and the rules decide
 * what each person may change. A published post needs a start date.
 */
export const postInputSchema = z.strictObject({
  title: z.string().trim().min(1).max(MAX_TITLE_LENGTH),
  slug: z.string().trim(),
  excerpt: optionalText(MAX_EXCERPT_LENGTH),
  publicationStatus: z.enum(PUBLICATION_STATUSES),
  publicationStartDate: z.date().nullable(),
  publicationEndDate: z.date().nullable(),
  /** Any number of distinct scopes; none means no scope. */
  scopeIds: z
    .array(z.uuid())
    .max(MAX_SCOPES)
    .refine((ids) => new Set(ids).size === ids.length),
  minRole: z.enum(ROLES),
  categoryIds: idList,
  tagIds: idList,
  seoTitle: optionalText(MAX_SEO_TITLE_LENGTH),
  seoDescription: optionalText(MAX_SEO_DESCRIPTION_LENGTH),
  seoImageId: z.uuid().nullable(),
});

export const updatePostInputSchema = postInputSchema.extend({
  /** The version of the post when the form was loaded. */
  expectedVersion: z.int().positive(),
});

export type PostInput = z.output<typeof postInputSchema>;
export type UpdatePostInput = z.output<typeof updatePostInputSchema>;

/** Names the list that is too long, which the schema alone cannot. */
function checkLimits(input: PostInput): void {
  if (input.categoryIds.length > MAX_CATEGORIES_PER_POST)
    throw new PostError('too_many_categories');
  if (input.tagIds.length > MAX_TAGS_PER_POST) throw new PostError('too_many_tags');
}

/**
 * Checks an input and gives `invalid_input` for anything that does not match. The post form
 * carries an `expectedVersion` for every post, and a new post has no version to compare, so it is
 * dropped here.
 */
export function parsePostInput(raw: unknown): PostInput {
  let fields = raw;
  if (typeof raw === 'object' && raw !== null) {
    fields = { ...raw } as Record<string, unknown>;
    delete (fields as Record<string, unknown>).expectedVersion;
  }
  const parsed = postInputSchema.safeParse(fields);
  if (!parsed.success) throw new PostError('invalid_input');
  checkLimits(parsed.data);
  return parsed.data;
}

export function parseUpdatePostInput(raw: unknown): UpdatePostInput {
  const parsed = updatePostInputSchema.safeParse(raw);
  if (!parsed.success) throw new PostError('invalid_input');
  checkLimits(parsed.data);
  return parsed.data;
}

/** The input of a category or a tag: a slug and a label. */
export const taxonomyInputSchema = z.strictObject({
  slug: z
    .string()
    .trim()
    .refine((slug) => validateSlug(slug, { atRoot: false }).valid),
  label: z.string().trim().min(1).max(MAX_LABEL_LENGTH),
});
export type TaxonomyInput = z.output<typeof taxonomyInputSchema>;

export function parseTaxonomyInput(raw: unknown): TaxonomyInput {
  const parsed = taxonomyInputSchema.safeParse(raw);
  if (!parsed.success) throw new TaxonomyError('invalid_input');
  return parsed.data;
}

/** Something that reads form values by name, like `FormData`. */
export type FormValues = { get(name: string): unknown; getAll(name: string): unknown[] };

export type ParsedPostForm = {
  input: UpdatePostInput;
  /** The layout field of the editor, when the form carries one. */
  layout: SaveLayoutInput | undefined;
};

/**
 * Reads the post form. Text fields are strings, the scopes, categories and tags are repeated fields, the dates are
 * `datetime-local` values in Paris time. A new
 * post has no `expectedVersion`, so it reads as 1 and `createPost` ignores it. Anything that does
 * not match gives `invalid_input`; the layout field is read by `parseSaveLayoutInput`.
 */
export function parsePostForm(form: FormValues): ParsedPostForm {
  const text = (name: string) => {
    const value = form.get(name);
    return typeof value === 'string' ? value : '';
  };
  const orNull = (name: string) => text(name).trim() || null;
  const date = (name: string) => {
    const parsed = parseParisDateTime(text(name));
    if (parsed === undefined) throw new PostError('invalid_input');
    return parsed;
  };
  const list = (name: string) =>
    form.getAll(name).filter((value): value is string => typeof value === 'string' && value !== '');

  const raw = {
    title: text('title'),
    slug: text('slug'),
    excerpt: text('excerpt'),
    publicationStatus: text('publicationStatus') || 'draft',
    publicationStartDate: date('publicationStartDate'),
    publicationEndDate: date('publicationEndDate'),
    scopeIds: list('scopeIds'),
    minRole: text('minRole') || 'public',
    categoryIds: list('categoryIds'),
    tagIds: list('tagIds'),
    seoTitle: text('seoTitle'),
    seoDescription: text('seoDescription'),
    seoImageId: orNull('seoImageId'),
    expectedVersion: Number(text('expectedVersion') || 1),
  };

  const layoutField = form.get('layout');
  return {
    input: parseUpdatePostInput(raw),
    layout:
      typeof layoutField === 'string' && layoutField !== ''
        ? parseSaveLayoutInput(layoutField)
        : undefined,
  };
}
