// Zod schemas shared by the client and the server. Messages are shown to users, so they are French.
import { z } from 'zod';

import { MAX_SCOPES, ROLES } from '../access/types';

export const ALT_TEXT_MAX_LENGTH = 300;

/** The longest file name kept for display. */
export const FILENAME_MAX_LENGTH = 200;

/** The alternative text of an image: trimmed, between 1 and 300 characters. */
export const altTextSchema = z
  .string({ error: 'Saisissez un texte alternatif.' })
  .trim()
  .min(1, { error: 'Saisissez un texte alternatif.' })
  .max(ALT_TEXT_MAX_LENGTH, {
    error: `Le texte alternatif ne doit pas dépasser ${ALT_TEXT_MAX_LENGTH} caractères.`,
  });

/** Who may see an image. */
export const minRoleSchema = z.enum(ROLES, { error: 'Choisissez qui peut voir cette image.' });

/** Any number of distinct scopes; none means no scope. */
export const scopeIdsSchema = z
  .array(z.uuid({ error: 'Périmètre invalide.' }), { error: 'Périmètre invalide.' })
  .max(MAX_SCOPES, { error: 'Périmètre invalide.' })
  .refine((ids) => new Set(ids).size === ids.length, { error: 'Périmètre invalide.' });
