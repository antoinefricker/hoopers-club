import { describe, expect, it } from 'vitest';

import {
  assignableAssignments,
  atLeast,
  canAssign,
  canDeleteUser,
  canEditProfile,
  canInvite,
  canInviteWith,
  canManageInvitation,
  canManageScopes,
  canManageUsers,
  canRevoke,
  canView,
  changedScopes,
  effectiveRole,
  highestRole,
  mayChangeScopes,
  mayGiveScopes,
  roleRank,
  sameScopes,
} from './rules';
import type { Actor, Assignment, DenialReason, Role } from './types';

const S1 = '11111111-1111-4111-8111-111111111111';
const S2 = '22222222-2222-4222-8222-222222222222';

const admin: Assignment = { role: 'admin', scopeId: null };
const globalManager: Assignment = { role: 'manager', scopeId: null };
const globalEditor: Assignment = { role: 'editor', scopeId: null };
const managerOn = (scopeId: string): Assignment => ({ role: 'manager', scopeId });
const editorOn = (scopeId: string): Assignment => ({ role: 'editor', scopeId });
const globalMember: Assignment = { role: 'member', scopeId: null };
const memberOn = (scopeId: string): Assignment => ({ role: 'member', scopeId });

const person = (userId: string, ...assignments: Assignment[]): Actor => ({ userId, assignments });

const refused = (reason: DenialReason) => ({ allowed: false, reason });
const allowed = { allowed: true };

describe('roleRank and atLeast', () => {
  it('ranks the roles from admin to public', () => {
    const ranked: Role[] = ['admin', 'manager', 'editor', 'member', 'viewer', 'public'];

    for (let i = 0; i < ranked.length - 1; i++) {
      expect(roleRank(ranked[i]!)).toBeGreaterThan(roleRank(ranked[i + 1]!));
    }
  });

  it.each<[Role, Role, boolean]>([
    ['admin', 'manager', true],
    ['manager', 'manager', true],
    ['editor', 'manager', false],
    ['viewer', 'editor', false],
    ['member', 'editor', false],
    ['member', 'viewer', true],
    ['editor', 'member', true],
    ['viewer', 'member', false],
    ['viewer', 'viewer', true],
    ['public', 'viewer', false],
    ['public', 'public', true],
  ])('%s is at least %s: %s', (role, minimum, expected) => {
    expect(atLeast(role, minimum)).toBe(expected);
  });
});

describe('effectiveRole', () => {
  it('is public for a visitor', () => {
    expect(effectiveRole(null, null)).toBe('public');
    expect(effectiveRole(null, S1)).toBe('public');
  });

  it('is at least user for a signed-in user without assignments', () => {
    expect(effectiveRole([], null)).toBe('viewer');
    expect(effectiveRole([], S1)).toBe('viewer');
  });

  it('uses global assignments everywhere', () => {
    expect(effectiveRole([globalEditor], null)).toBe('editor');
    expect(effectiveRole([globalEditor], S1)).toBe('editor');
  });

  it('uses a scoped assignment only on its scope', () => {
    const assignments = [editorOn(S1)];

    expect(effectiveRole(assignments, S1)).toBe('editor');
    expect(effectiveRole(assignments, S2)).toBe('viewer');
    // Content without a scope is only reached by global assignments.
    expect(effectiveRole(assignments, null)).toBe('viewer');
  });

  it('takes the highest of the global and scoped assignments', () => {
    const assignments = [globalEditor, managerOn(S1)];

    expect(effectiveRole(assignments, S1)).toBe('manager');
    expect(effectiveRole(assignments, S2)).toBe('editor');
    expect(effectiveRole(assignments, null)).toBe('editor');
  });

  it('gives a scoped member the member role on its scope and user elsewhere', () => {
    const assignments = [memberOn(S1)];

    expect(effectiveRole(assignments, S1)).toBe('member');
    expect(effectiveRole(assignments, S2)).toBe('viewer');
    expect(effectiveRole(assignments, null)).toBe('viewer');
  });

  it('keeps a global member below a scoped editor on that scope', () => {
    const assignments = [globalMember, editorOn(S1)];

    expect(effectiveRole(assignments, S1)).toBe('editor');
    expect(effectiveRole(assignments, S2)).toBe('member');
    expect(effectiveRole(assignments, null)).toBe('member');
  });

  it('takes the highest of several roles on the same scope', () => {
    expect(effectiveRole([editorOn(S1), managerOn(S1)], S1)).toBe('manager');
    expect(effectiveRole([admin, managerOn(S1)], S1)).toBe('admin');
  });
});

describe('effectiveRole on several scopes', () => {
  it('is reached through any one of the scopes of the content', () => {
    const assignments = [editorOn(S1)];

    expect(effectiveRole(assignments, [S1, S2])).toBe('editor');
    expect(effectiveRole(assignments, [S2, S1])).toBe('editor');
    expect(effectiveRole(assignments, [S2])).toBe('viewer');
  });

  it('takes the highest role among the scopes it matches', () => {
    expect(effectiveRole([editorOn(S1), managerOn(S2)], [S1, S2])).toBe('manager');
    expect(effectiveRole([globalMember, editorOn(S1)], [S1, S2])).toBe('editor');
  });

  it('counts only global assignments for an empty list, like no scope', () => {
    expect(effectiveRole([editorOn(S1)], [])).toBe('viewer');
    expect(effectiveRole([globalEditor, managerOn(S1)], [])).toBe('editor');
    expect(effectiveRole(null, [S1, S2])).toBe('public');
  });
});

describe('changedScopes and sameScopes', () => {
  it('lists what a change adds and removes', () => {
    expect(changedScopes([S1], [S1, S2])).toEqual([S2]);
    expect(changedScopes([S1, S2], [S2])).toEqual([S1]);
    expect(changedScopes([S1], [S2])).toEqual([S1, S2]);
    expect(changedScopes([S1], [S1])).toEqual([]);
  });

  it('compares two lists whatever their order', () => {
    expect(sameScopes([S1, S2], [S2, S1])).toBe(true);
    expect(sameScopes([S1], [S1, S2])).toBe(false);
    expect(sameScopes([], [])).toBe(true);
  });
});

describe('mayChangeScopes', () => {
  it('lets a manager of a scope add and remove their own scopes', () => {
    const actor = person('a', managerOn(S1), managerOn(S2));

    expect(mayChangeScopes(actor, [S1], [S1, S2])).toBe(true);
    expect(mayChangeScopes(actor, [S1, S2], [S1])).toBe(true);
  });

  it('keeps the scopes the actor does not hold as they are', () => {
    const actor = person('a', managerOn(S1));

    expect(mayChangeScopes(actor, [S1, S2], [S1, S2])).toBe(true);
    // Adding or removing the scope of another team is refused.
    expect(mayChangeScopes(actor, [S1], [S1, S2])).toBe(false);
    expect(mayChangeScopes(actor, [S1, S2], [S1])).toBe(false);
  });

  it('needs manager on the content as it stands', () => {
    expect(mayChangeScopes(person('a', editorOn(S1)), [S1], [S1])).toBe(false);
    expect(mayChangeScopes(person('a', managerOn(S2)), [S1], [S1, S2])).toBe(false);
  });

  it('needs a global manager to end with no scope', () => {
    expect(mayChangeScopes(person('a', managerOn(S1)), [S1], [])).toBe(false);
    expect(mayChangeScopes(person('a', globalManager), [S1], [])).toBe(true);
  });

  it('lets a global manager change the whole set', () => {
    const actor = person('a', globalManager);

    expect(mayChangeScopes(actor, [S1, S2], [])).toBe(true);
    expect(mayChangeScopes(actor, [], [S1, S2])).toBe(true);
  });
});

describe('mayGiveScopes', () => {
  it('lets a scoped person give only scopes they hold the role on, and at least one', () => {
    const actor = person('a', editorOn(S1), editorOn(S2));

    expect(mayGiveScopes(actor, 'editor', [S1])).toBe(true);
    expect(mayGiveScopes(actor, 'editor', [S1, S2])).toBe(true);
    expect(mayGiveScopes(actor, 'editor', [])).toBe(false);
  });

  it('refuses a list that holds a scope the actor does not hold', () => {
    const actor = person('a', editorOn(S1));

    expect(mayGiveScopes(actor, 'editor', [S2])).toBe(false);
    expect(mayGiveScopes(actor, 'editor', [S1, S2])).toBe(false);
  });

  it('needs the role asked for on every scope', () => {
    const actor = person('a', editorOn(S1), managerOn(S2));

    expect(mayGiveScopes(actor, 'editor', [S1, S2])).toBe(true);
    expect(mayGiveScopes(actor, 'manager', [S2])).toBe(true);
    expect(mayGiveScopes(actor, 'manager', [S1, S2])).toBe(false);
    expect(mayGiveScopes(person('a', memberOn(S1)), 'editor', [S1])).toBe(false);
  });

  it('needs a global role to give no scope', () => {
    expect(mayGiveScopes(person('a', globalEditor), 'editor', [])).toBe(true);
    expect(mayGiveScopes(person('a', globalEditor), 'manager', [])).toBe(false);
    expect(mayGiveScopes(person('a', editorOn(S1)), 'editor', [])).toBe(false);
  });

  it('lets a global role give any scopes', () => {
    expect(mayGiveScopes(person('a', globalEditor), 'editor', [S1, S2])).toBe(true);
    expect(mayGiveScopes(person('a', admin), 'manager', [S1, S2])).toBe(true);
  });

  it('refuses a mix where the global role is too low and a scope is missing', () => {
    expect(mayGiveScopes(person('a', globalMember, editorOn(S1)), 'editor', [S1, S2])).toBe(false);
  });
});

describe('highestRole', () => {
  it('is user without assignments', () => {
    expect(highestRole([])).toBe('viewer');
  });

  it('looks at every assignment, global or scoped', () => {
    expect(highestRole([editorOn(S1), managerOn(S2)])).toBe('manager');
    expect(highestRole([globalEditor])).toBe('editor');
    expect(highestRole([memberOn(S1)])).toBe('member');
    expect(highestRole([admin, managerOn(S1)])).toBe('admin');
  });
});

describe('canView', () => {
  it.each<[Role, Role, boolean]>([
    ['public', 'public', true],
    ['public', 'viewer', false],
    ['viewer', 'viewer', true],
    ['viewer', 'editor', false],
    ['viewer', 'member', false],
    ['member', 'viewer', true],
    ['member', 'member', true],
    ['member', 'editor', false],
    ['editor', 'viewer', true],
    ['editor', 'member', true],
    ['manager', 'editor', true],
  ])('%s viewing something for %s: %s', (effective, minRole, expected) => {
    expect(canView(effective, minRole)).toBe(expected);
  });
});

describe('canAssign and canRevoke', () => {
  const target = person('target');

  describe.each([
    ['canAssign', canAssign],
    ['canRevoke', canRevoke],
  ])('%s', (_name, can) => {
    it.each<[string, Actor, Assignment, unknown]>([
      // A global admin may give anything.
      ['an admin gives a global admin', person('a', admin), admin, allowed],
      ['an admin gives a global manager', person('a', admin), globalManager, allowed],
      ['an admin gives a scoped editor', person('a', admin), editorOn(S1), allowed],
      // A global manager gives up to manager, globally or on any scope.
      [
        'a global manager gives a global manager',
        person('a', globalManager),
        globalManager,
        allowed,
      ],
      ['a global manager gives a global editor', person('a', globalManager), globalEditor, allowed],
      [
        'a global manager gives a manager on a scope',
        person('a', globalManager),
        managerOn(S2),
        allowed,
      ],
      ['a global manager gives admin', person('a', globalManager), admin, refused('out_of_scope')],
      ['a global manager gives a global member', person('a', globalManager), globalMember, allowed],
      [
        'a global manager gives a member on a scope',
        person('a', globalManager),
        memberOn(S2),
        allowed,
      ],
      ['an admin gives a global member', person('a', admin), globalMember, allowed],
      // A scoped manager stays inside their scope and never gives a global role.
      [
        'a scoped manager gives an editor on their scope',
        person('a', managerOn(S1)),
        editorOn(S1),
        allowed,
      ],
      [
        'a scoped manager gives a manager on their scope',
        person('a', managerOn(S1)),
        managerOn(S1),
        allowed,
      ],
      [
        'a scoped manager gives an editor on another scope',
        person('a', managerOn(S1)),
        editorOn(S2),
        refused('out_of_scope'),
      ],
      [
        'a scoped manager gives a global editor',
        person('a', managerOn(S1)),
        globalEditor,
        refused('out_of_scope'),
      ],
      [
        'a scoped manager gives a global manager',
        person('a', managerOn(S1)),
        globalManager,
        refused('out_of_scope'),
      ],
      ['a scoped manager gives admin', person('a', managerOn(S1)), admin, refused('out_of_scope')],
      [
        'a scoped manager gives a member on their scope',
        person('a', managerOn(S1)),
        memberOn(S1),
        allowed,
      ],
      [
        'a scoped manager gives a member on another scope',
        person('a', managerOn(S1)),
        memberOn(S2),
        refused('out_of_scope'),
      ],
      [
        'a scoped manager gives a global member',
        person('a', managerOn(S1)),
        globalMember,
        refused('out_of_scope'),
      ],
      // Editors, members and plain users do not manage assignments, even for a role they hold.
      [
        'an editor gives an editor',
        person('a', globalEditor),
        globalEditor,
        refused('insufficient_role'),
      ],
      [
        'a scoped editor gives an editor on their scope',
        person('a', editorOn(S1)),
        editorOn(S1),
        refused('insufficient_role'),
      ],
      ['a plain user gives an editor', person('a'), editorOn(S1), refused('insufficient_role')],
      [
        'an editor gives a member',
        person('a', globalEditor),
        globalMember,
        refused('insufficient_role'),
      ],
      [
        'a member gives a member',
        person('a', globalMember),
        globalMember,
        refused('insufficient_role'),
      ],
      // An admin has no scope.
      [
        'an admin on a scope is invalid',
        person('a', admin),
        { role: 'admin', scopeId: S1 },
        refused('invalid_assignment'),
      ],
      [
        'even for a manager',
        person('a', globalManager),
        { role: 'admin', scopeId: S1 },
        refused('invalid_assignment'),
      ],
      // The implicit roles cannot be given, even by an admin.
      [
        'the implicit viewer role, even for an admin',
        person('a', admin),
        { role: 'viewer', scopeId: null } as never,
        refused('invalid_assignment'),
      ],
      [
        'the implicit viewer role on a scope',
        person('a', admin),
        { role: 'viewer', scopeId: S1 } as never,
        refused('invalid_assignment'),
      ],
    ])('%s', (_label, actor, assignment, expected) => {
      expect(can(actor, target, assignment)).toEqual(expected);
    });

    it('refuses to change your own assignments, even as an admin', () => {
      const actor = person('me', admin);

      expect(can(actor, actor, globalEditor)).toEqual(refused('self'));
      expect(can(actor, person('me'), globalEditor)).toEqual(refused('self'));
    });

    it('refuses to touch a user who outranks the actor', () => {
      const manager = person('a', globalManager);

      expect(can(manager, person('t', admin), globalEditor)).toEqual(refused('outranked'));
      expect(can(person('a', managerOn(S1)), person('t', admin), editorOn(S1))).toEqual(
        refused('outranked'),
      );
    });

    it('looks at the highest role of the target in any scope', () => {
      const scopedManager = person('a', managerOn(S1));

      // The target is a manager somewhere else: equal to the actor, so allowed on the actor's scope.
      expect(can(scopedManager, person('t', managerOn(S2)), editorOn(S1))).toEqual(allowed);
      // The target is a global admin: higher, whatever the scope concerned.
      expect(can(scopedManager, person('t', admin), editorOn(S1))).toEqual(refused('outranked'));
    });

    it('allows a manager to manage another manager', () => {
      expect(can(person('a', globalManager), person('t', globalManager), globalEditor)).toEqual(
        allowed,
      );
      expect(can(person('a', managerOn(S1)), person('t', managerOn(S1)), editorOn(S1))).toEqual(
        allowed,
      );
    });

    it('allows a manager to give member to a member and to an editor', () => {
      expect(can(person('a', globalManager), person('t', globalMember), globalMember)).toEqual(
        allowed,
      );
      expect(can(person('a', globalManager), person('t', globalEditor), globalMember)).toEqual(
        allowed,
      );
    });

    it('allows an admin to manage another admin', () => {
      expect(can(person('a', admin), person('t', admin), globalManager)).toEqual(allowed);
    });

    it('checks the role before the rank of the target', () => {
      // An editor cannot manage anyone, whoever the target is.
      expect(can(person('a', globalEditor), person('t', admin), globalEditor)).toEqual(
        refused('insufficient_role'),
      );
    });
  });
});

describe('canInvite', () => {
  it.each<[string, Actor, Assignment | null, unknown]>([
    ['a manager invites a plain user', person('a', managerOn(S1)), null, allowed],
    ['an admin invites a plain user', person('a', admin), null, allowed],
    ['an editor cannot invite', person('a', globalEditor), null, refused('insufficient_role')],
    ['a plain user cannot invite', person('a'), null, refused('insufficient_role')],
    [
      'a scoped manager invites an editor on their scope',
      person('a', managerOn(S1)),
      editorOn(S1),
      allowed,
    ],
    [
      'a scoped manager cannot invite on another scope',
      person('a', managerOn(S1)),
      editorOn(S2),
      refused('out_of_scope'),
    ],
    [
      'a scoped manager cannot invite a global role',
      person('a', managerOn(S1)),
      globalEditor,
      refused('out_of_scope'),
    ],
    ['a global manager invites a manager', person('a', globalManager), managerOn(S2), allowed],
    [
      'a manager cannot invite an admin',
      person('a', globalManager),
      admin,
      refused('out_of_scope'),
    ],
    ['an admin invites an admin', person('a', admin), admin, allowed],
    [
      'a scoped manager invites a member on their scope',
      person('a', managerOn(S1)),
      memberOn(S1),
      allowed,
    ],
    [
      'a scoped manager cannot invite a global member',
      person('a', managerOn(S1)),
      globalMember,
      refused('out_of_scope'),
    ],
    ['a global manager invites a member', person('a', globalManager), globalMember, allowed],
    [
      'a member cannot invite',
      person('a', globalMember),
      globalMember,
      refused('insufficient_role'),
    ],
    [
      'an admin on a scope is invalid',
      person('a', admin),
      { role: 'admin', scopeId: S1 },
      refused('invalid_assignment'),
    ],
    [
      'the implicit viewer role is invalid',
      person('a', admin),
      { role: 'viewer', scopeId: null } as never,
      refused('invalid_assignment'),
    ],
  ])('%s', (_label, actor, assignment, expected) => {
    expect(canInvite(actor, assignment)).toEqual(expected);
  });
});

describe('canDeleteUser', () => {
  const target = person('target');

  it('lets an admin delete someone else', () => {
    expect(canDeleteUser(person('a', admin), target)).toEqual(allowed);
    expect(canDeleteUser(person('a', admin), person('t', admin))).toEqual(allowed);
  });

  it('never lets anyone delete their own account', () => {
    const me = person('me', admin);

    expect(canDeleteUser(me, me)).toEqual(refused('self'));
  });

  it.each<[string, Actor]>([
    ['a global manager', person('a', globalManager)],
    ['a scoped manager', person('a', managerOn(S1))],
    ['an editor', person('a', globalEditor)],
    ['a plain user', person('a')],
  ])('refuses %s', (_label, actor) => {
    expect(canDeleteUser(actor, target)).toEqual(refused('insufficient_role'));
  });
});

describe('canEditProfile', () => {
  it('lets anyone write their own bio', () => {
    const me = person('me');

    expect(canEditProfile(me, me)).toEqual(allowed);
  });

  it('lets a manager or an admin write the bio of someone who does not outrank them', () => {
    expect(canEditProfile(person('a', globalManager), person('t'))).toEqual(allowed);
    expect(canEditProfile(person('a', globalManager), person('t', globalManager))).toEqual(allowed);
    expect(canEditProfile(person('a', admin), person('t', admin))).toEqual(allowed);
  });

  it('refuses the bio of someone who outranks the actor', () => {
    expect(canEditProfile(person('a', globalManager), person('t', admin))).toEqual(
      refused('outranked'),
    );
  });

  it.each<[string, Actor]>([
    ['an editor', person('a', globalEditor)],
    ['a plain user', person('a')],
  ])('refuses %s for the bio of someone else', (_label, actor) => {
    expect(canEditProfile(actor, person('t'))).toEqual(refused('insufficient_role'));
  });
});

describe('canManageScopes and canManageUsers', () => {
  it.each<[string, Actor, boolean, boolean]>([
    ['an admin', person('a', admin), true, true],
    ['a global manager', person('a', globalManager), false, true],
    ['a scoped manager', person('a', managerOn(S1)), false, true],
    ['an editor', person('a', globalEditor), false, false],
    ['a plain user', person('a'), false, false],
  ])('%s: scopes %s, users %s', (_label, actor, scopes, users) => {
    expect(canManageScopes(actor)).toBe(scopes);
    expect(canManageUsers(actor)).toBe(users);
  });
});

describe('assignableAssignments', () => {
  const key = (assignment: Assignment) => `${assignment.role}:${assignment.scopeId ?? 'global'}`;
  const keys = (actor: Actor, scopes: string[]) =>
    assignableAssignments(actor, scopes).map(key).sort();

  it('offers everything to an admin, with a global admin and no scoped admin', () => {
    expect(keys(person('a', admin), [S1, S2])).toEqual(
      [
        'admin:global',
        'manager:global',
        'editor:global',
        'member:global',
        `manager:${S1}`,
        `editor:${S1}`,
        `member:${S1}`,
        `manager:${S2}`,
        `editor:${S2}`,
        `member:${S2}`,
      ].sort(),
    );
  });

  it('offers a global manager everything but admin', () => {
    expect(keys(person('a', globalManager), [S1])).toEqual(
      [
        'manager:global',
        'editor:global',
        'member:global',
        `manager:${S1}`,
        `editor:${S1}`,
        `member:${S1}`,
      ].sort(),
    );
  });

  it('offers a scoped manager only their scope', () => {
    expect(keys(person('a', managerOn(S1)), [S1, S2])).toEqual(
      [`manager:${S1}`, `editor:${S1}`, `member:${S1}`].sort(),
    );
  });

  it('offers nothing to an editor, a member or a plain user', () => {
    expect(keys(person('a', globalEditor), [S1])).toEqual([]);
    expect(keys(person('a', globalMember), [S1])).toEqual([]);
    expect(keys(person('a'), [S1])).toEqual([]);
  });

  it('offers only what canAssign accepts', () => {
    const actor = person('a', managerOn(S1), globalEditor);
    const target = person('t');

    for (const option of assignableAssignments(actor, [S1, S2])) {
      expect(canAssign(actor, target, option)).toEqual(allowed);
    }
  });
});

describe('canInviteWith', () => {
  it('lets a manager invite a plain viewer with no assignment', () => {
    expect(canInviteWith(person('a', globalManager), [])).toEqual(allowed);
  });

  it('refuses an editor, even for a plain viewer', () => {
    expect(canInviteWith(person('a', globalEditor), [])).toEqual(refused('insufficient_role'));
  });

  it('allows a set when every assignment is allowed', () => {
    const actor = person('a', { role: 'manager', scopeId: S1 }, { role: 'manager', scopeId: S2 });

    expect(
      canInviteWith(actor, [
        { role: 'editor', scopeId: S1 },
        { role: 'member', scopeId: S2 },
      ]),
    ).toEqual(allowed);
  });

  it('refuses the whole set when one assignment is refused', () => {
    expect(
      canInviteWith(person('a', managerOn(S1)), [
        { role: 'editor', scopeId: S1 },
        { role: 'editor', scopeId: S2 },
      ]),
    ).toEqual(refused('out_of_scope'));
  });
});

describe('canManageInvitation', () => {
  const invitation = (invitedBy: string | null, ...assignments: Assignment[]) => ({
    invitedBy,
    assignments,
  });
  const editor = (scopeId: string | null): Assignment => ({ role: 'editor', scopeId });

  it.each<[string, Actor, ReturnType<typeof invitation>, unknown]>([
    [
      'an admin manages any invitation',
      person('a', admin),
      invitation('x', { role: 'admin', scopeId: null }),
      allowed,
    ],
    [
      'a global manager manages a plain invitation of someone else',
      person('a', globalManager),
      invitation('x'),
      allowed,
    ],
    [
      'a global manager manages a scoped one of someone else',
      person('a', globalManager),
      invitation('x', editor(S1)),
      allowed,
    ],
    [
      'a global manager manages one with several assignments',
      person('a', globalManager),
      invitation('x', editor(S1), editor(S2), { role: 'member', scopeId: null }),
      allowed,
    ],
    [
      'a global manager cannot manage an admin invitation',
      person('a', globalManager),
      invitation('x', { role: 'admin', scopeId: null }),
      refused('out_of_scope'),
    ],
    [
      'a global manager cannot manage one that holds an admin among other assignments',
      person('a', globalManager),
      invitation('x', editor(S1), { role: 'admin', scopeId: null }),
      refused('out_of_scope'),
    ],
    [
      'a scoped manager manages their own',
      person('a', managerOn(S1)),
      invitation('a', editor(S1)),
      allowed,
    ],
    [
      'a scoped manager manages their own plain invitation',
      person('a', managerOn(S1)),
      invitation('a'),
      allowed,
    ],
    [
      'a scoped manager manages one on their scope sent by someone else',
      person('a', managerOn(S1)),
      invitation('x', editor(S1)),
      allowed,
    ],
    [
      'a scoped manager reaches one through any of its scopes',
      person('a', { role: 'manager', scopeId: S1 }, { role: 'manager', scopeId: S2 }),
      invitation('x', editor(S2), editor(S1)),
      allowed,
    ],
    [
      'a scoped manager cannot manage a plain one of someone else',
      person('a', managerOn(S1)),
      invitation('x'),
      refused('out_of_scope'),
    ],
    [
      'a scoped manager cannot manage one on another scope',
      person('a', managerOn(S1)),
      invitation('x', editor(S2)),
      refused('out_of_scope'),
    ],
    [
      'a scoped manager cannot manage one where an assignment is out of their reach',
      person('a', managerOn(S1)),
      invitation('x', editor(S1), editor(S2)),
      refused('out_of_scope'),
    ],
    [
      'a scoped manager cannot manage a global one of someone else',
      person('a', managerOn(S1)),
      invitation('x', editor(null)),
      refused('out_of_scope'),
    ],
    [
      'a demoted sender cannot manage their own high invitation',
      person('a', managerOn(S1)),
      invitation('a', { role: 'admin', scopeId: null }),
      refused('out_of_scope'),
    ],
    [
      'an editor cannot manage even their own',
      person('a', globalEditor),
      invitation('a'),
      refused('insufficient_role'),
    ],
    ['a plain user cannot manage any', person('a'), invitation('a'), refused('insufficient_role')],
  ])('%s', (_label, actor, subject, expected) => {
    expect(canManageInvitation(actor, subject)).toEqual(expected);
  });
});
