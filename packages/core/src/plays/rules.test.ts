import { describe, expect, it } from 'vitest';

import type { Actor, Assignment } from '../access/types';
import {
  canChangePlayMinRole,
  canChangePlayScope,
  canCreatePlay,
  canDeleteOwnDraft,
  canDeletePlay,
  canEditPlay,
  canPublishPlay,
  canSetPlayMinRole,
  canViewPlay,
  canViewPublishedPlay,
  type PlayDenialReason,
} from './rules';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

const on = (role: Assignment['role'], scopeId: string | null = null): Assignment => ({
  role,
  scopeId,
});
const person = (userId: string, ...assignments: Assignment[]): Actor => ({ userId, assignments });

const admin = person('admin', on('admin'));
const managerA = person('ma', on('manager', A));
const globalEditor = person('ge', on('editor'));
const editorA = person('ea', on('editor', A));
const memberA = person('mem', on('member', A));
const viewer = person('viewer');
const C = '33333333-3333-4333-8333-333333333333';

const refused = (reason: PlayDenialReason) => ({ allowed: false, reason });
const allowed = { allowed: true };

describe('plays rules', () => {
  it('lets an editor of a scope edit and create plays of that scope only', () => {
    expect(canEditPlay(editorA, { scopeIds: [A] })).toEqual(allowed);
    expect(canCreatePlay(editorA, { scopeIds: [A] })).toEqual(allowed);
    expect(canEditPlay(editorA, { scopeIds: [B] })).toEqual(refused('out_of_scope'));
    expect(canEditPlay(editorA, { scopeIds: [] })).toEqual(refused('out_of_scope'));
    expect(canEditPlay(globalEditor, { scopeIds: [B] })).toEqual(allowed);
    expect(canEditPlay(memberA, { scopeIds: [A] })).toEqual(refused('insufficient_role'));
    expect(canEditPlay(viewer, { scopeIds: [] })).toEqual(refused('insufficient_role'));
  });

  it('needs manager to publish and delete', () => {
    expect(canPublishPlay(editorA, { scopeIds: [A] })).toEqual(refused('insufficient_role'));
    expect(canPublishPlay(managerA, { scopeIds: [A] })).toEqual(allowed);
    expect(canPublishPlay(managerA, { scopeIds: [B] })).toEqual(refused('out_of_scope'));
    expect(canDeletePlay(managerA, { scopeIds: [A] })).toEqual(allowed);
    expect(canDeletePlay(editorA, { scopeIds: [A] })).toEqual(refused('insufficient_role'));
  });

  it('lets an editor delete only their own drafts', () => {
    const subject = { scopeIds: [A] };
    const own = { createdBy: 'ea', publicationStatus: 'draft' } as const;
    expect(canDeleteOwnDraft(editorA, subject, own)).toEqual(allowed);
    expect(canDeleteOwnDraft(editorA, subject, { ...own, createdBy: 'other' })).toEqual(
      refused('not_own_draft'),
    );
    expect(canDeleteOwnDraft(editorA, subject, { ...own, publicationStatus: 'published' })).toEqual(
      refused('not_own_draft'),
    );
  });

  it('needs manager on both scopes to move a play', () => {
    expect(canChangePlayScope(admin, { scopeIds: [A] }, { scopeIds: [B] })).toEqual(allowed);
    expect(canChangePlayScope(managerA, { scopeIds: [A] }, { scopeIds: [B] })).toEqual(
      refused('out_of_scope'),
    );
    expect(canChangePlayScope(editorA, { scopeIds: [A] }, { scopeIds: [A] })).toEqual(
      refused('insufficient_role'),
    );
  });

  it('caps the minimum role at the rank of the actor', () => {
    expect(canSetPlayMinRole(editorA, { scopeIds: [A] }, 'editor')).toEqual(allowed);
    expect(canSetPlayMinRole(editorA, { scopeIds: [A] }, 'manager')).toEqual(
      refused('above_own_rank'),
    );
    expect(canChangePlayMinRole(editorA, { scopeIds: [A] }, 'manager', 'manager')).toEqual(allowed);
    expect(canChangePlayMinRole(editorA, { scopeIds: [A] }, 'manager', 'public')).toEqual(
      refused('above_own_rank'),
    );
    expect(canChangePlayMinRole(editorA, { scopeIds: [A] }, 'public', 'manager')).toEqual(
      refused('above_own_rank'),
    );
  });

  it('shows a play to those whose role on its scope reaches its minimum', () => {
    expect(canViewPlay(null, { scopeIds: [A], minRole: 'public' })).toBe(true);
    expect(canViewPlay(null, { scopeIds: [A], minRole: 'viewer' })).toBe(false);
    expect(canViewPlay(viewer, { scopeIds: [A], minRole: 'viewer' })).toBe(true);
    expect(canViewPlay(memberA, { scopeIds: [A], minRole: 'member' })).toBe(true);
    expect(canViewPlay(memberA, { scopeIds: [B], minRole: 'member' })).toBe(false);
  });

  it('shows a play on the public site only when it is published', () => {
    const play = { scopeIds: [] as string[], minRole: 'public' } as const;
    expect(canViewPublishedPlay(null, { ...play, publicationStatus: 'published' })).toBe(true);
    expect(canViewPublishedPlay(null, { ...play, publicationStatus: 'draft' })).toBe(false);
    expect(canViewPublishedPlay(admin, { ...play, publicationStatus: 'withdrawn' })).toBe(false);
  });

  it('gives the rights of any one of the scopes of a play', () => {
    const both = { scopeIds: [A, B] };
    expect(canEditPlay(editorA, both)).toEqual(allowed);
    expect(canEditPlay(editorA, { scopeIds: [B, C] })).toEqual(refused('out_of_scope'));
    expect(canPublishPlay(managerA, both)).toEqual(allowed);
    expect(canDeletePlay(managerA, both)).toEqual(allowed);
    expect(canSetPlayMinRole(editorA, both, 'editor')).toEqual(allowed);
    expect(canViewPlay(memberA, { scopeIds: [B, A], minRole: 'member' })).toBe(true);
    expect(canViewPlay(memberA, { scopeIds: [B, C], minRole: 'member' })).toBe(false);
  });

  it('needs editor on every scope to create a play', () => {
    const editorAB = person('eab', on('editor', A), on('editor', B));
    expect(canCreatePlay(editorAB, { scopeIds: [A, B] })).toEqual(allowed);
    expect(canCreatePlay(editorA, { scopeIds: [A, B] })).toEqual(refused('out_of_scope'));
    expect(canCreatePlay(editorA, { scopeIds: [] })).toEqual(refused('out_of_scope'));
    expect(canCreatePlay(globalEditor, { scopeIds: [] })).toEqual(allowed);
    expect(canCreatePlay(globalEditor, { scopeIds: [A, B] })).toEqual(allowed);
    expect(canCreatePlay(memberA, { scopeIds: [A] })).toEqual(refused('insufficient_role'));
  });

  it('lets a scoped manager change only the scopes they hold', () => {
    const current = { scopeIds: [A, B] };
    // Keeping B, which they do not hold, is not a change.
    expect(canChangePlayScope(managerA, current, { scopeIds: [A, B] })).toEqual(allowed);
    // Removing A, which they hold, is allowed while B stays.
    expect(canChangePlayScope(managerA, current, { scopeIds: [B] })).toEqual(allowed);
    // Dropping B, which they do not hold, is refused.
    expect(canChangePlayScope(managerA, current, { scopeIds: [A] })).toEqual(
      refused('out_of_scope'),
    );
    expect(canChangePlayScope(managerA, current, { scopeIds: [A, B, C] })).toEqual(
      refused('out_of_scope'),
    );
    const managerAB = person('mab', on('manager', A), on('manager', B));
    expect(canChangePlayScope(managerAB, current, { scopeIds: [B, C] })).toEqual(
      refused('out_of_scope'),
    );
    expect(canChangePlayScope(managerAB, current, { scopeIds: [B] })).toEqual(allowed);
    // Ending with no scope needs a global manager.
    expect(canChangePlayScope(managerAB, current, { scopeIds: [] })).toEqual(
      refused('out_of_scope'),
    );
    expect(canChangePlayScope(admin, current, { scopeIds: [] })).toEqual(allowed);
    expect(canChangePlayScope(editorA, current, { scopeIds: [A] })).toEqual(
      refused('insufficient_role'),
    );
  });
});
