// Zod schemas of the menus, shared by the editor and the mutation.
import { z } from 'zod';

import { MenuError } from './errors';
import { isUrlTargetAllowed, MAX_LABEL_LENGTH } from './rules';
import { ROUTE_KEYS } from './types';

/** The label of an item: trimmed, inner spaces collapsed to one, 1 to 60 characters. */
export const menuLabelSchema = z
  .string({ error: 'Saisissez un libellé.' })
  .transform((value) => value.trim().replace(/\s+/g, ' '))
  .pipe(
    z
      .string()
      .min(1, { error: 'Saisissez un libellé.' })
      .max(MAX_LABEL_LENGTH, { error: 'Le libellé ne doit pas dépasser 60 caractères.' }),
  );

const URL_MESSAGE = 'Saisissez une adresse complète, commençant par http:// ou https://.';

/**
 * What an item points to. A page with a null id is a page that was deleted: the item is kept so
 * that it can be repaired, and it is not shown on the site.
 */
export const menuTargetSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('none') }),
  z.strictObject({
    type: z.literal('page'),
    pageId: z.uuid({ error: 'Page invalide.' }).nullable(),
  }),
  z.strictObject({
    type: z.literal('post'),
    postId: z.uuid({ error: 'Article invalide.' }).nullable(),
  }),
  z.strictObject({
    type: z.literal('url'),
    url: z.string({ error: URL_MESSAGE }).trim().refine(isUrlTargetAllowed, { error: URL_MESSAGE }),
  }),
  z.strictObject({
    type: z.literal('route'),
    route: z.enum(ROUTE_KEYS, { error: 'Route inconnue.' }),
  }),
]);

/** One item of the tree sent by the editor. New items carry an id made by the editor. */
export const menuItemInputSchema = z.strictObject({
  id: z.uuid({ error: 'Élément invalide.' }),
  parentId: z.uuid({ error: 'Élément invalide.' }).nullable(),
  position: z.number().int().min(0),
  label: menuLabelSchema,
  target: menuTargetSchema,
});

/**
 * What a manager gives to save a menu: the version they loaded, and every item of the tree. The
 * shape of the tree (levels, positions, the limit) is checked by `validateTree`.
 */
export const saveMenuInputSchema = z.strictObject({
  version: z.number().int().min(1),
  items: z.array(menuItemInputSchema),
});

export type MenuItemInput = z.infer<typeof menuItemInputSchema>;
export type SaveMenuInput = z.infer<typeof saveMenuInputSchema>;

/** Reads the input of the mutation: the clean values, or a `MenuError` with `invalid_input`. */
export function parseSaveMenuInput(raw: unknown): SaveMenuInput {
  const parsed = saveMenuInputSchema.safeParse(raw);
  if (!parsed.success) throw new MenuError('invalid_input');
  return parsed.data;
}
