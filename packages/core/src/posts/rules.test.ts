import { describe, expect, it } from 'vitest';

import type { Actor, Assignment, Role } from '../access/types';
import {
  canChangePostMinRole,
  canChangePostScope,
  canCreatePost,
  canDeleteOwnDraft,
  canDeletePost,
  canEditPost,
  canManageTaxonomy,
  canPublishPost,
  canSetPostMinRole,
  canViewPost,
  type PostDenialReason,
  reachCovers,
  rolesAtOrBelow,
  viewerReach,
} from './rules';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

const person = (userId: string, ...assignments: Assignment[]): Actor => ({ userId, assignments });
const on = (role: Assignment['role'], scopeId: string | null = null): Assignment => ({
  role,
  scopeId,
});

const admin = person('admin', on('admin'));
const globalManager = person('gm', on('manager'));
const managerA = person('ma', on('manager', A));
const globalEditor = person('ge', on('editor'));
const editorA = person('ea', on('editor', A));
const memberA = person('mem', on('member', A));
const viewer = person('viewer');

const refused = (reason: PostDenialReason) => ({ allowed: false, reason });
const allowed = { allowed: true };

describe('canEditPost and canCreatePost', () => {
  it.each<[string, Actor, string | null, object]>([
    ['a global editor on no scope', globalEditor, null, allowed],
    ['a global editor on a scope', globalEditor, A, allowed],
    ['a scoped editor on their scope', editorA, A, allowed],
    ['a scoped editor on no scope', editorA, null, refused('out_of_scope')],
    ['a scoped editor on another scope', editorA, B, refused('out_of_scope')],
    ['a member', memberA, A, refused('insufficient_role')],
    ['a viewer', viewer, null, refused('insufficient_role')],
    ['an admin', admin, B, allowed],
  ])('%s', (_name, actor, scopeId, decision) => {
    expect(canEditPost(actor, { scopeId })).toEqual(decision);
    expect(canCreatePost(actor, { scopeId })).toEqual(decision);
  });
});

describe('canPublishPost and canDeletePost', () => {
  it.each<[string, Actor, string | null, object]>([
    ['an editor cannot publish', globalEditor, null, refused('insufficient_role')],
    ['a global manager can', globalManager, A, allowed],
    ['a scoped manager on their scope', managerA, A, allowed],
    ['a scoped manager on no scope', managerA, null, refused('out_of_scope')],
    ['a scoped manager on another scope', managerA, B, refused('out_of_scope')],
    ['an admin', admin, null, allowed],
  ])('%s', (_name, actor, scopeId, decision) => {
    expect(canPublishPost(actor, { scopeId })).toEqual(decision);
    expect(canDeletePost(actor, { scopeId })).toEqual(decision);
  });
});

describe('canDeleteOwnDraft', () => {
  const draft = { createdBy: 'ea', publicationStatus: 'draft' } as const;

  it('lets an editor delete their own draft', () => {
    expect(canDeleteOwnDraft(editorA, { scopeId: A }, draft)).toEqual(allowed);
  });

  it("refuses another person's draft and a published post", () => {
    expect(canDeleteOwnDraft(editorA, { scopeId: A }, { ...draft, createdBy: 'x' })).toEqual(
      refused('not_own_draft'),
    );
    expect(
      canDeleteOwnDraft(editorA, { scopeId: A }, { ...draft, publicationStatus: 'published' }),
    ).toEqual(refused('not_own_draft'));
  });

  it('refuses an editor outside the scope of the draft', () => {
    expect(canDeleteOwnDraft(editorA, { scopeId: B }, draft)).toEqual(refused('out_of_scope'));
  });
});

describe('canChangePostScope', () => {
  it.each<[string, Actor, string | null, string | null, object]>([
    ['a global manager to a scope', globalManager, null, A, allowed],
    ['a global manager to no scope', globalManager, A, null, allowed],
    [
      'a scoped manager between their scopes',
      person('m', on('manager', A), on('manager', B)),
      A,
      B,
      allowed,
    ],
    ['a scoped manager to a scope they do not hold', managerA, A, B, refused('out_of_scope')],
    ['a scoped manager to no scope', managerA, A, null, refused('out_of_scope')],
    ['a scoped manager from another scope', managerA, B, A, refused('out_of_scope')],
    ['an editor', editorA, A, A, refused('insufficient_role')],
  ])('%s', (_name, actor, from, to, decision) => {
    expect(canChangePostScope(actor, { scopeId: from }, { scopeId: to })).toEqual(decision);
  });
});

describe('minimum roles', () => {
  it('caps the minimum role at the role the actor holds on the post', () => {
    expect(canSetPostMinRole(editorA, { scopeId: A }, 'editor')).toEqual(allowed);
    expect(canSetPostMinRole(editorA, { scopeId: A }, 'public')).toEqual(allowed);
    expect(canSetPostMinRole(editorA, { scopeId: A }, 'manager')).toEqual(
      refused('above_own_rank'),
    );
    expect(canSetPostMinRole(editorA, { scopeId: B }, 'member')).toEqual(refused('above_own_rank'));
  });

  it('needs the rank of both the old and the new role to change it', () => {
    const subject = { scopeId: A };
    expect(canChangePostMinRole(editorA, subject, 'public', 'member')).toEqual(allowed);
    expect(canChangePostMinRole(editorA, subject, 'public', 'admin')).toEqual(
      refused('above_own_rank'),
    );
    // Nobody opens up a post restricted above their own role.
    expect(canChangePostMinRole(editorA, subject, 'admin', 'public')).toEqual(
      refused('above_own_rank'),
    );
    // A role left as it is needs nothing more than the edit right.
    expect(canChangePostMinRole(editorA, subject, 'admin', 'admin')).toEqual(allowed);
  });
});

describe('canViewPost', () => {
  const post = (minRole: Role, scopeId: string | null = null) => ({ minRole, scopeId });

  it('lets a visitor view a public post only', () => {
    expect(canViewPost(null, post('public'))).toBe(true);
    expect(canViewPost(null, post('viewer'))).toBe(false);
  });

  it('lets a signed-in account view up to viewer', () => {
    expect(canViewPost(viewer, post('viewer'))).toBe(true);
    expect(canViewPost(viewer, post('member'))).toBe(false);
  });

  it('counts a scoped role on the scope of the post only', () => {
    expect(canViewPost(memberA, post('member', A))).toBe(true);
    expect(canViewPost(memberA, post('member', B))).toBe(false);
    expect(canViewPost(memberA, post('member', null))).toBe(false);
  });

  it('counts a global role everywhere', () => {
    expect(canViewPost(globalEditor, post('editor', A))).toBe(true);
    expect(canViewPost(globalEditor, post('manager', A))).toBe(false);
    expect(canViewPost(admin, post('admin', B))).toBe(true);
  });
});

describe('canManageTaxonomy', () => {
  it('needs a global manager or admin', () => {
    expect(canManageTaxonomy(admin)).toBe(true);
    expect(canManageTaxonomy(globalManager)).toBe(true);
    expect(canManageTaxonomy(managerA)).toBe(false);
    expect(canManageTaxonomy(globalEditor)).toBe(false);
    expect(canManageTaxonomy(viewer)).toBe(false);
  });
});

describe('viewerReach', () => {
  it('gives a visitor the public role and no scope', () => {
    expect(viewerReach(null)).toEqual({ globalRole: 'public', scopes: [] });
  });

  it('gives an account at least viewer', () => {
    expect(viewerReach(viewer)).toEqual({ globalRole: 'viewer', scopes: [] });
  });

  it('lists the scopes where the viewer holds more than they do everywhere', () => {
    expect(viewerReach(managerA)).toEqual({
      globalRole: 'viewer',
      scopes: [{ scopeId: A, role: 'manager' }],
    });
    const mixed = person('mixed', on('member'), on('editor', A), on('member', B));
    expect(viewerReach(mixed)).toEqual({
      globalRole: 'member',
      scopes: [{ scopeId: A, role: 'editor' }],
    });
  });

  it('lists nothing for a global admin', () => {
    expect(viewerReach(admin)).toEqual({ globalRole: 'admin', scopes: [] });
  });

  it('keeps the highest role of a scope given twice', () => {
    const twice = person('twice', on('member', A), on('editor', A));
    expect(viewerReach(twice).scopes).toEqual([{ scopeId: A, role: 'editor' }]);
  });
});

describe('rolesAtOrBelow', () => {
  it('lists the min_role values a holder of a role may view', () => {
    expect(rolesAtOrBelow('public')).toEqual(['public']);
    expect(rolesAtOrBelow('viewer')).toEqual(['viewer', 'public']);
    expect(rolesAtOrBelow('editor')).toEqual(['editor', 'member', 'viewer', 'public']);
    expect(rolesAtOrBelow('admin')).toHaveLength(6);
  });
});

describe('reachCovers', () => {
  const viewers: [string, Actor | null][] = [
    ['a visitor', null],
    ['a viewer', viewer],
    ['a scoped member', memberA],
    ['a scoped editor', editorA],
    ['a global editor', globalEditor],
    ['a scoped manager', managerA],
    ['an admin', admin],
    [
      'a mix of global and scoped roles',
      person('mix', on('member'), on('editor', A), on('manager', B)),
    ],
  ];
  const roles: Role[] = ['public', 'viewer', 'member', 'editor', 'manager', 'admin'];

  it.each(viewers)('says the same as canViewPost for %s', (_name, actor) => {
    const reach = viewerReach(actor);
    for (const scopeId of [null, A, B]) {
      for (const minRole of roles) {
        expect(reachCovers(reach, { scopeId, minRole })).toBe(
          canViewPost(actor, { scopeId, minRole }),
        );
      }
    }
  });
});
