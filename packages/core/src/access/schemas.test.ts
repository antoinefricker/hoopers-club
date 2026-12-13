import { describe, expect, it } from 'vitest';

import {
  acceptInvitationSchema,
  assignmentSchema,
  emailSchema,
  invitationSchema,
  MAX_INVITATION_ASSIGNMENTS,
  scopeInputSchema,
  scopeLabelSchema,
  scopeNameSchema,
  updateInvitationAssignmentsSchema,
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

describe('scopeLabelSchema', () => {
  it('trims the label and collapses the spaces inside it, and keeps the rest as typed', () => {
    expect(scopeLabelSchema.parse('  Équipe   Jeunes  ')).toBe('Équipe Jeunes');
    expect(scopeLabelSchema.parse("L'été de Cœur !")).toBe("L'été de Cœur !");
  });

  it.each(['', '   '])('refuses the empty label %j, in French', (value) => {
    expect(firstMessage(scopeLabelSchema.safeParse(value))).toBe('Saisissez un libellé.');
  });

  it('accepts 60 characters and refuses 61', () => {
    expect(scopeLabelSchema.safeParse('a'.repeat(60)).success).toBe(true);
    expect(firstMessage(scopeLabelSchema.safeParse('a'.repeat(61)))).toBe(
      'Le libellé ne doit pas dépasser 60 caractères.',
    );
  });
});

describe('scopeNameSchema', () => {
  it('turns the text into a slug', () => {
    expect(scopeNameSchema.parse('  Équipe Jeunes  ')).toBe('equipe-jeunes');
    expect(scopeNameSchema.parse('equipe-jeunes')).toBe('equipe-jeunes');
  });

  it.each(['', '   ', '!?&', '🏀'])('refuses %j, which leaves nothing, in French', (value) => {
    expect(firstMessage(scopeNameSchema.safeParse(value))).toBe(
      'Saisissez un identifiant avec au moins une lettre ou un chiffre.',
    );
  });

  it('cuts a long text at 60 characters', () => {
    expect(scopeNameSchema.parse('a'.repeat(100))).toBe('a'.repeat(60));
  });
});

describe('scopeInputSchema', () => {
  it('keeps the label as typed and slugifies the name', () => {
    expect(scopeInputSchema.parse({ label: ' Équipe Jeunes ', name: 'Mon Identifiant' })).toEqual({
      label: 'Équipe Jeunes',
      name: 'mon-identifiant',
    });
  });

  it.each([
    { label: 'Équipe Jeunes' },
    { label: 'Équipe Jeunes', name: '' },
    { label: 'Équipe Jeunes', name: '  ' },
  ])('takes the slug of the label when the name is missing or empty: %j', (input) => {
    expect(scopeInputSchema.parse(input)).toEqual({
      label: 'Équipe Jeunes',
      name: 'equipe-jeunes',
    });
  });

  it('refuses a name typed with nothing to keep, instead of falling back to the label', () => {
    const result = scopeInputSchema.safeParse({ label: 'Équipe Jeunes', name: '!!!' });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['name']);
    expect(firstMessage(result)).toBe(
      'Saisissez un identifiant avec au moins une lettre ou un chiffre.',
    );
  });

  it('refuses a label that gives no slug when no name is typed', () => {
    const result = scopeInputSchema.safeParse({ label: '🏀' });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['name']);
  });

  it('refuses a missing or invalid label, with the issue on the label', () => {
    const result = scopeInputSchema.safeParse({ label: '   ', name: 'u13' });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['label']);
    expect(firstMessage(result)).toBe('Saisissez un libellé.');
  });

  it('accepts a label and a name of 60 characters', () => {
    expect(
      scopeInputSchema.safeParse({ label: 'é'.repeat(60), name: 'a'.repeat(60) }).success,
    ).toBe(true);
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
  const otherScopeId = '22222222-2222-4222-8222-222222222222';
  const email = 'a@club.example';

  it.each([
    [],
    [{ role: 'manager', scopeId: null }],
    [{ role: 'editor', scopeId }],
    [{ role: 'admin', scopeId: null }],
    [
      { role: 'editor', scopeId },
      { role: 'editor', scopeId: otherScopeId },
      { role: 'member', scopeId },
      { role: 'manager', scopeId: null },
    ],
  ])('accepts the assignments %j', (...assignments) => {
    expect(invitationSchema.safeParse({ email, assignments }).success).toBe(true);
  });

  it('lower-cases the address', () => {
    expect(invitationSchema.parse({ email: 'A@Club.Example', assignments: [] }).email).toBe(
      'a@club.example',
    );
  });

  it.each(['viewer', 'user', 'public'])(
    'refuses the implicit role %s, with and without a scope: no assignment means a viewer',
    (role) => {
      for (const scope of [null, scopeId]) {
        expect(
          invitationSchema.safeParse({ email, assignments: [{ role, scopeId: scope }] }).success,
        ).toBe(false);
      }
    },
  );

  it('refuses an admin on a scope', () => {
    const result = invitationSchema.safeParse({
      email,
      assignments: [{ role: 'admin', scopeId }],
    });

    expect(firstMessage(result)).toBe('Le rôle administrateur est toujours global.');
  });

  it('refuses the same pair twice, in French, on the second one', () => {
    const result = invitationSchema.safeParse({
      email,
      assignments: [
        { role: 'editor', scopeId },
        { role: 'editor', scopeId },
      ],
    });

    expect(firstMessage(result)).toBe('Ce rôle est déjà donné sur ce périmètre.');
    expect(result.error?.issues[0]?.path).toEqual(['assignments', 1]);
  });

  it('refuses the same global role twice', () => {
    const twice = { role: 'manager', scopeId: null };

    expect(invitationSchema.safeParse({ email, assignments: [twice, twice] }).success).toBe(false);
  });

  it('accepts MAX_INVITATION_ASSIGNMENTS pairs and refuses one more', () => {
    const pairs = (count: number) =>
      Array.from({ length: count }, (_, index) => ({
        role: 'editor',
        scopeId: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
      }));

    expect(
      invitationSchema.safeParse({ email, assignments: pairs(MAX_INVITATION_ASSIGNMENTS) }).success,
    ).toBe(true);
    expect(
      firstMessage(
        invitationSchema.safeParse({
          email,
          assignments: pairs(MAX_INVITATION_ASSIGNMENTS + 1),
        }),
      ),
    ).toBe(`Une invitation ne peut pas donner plus de ${MAX_INVITATION_ASSIGNMENTS} rôles.`);
  });
});

describe('updateInvitationAssignmentsSchema', () => {
  it('takes the same list as an invitation, empty included', () => {
    expect(updateInvitationAssignmentsSchema.parse({ assignments: [] })).toEqual({
      assignments: [],
    });
    expect(
      updateInvitationAssignmentsSchema.safeParse({
        assignments: [{ role: 'viewer', scopeId: null }],
      }).success,
    ).toBe(false);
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
