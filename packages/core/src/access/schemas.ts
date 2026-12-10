// Zod schemas shared by the client and the server. Messages are shown to users, so they are French.
import { z } from 'zod';

import { SCOPE_NAME_MAX_LENGTH, slugifyScopeName } from './slug';
import { ASSIGNABLE_ROLES } from './types';

export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 128;

const ADMIN_IS_GLOBAL = 'Le rôle administrateur est toujours global.';

/** A role on a scope, or globally when `scopeId` is null. */
export const assignmentSchema = z
  .object({
    role: z.enum(ASSIGNABLE_ROLES, { error: 'Choisissez un rôle.' }),
    scopeId: z.uuid({ error: 'Périmètre invalide.' }).nullable(),
  })
  .refine((value) => value.role !== 'admin' || value.scopeId === null, {
    path: ['scopeId'],
    error: ADMIN_IS_GLOBAL,
  });

/**
 * The label of a scope, the text shown to people: trimmed, inner spaces collapsed to one, between
 * 1 and 60 characters. Capitals, accents and punctuation are kept as typed.
 */
export const scopeLabelSchema = z
  .string({ error: 'Saisissez un libellé.' })
  .transform((value) => value.trim().replace(/\s+/g, ' '))
  .pipe(
    z
      .string()
      .min(1, { error: 'Saisissez un libellé.' })
      .max(SCOPE_NAME_MAX_LENGTH, { error: 'Le libellé ne doit pas dépasser 60 caractères.' }),
  );

/**
 * The name of a scope, its identifier: whatever is typed becomes a slug (see `slugifyScopeName`),
 * and a text with nothing to keep is refused.
 */
export const scopeNameSchema = z
  .string({ error: 'Saisissez un identifiant.' })
  .transform(slugifyScopeName)
  .pipe(
    z.string().min(1, {
      error: 'Saisissez un identifiant avec au moins une lettre ou un chiffre.',
    }),
  );

/**
 * What an admin gives to create or rename a scope: a label and, optionally, a name. A missing or
 * empty name takes the slug of the label; a name that is typed must keep something.
 */
export const scopeInputSchema = z
  .object({
    label: scopeLabelSchema,
    name: z.string({ error: 'Saisissez un identifiant.' }).optional(),
  })
  .transform((value) => {
    const typed = value.name?.trim() ?? '';
    return { label: value.label, name: typed === '' ? value.label : typed };
  })
  .pipe(z.object({ label: z.string(), name: scopeNameSchema }));

/** The email address of a person: trimmed and in lower case, as it is stored. */
export const emailSchema = z
  .string({ error: 'Saisissez une adresse email.' })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: 'Cette adresse email n’est pas valide.' }));

/** An invitation: an address and, optionally, one role with an optional scope. */
export const invitationSchema = z
  .object({
    email: emailSchema,
    role: z.enum(ASSIGNABLE_ROLES).nullable(),
    scopeId: z.uuid({ error: 'Périmètre invalide.' }).nullable(),
  })
  .superRefine((value, context) => {
    if (value.scopeId !== null && value.role === null) {
      context.addIssue({
        code: 'custom',
        path: ['role'],
        message: 'Choisissez un rôle pour ce périmètre.',
      });
    }
    if (value.role === 'admin' && value.scopeId !== null) {
      context.addIssue({ code: 'custom', path: ['scopeId'], message: ADMIN_IS_GLOBAL });
    }
  });

/** What a person gives when they accept an invitation. */
export const acceptInvitationSchema = z.object({
  name: z
    .string({ error: 'Saisissez votre nom.' })
    .trim()
    .min(1, { error: 'Saisissez votre nom.' })
    .max(100, { error: 'Le nom ne doit pas dépasser 100 caractères.' }),
  password: z
    .string({ error: 'Saisissez un mot de passe.' })
    .min(MIN_PASSWORD_LENGTH, {
      error: `Le mot de passe doit contenir au moins ${MIN_PASSWORD_LENGTH} caractères.`,
    })
    .max(MAX_PASSWORD_LENGTH, {
      error: `Le mot de passe ne doit pas dépasser ${MAX_PASSWORD_LENGTH} caractères.`,
    }),
});

export type AssignmentInput = z.infer<typeof assignmentSchema>;
export type InvitationInput = z.infer<typeof invitationSchema>;
export type AcceptInvitationInput = z.infer<typeof acceptInvitationSchema>;
