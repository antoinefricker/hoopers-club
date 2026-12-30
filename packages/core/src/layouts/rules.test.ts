import { describe, expect, it } from 'vitest';

import type { Actor, Assignment, Role } from '../access/types';
import {
  allowedBlockTypes,
  type BlockTypeRule,
  canEditLayout,
  canManageBlockTypeRules,
  canSetBlockMinRole,
  canViewBlock,
  imageFitsBlock,
  isBlockLocked,
  type LayoutDenialReason,
  selectableMinRoles,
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
const member = person('member', on('member'));
const viewer = person('viewer');

const refused = (reason: LayoutDenialReason) => ({ allowed: false, reason });
const allowed = { allowed: true };

describe('canEditLayout', () => {
  it.each<[string, Actor, string | null, ReturnType<typeof refused> | typeof allowed]>([
    ['a global editor with no scope', globalEditor, null, allowed],
    ['a global editor on any scope', globalEditor, A, allowed],
    ['a global manager with no scope', globalManager, null, allowed],
    ['an admin with no scope', admin, null, allowed],
    ['a scoped editor on their scope', editorA, A, allowed],
    ['a scoped manager on their scope', managerA, A, allowed],
    ['a scoped editor with no scope', editorA, null, refused('out_of_scope')],
    ['a scoped editor on another scope', editorA, B, refused('out_of_scope')],
    ['a member', member, null, refused('insufficient_role')],
    ['a member on a scope', member, A, refused('insufficient_role')],
    ['a viewer', viewer, null, refused('insufficient_role')],
  ])('%s', (_label, actor, scopeId, expected) => {
    expect(canEditLayout(actor, { scopeIds: scopeId === null ? [] : [scopeId] })).toEqual(expected);
  });
});

describe('selectableMinRoles', () => {
  it.each<[string, Actor, string | null, Role[]]>([
    ['a global editor', globalEditor, null, ['public', 'viewer', 'member', 'editor']],
    ['a global manager', globalManager, A, ['public', 'viewer', 'member', 'editor', 'manager']],
    ['an admin', admin, null, ['public', 'viewer', 'member', 'editor', 'manager', 'admin']],
    ['an editor on content in their scope', editorA, A, ['public', 'viewer', 'member', 'editor']],
    ['an editor on content in another scope', editorA, B, ['public', 'viewer']],
    ['an editor on content with no scope', editorA, null, ['public', 'viewer']],
    ['a viewer', viewer, null, ['public', 'viewer']],
  ])('%s', (_label, actor, scopeId, expected) => {
    expect(selectableMinRoles(actor, { scopeIds: scopeId === null ? [] : [scopeId] })).toEqual(
      expected,
    );
  });
});

describe('canSetBlockMinRole', () => {
  it('lets an editor choose up to editor and refuses manager', () => {
    for (const role of ['public', 'viewer', 'member', 'editor'] as const) {
      expect(canSetBlockMinRole(globalEditor, { scopeIds: [] }, role)).toEqual(allowed);
    }
    expect(canSetBlockMinRole(globalEditor, { scopeIds: [] }, 'manager')).toEqual(
      refused('above_own_rank'),
    );
    expect(canSetBlockMinRole(globalEditor, { scopeIds: [] }, 'admin')).toEqual(
      refused('above_own_rank'),
    );
  });

  it('counts the role on the content, not the highest role anywhere', () => {
    expect(canSetBlockMinRole(editorA, { scopeIds: [A] }, 'editor')).toEqual(allowed);
    expect(canSetBlockMinRole(editorA, { scopeIds: [B] }, 'editor')).toEqual(
      refused('above_own_rank'),
    );
    expect(canSetBlockMinRole(editorA, { scopeIds: [B] }, 'viewer')).toEqual(allowed);
  });

  it('lets an admin choose any role', () => {
    expect(canSetBlockMinRole(admin, { scopeIds: [] }, 'admin')).toEqual(allowed);
  });
});

describe('isBlockLocked', () => {
  it.each<[string, Actor, string | null, Role, boolean]>([
    ['an editor block for a member', member, null, 'editor', true],
    ['an editor block for a global editor', globalEditor, null, 'editor', false],
    ['an admin block for a global editor', globalEditor, null, 'admin', true],
    ['an admin block for an admin', admin, null, 'admin', false],
    ['a public block for a viewer', viewer, null, 'public', false],
    ['an editor block for a scoped editor on another scope', editorA, B, 'editor', true],
    ['an editor block for a scoped editor on their scope', editorA, A, 'editor', false],
  ])('%s', (_label, actor, scopeId, minRole, locked) => {
    expect(isBlockLocked(actor, { scopeIds: scopeId === null ? [] : [scopeId] }, { minRole })).toBe(
      locked,
    );
  });
});

describe('canViewBlock', () => {
  it('shows a visitor only the public blocks', () => {
    expect(canViewBlock(null, { scopeIds: [] }, { minRole: 'public' })).toBe(true);
    expect(canViewBlock(null, { scopeIds: [] }, { minRole: 'viewer' })).toBe(false);
    expect(canViewBlock(null, { scopeIds: [] }, { minRole: 'editor' })).toBe(false);
  });

  it('shows a viewer the public and viewer blocks', () => {
    expect(canViewBlock(viewer, { scopeIds: [] }, { minRole: 'public' })).toBe(true);
    expect(canViewBlock(viewer, { scopeIds: [] }, { minRole: 'viewer' })).toBe(true);
    expect(canViewBlock(viewer, { scopeIds: [] }, { minRole: 'member' })).toBe(false);
  });

  it('evaluates the role on any one of the scopes of the content', () => {
    expect(canViewBlock(editorA, { scopeIds: [B, A] }, { minRole: 'editor' })).toBe(true);
    expect(canEditLayout(editorA, { scopeIds: [B, A] })).toEqual(allowed);
    expect(canEditLayout(editorA, { scopeIds: [B] })).toEqual(refused('out_of_scope'));
  });

  it('evaluates the role on the scope of the content', () => {
    expect(canViewBlock(editorA, { scopeIds: [A] }, { minRole: 'editor' })).toBe(true);
    expect(canViewBlock(editorA, { scopeIds: [B] }, { minRole: 'editor' })).toBe(false);
    expect(canViewBlock(globalEditor, { scopeIds: [B] }, { minRole: 'editor' })).toBe(true);
  });

  it('shows an admin every block', () => {
    expect(canViewBlock(admin, { scopeIds: [A] }, { minRole: 'admin' })).toBe(true);
  });
});

describe('imageFitsBlock', () => {
  it('fits a viewer image in viewer, member and admin blocks but not in a public block', () => {
    expect(imageFitsBlock({ minRole: 'viewer' }, 'public')).toBe(false);
    for (const block of ['viewer', 'member', 'editor', 'manager', 'admin'] as const) {
      expect(imageFitsBlock({ minRole: 'viewer' }, block)).toBe(true);
    }
  });

  it('fits a public image in every block', () => {
    for (const block of ['public', 'viewer', 'member', 'editor', 'manager', 'admin'] as const) {
      expect(imageFitsBlock({ minRole: 'public' }, block)).toBe(true);
    }
  });

  it('refuses an image that needs a higher role than the block', () => {
    expect(imageFitsBlock({ minRole: 'editor' }, 'member')).toBe(false);
    expect(imageFitsBlock({ minRole: 'editor' }, 'editor')).toBe(true);
  });
});

describe('allowedBlockTypes', () => {
  const rule = (
    blockType: string,
    scopeId: string | null = null,
    minRoleToAdd: Role | null = null,
  ): BlockTypeRule => ({ blockType, scopeId, minRoleToAdd });

  it('matches a rule with a scope when it is one of several scopes of the content', () => {
    const rules = [rule('gallery', B)];
    expect(allowedBlockTypes(rules, globalEditor, { scopeIds: [A, B] })).toEqual(['gallery']);
    expect(allowedBlockTypes(rules, globalEditor, { scopeIds: [B, A] })).toEqual(['gallery']);
    expect(allowedBlockTypes(rules, globalEditor, { scopeIds: [A] })).toEqual([]);
  });

  it('takes the role from any one of the scopes of the content', () => {
    const rules = [rule('gallery', null, 'manager')];
    expect(allowedBlockTypes(rules, managerA, { scopeIds: [B, A] })).toEqual(['gallery']);
    expect(allowedBlockTypes(rules, editorA, { scopeIds: [A, B] })).toEqual([]);
  });

  it('allows a type with no scope and no role to every editor', () => {
    const rules = [rule('markdown')];
    expect(allowedBlockTypes(rules, globalEditor, { scopeIds: [] })).toEqual(['markdown']);
    expect(allowedBlockTypes(rules, editorA, { scopeIds: [A] })).toEqual(['markdown']);
    expect(allowedBlockTypes(rules, globalManager, { scopeIds: [B] })).toEqual(['markdown']);
  });

  it('allows nothing to someone who cannot edit the layout', () => {
    const rules = [rule('markdown')];
    expect(allowedBlockTypes(rules, member, { scopeIds: [] })).toEqual([]);
    expect(allowedBlockTypes(rules, viewer, { scopeIds: [] })).toEqual([]);
    expect(allowedBlockTypes(rules, editorA, { scopeIds: [B] })).toEqual([]);
  });

  it('limits a rule with a scope to content in that scope', () => {
    const rules = [rule('gallery', A)];
    expect(allowedBlockTypes(rules, globalEditor, { scopeIds: [A] })).toEqual(['gallery']);
    expect(allowedBlockTypes(rules, globalEditor, { scopeIds: [B] })).toEqual([]);
    expect(allowedBlockTypes(rules, globalEditor, { scopeIds: [] })).toEqual([]);
  });

  it('limits a rule with a role to people who hold it on that content', () => {
    const rules = [rule('gallery', null, 'manager')];
    expect(allowedBlockTypes(rules, globalManager, { scopeIds: [] })).toEqual(['gallery']);
    expect(allowedBlockTypes(rules, admin, { scopeIds: [] })).toEqual(['gallery']);
    expect(allowedBlockTypes(rules, globalEditor, { scopeIds: [] })).toEqual([]);
  });

  it('does not count a role held only on another scope', () => {
    const rules = [rule('gallery', null, 'manager')];
    expect(allowedBlockTypes(rules, managerA, { scopeIds: [A] })).toEqual(['gallery']);
    expect(allowedBlockTypes(rules, managerA, { scopeIds: [B] })).toEqual([]);
    // An editor on B and a manager on A: on content in B they are only an editor.
    const mixed = person('mixed', on('editor', B), on('manager', A));
    expect(allowedBlockTypes(rules, mixed, { scopeIds: [B] })).toEqual([]);
  });

  it('needs both the scope and the role when a rule has both', () => {
    const rules = [rule('gallery', A, 'manager')];
    expect(allowedBlockTypes(rules, managerA, { scopeIds: [A] })).toEqual(['gallery']);
    expect(allowedBlockTypes(rules, editorA, { scopeIds: [A] })).toEqual([]);
    expect(allowedBlockTypes(rules, globalManager, { scopeIds: [B] })).toEqual([]);
  });

  it('adds up two rules for the same type and lists it once', () => {
    const rules = [rule('gallery', A), rule('gallery', B), rule('gallery', null, 'manager')];
    expect(allowedBlockTypes(rules, globalEditor, { scopeIds: [A] })).toEqual(['gallery']);
    expect(allowedBlockTypes(rules, globalEditor, { scopeIds: [B] })).toEqual(['gallery']);
    expect(allowedBlockTypes(rules, globalEditor, { scopeIds: [] })).toEqual([]);
    expect(allowedBlockTypes(rules, globalManager, { scopeIds: [] })).toEqual(['gallery']);
  });

  it('never lets a rule take away what another rule allows', () => {
    const rules = [rule('markdown'), rule('markdown', A, 'admin')];
    expect(allowedBlockTypes(rules, globalEditor, { scopeIds: [A] })).toEqual(['markdown']);
  });

  it('leaves out a type that no rule matches and keeps the order of the rules', () => {
    const rules = [rule('separator'), rule('gallery', B), rule('markdown')];
    expect(allowedBlockTypes(rules, globalEditor, { scopeIds: [A] })).toEqual([
      'separator',
      'markdown',
    ]);
    expect(allowedBlockTypes([], globalEditor, { scopeIds: [A] })).toEqual([]);
  });
});

describe('canManageBlockTypeRules', () => {
  it('is for a global admin only', () => {
    expect(canManageBlockTypeRules(admin)).toEqual(allowed);
    expect(canManageBlockTypeRules(globalManager)).toEqual(refused('insufficient_role'));
    expect(canManageBlockTypeRules(globalEditor)).toEqual(refused('insufficient_role'));
    expect(canManageBlockTypeRules(viewer)).toEqual(refused('insufficient_role'));
  });
});
