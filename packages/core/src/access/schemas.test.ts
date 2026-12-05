import { describe, expect, it } from 'vitest';

import {
  acceptInvitationSchema,
  assignmentSchema,
  emailSchema,
  invitationSchema,
  scopeNameSchema,
} from './schemas';
import { ASSIGNABLE_ROLES } from './types';

const scopeId = '11111111-1111-4111-8111-111111111111';

/** The message of the first issue, to check what the user would read. */
function firstMessage(result: { success: boolean; error?: { issues: { message: string }[] } }) {
  return result.error?.issues[0]?.message;
}

describe('assignable roles', () => {
  it('never include the implicit roles', () => {
    expect(ASSIGNABLE_ROLES).not.toContain('viewer');
    expect(ASSIGNABLE_ROLES).not.toContain('public');
  });
});

describe('assignmentSchema', () => {
  it.each([
    { role: 'admin', scopeId: null },
    { role: 'manager', scopeId: null },
    { role: 'manager', scopeId },
    { role: 'editor', scopeId },
    { role: 'member', scopeId: null },
    { role: 'member', scopeId },
  ])('accepts %j', (value) => {
    expect(assignmentSchema.safeParse(value).success).toBe(true);
  });

  it('refuses an admin on a scope, in French', () => {
    const result = assignmentSchema.safeParse({ role: 'admin', scopeId });

    expect(result.success).toBe(false);
    expect(firstMessage(result)).toBe('Le rôle administrateur est toujours global.');
  });

  it.each([
    [{ role: 'viewer', scopeId: null }, 'the implicit role viewer'],
    [{ role: 'viewer', scopeId }, 'the implicit role viewer on a scope'],
    [{ role: 'user', scopeId: null }, 'the former name of the implicit role'],
    [{ role: 'public', scopeId: null }, 'the visitor role'],
    [{ role: 'editor', scopeId: 'not-a-uuid' }, 'a scope that is not an id'],
    [{ role: 'editor' }, 'a missing scope'],
    [{ scopeId: null }, 'a missing role'],
  ])('refuses %j (%s)', (value, _reason) => {
    expect(assignmentSchema.safeParse(value).success).toBe(false);
  });
});

describe('scopeNameSchema', () => {
  it('trims the name', () => {
    expect(scopeNameSchema.parse('  Partenaires  ')).toBe('Partenaires');
  });

  it.each(['', '   '])('refuses the empty name %j, in French', (value) => {
    expect(firstMessage(scopeNameSchema.safeParse(value))).toBe('Saisissez un nom.');
  });

  it('accepts 60 characters and refuses 61', () => {
    expect(scopeNameSchema.safeParse('a'.repeat(60)).success).toBe(true);
    expect(firstMessage(scopeNameSchema.safeParse('a'.repeat(61)))).toBe(
      'Le nom ne doit pas dépasser 60 caractères.',
    );
  });
});

describe('emailSchema', () => {
  it('trims and lower-cases, as the address is stored', () => {
    expect(emailSchema.parse('  Coach@Club.EXAMPLE ')).toBe('coach@club.example');
  });

  it.each(['', 'nobody', 'a@', '@club.example'])('refuses %j, in French', (value) => {
    expect(firstMessage(emailSchema.safeParse(value))).toBe(
      'Cette adresse email n’est pas valide.',
    );
  });
});

describe('invitationSchema', () => {
  it.each([
    { email: 'a@club.example', role: null, scopeId: null },
    { email: 'a@club.example', role: 'manager', scopeId: null },
    { email: 'a@club.example', role: 'editor', scopeId },
    { email: 'a@club.example', role: 'member', scopeId },
    { email: 'a@club.example', role: 'admin', scopeId: null },
  ])('accepts %j', (value) => {
    expect(invitationSchema.safeParse(value).success).toBe(true);
  });

  it('lower-cases the address', () => {
    expect(
      invitationSchema.parse({ email: 'A@Club.Example', role: null, scopeId: null }).email,
    ).toBe('a@club.example');
  });

  it('refuses a scope without a role', () => {
    const result = invitationSchema.safeParse({ email: 'a@club.example', role: null, scopeId });

    expect(firstMessage(result)).toBe('Choisissez un rôle pour ce périmètre.');
  });

  it.each([
    ['viewer', null],
    ['viewer', scopeId],
    ['user', null],
    ['public', null],
  ])('refuses the implicit role %s (scope %s): no role means a viewer', (role, scope) => {
    expect(
      invitationSchema.safeParse({ email: 'a@club.example', role, scopeId: scope }).success,
    ).toBe(false);
  });

  it('refuses an admin on a scope', () => {
    const result = invitationSchema.safeParse({ email: 'a@club.example', role: 'admin', scopeId });

    expect(firstMessage(result)).toBe('Le rôle administrateur est toujours global.');
  });
});

describe('acceptInvitationSchema', () => {
  const password = 'a-password-of-12-chars';

  it('accepts a name and a long enough password, trimming the name', () => {
    expect(acceptInvitationSchema.parse({ name: '  Camille  ', password })).toEqual({
      name: 'Camille',
      password,
    });
  });

  it('refuses a missing name, in French', () => {
    expect(firstMessage(acceptInvitationSchema.safeParse({ name: ' ', password }))).toBe(
      'Saisissez votre nom.',
    );
  });

  it('accepts 12 to 128 characters for the password', () => {
    expect(acceptInvitationSchema.safeParse({ name: 'C', password: 'a'.repeat(12) }).success).toBe(
      true,
    );
    expect(acceptInvitationSchema.safeParse({ name: 'C', password: 'a'.repeat(128) }).success).toBe(
      true,
    );
    expect(
      firstMessage(acceptInvitationSchema.safeParse({ name: 'C', password: 'a'.repeat(11) })),
    ).toBe('Le mot de passe doit contenir au moins 12 caractères.');
    expect(
      firstMessage(acceptInvitationSchema.safeParse({ name: 'C', password: 'a'.repeat(129) })),
    ).toBe('Le mot de passe ne doit pas dépasser 128 caractères.');
  });
});
