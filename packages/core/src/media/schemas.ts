// Zod schemas shared by the client and the server. Messages are shown to users, so they are French.
import { z } from 'zod';

import { ROLES } from '../access/types';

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

/** A scope, or none. */
export const scopeIdSchema = z.uuid({ error: 'Périmètre invalide.' }).nullable();
