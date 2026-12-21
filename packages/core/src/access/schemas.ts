// Zod schemas shared by the client and the server. Messages are shown to users, so they are French.
import { z } from 'zod';

import { SCOPE_NAME_MAX_LENGTH, slugifyScopeName } from './slug';
import { ASSIGNABLE_ROLES } from './types';

export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 128;

/** The most assignments one invitation can carry. */
export const MAX_INVITATION_ASSIGNMENTS = 10;

/** The most characters a display name can have. */
export const MAX_NAME_LENGTH = 100;

/** The display name of a user: trimmed, and never empty. */
export const displayNameSchema = z
  .string()
  .trim()
  .min(1, { error: 'Saisissez un nom.' })
  .max(MAX_NAME_LENGTH, {
    error: `Le nom ne peut pas dépasser ${MAX_NAME_LENGTH} caractères.`,
  });

/** The most characters a bio can have. */
export const MAX_BIO_LENGTH = 140;

/** The bio of a user: trimmed, and empty means none. */
export const bioSchema = z
  .string()
  .trim()
  .max(MAX_BIO_LENGTH, { error: `La bio ne peut pas dépasser ${MAX_BIO_LENGTH} caractères.` })
  .transform((value) => (value === '' ? null : value));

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

/**
 * What an invitation gives: any number of role and scope pairs, up to `MAX_INVITATION_ASSIGNMENTS`,
 * the same pair at most once. An empty list means a plain viewer.
 */
export const invitationAssignmentsSchema = z
  .array(assignmentSchema)
  .max(MAX_INVITATION_ASSIGNMENTS, {
    error: `Une invitation ne peut pas donner plus de ${MAX_INVITATION_ASSIGNMENTS} rôles.`,
  })
  .superRefine((assignments, context) => {
    const seen = new Set<string>();
    assignments.forEach((assignment, index) => {
      const key = `${assignment.role}:${assignment.scopeId ?? ''}`;
      if (seen.has(key)) {
        context.addIssue({
          code: 'custom',
          path: [index],
          message: 'Ce rôle est déjà donné sur ce périmètre.',
        });
      }
      seen.add(key);
    });
  });

/** An invitation: an address and the assignments it gives. */
export const invitationSchema = z.object({
  email: emailSchema,
  assignments: invitationAssignmentsSchema,
});

/** The new set of assignments of a pending invitation. */
export const updateInvitationAssignmentsSchema = z.object({
  assignments: invitationAssignmentsSchema,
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
export type UpdateInvitationAssignmentsInput = z.infer<typeof updateInvitationAssignmentsSchema>;
export type AcceptInvitationInput = z.infer<typeof acceptInvitationSchema>;
