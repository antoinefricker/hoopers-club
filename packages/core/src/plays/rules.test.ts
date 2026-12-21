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

const refused = (reason: PlayDenialReason) => ({ allowed: false, reason });
const allowed = { allowed: true };

describe('plays rules', () => {
  it('lets an editor of a scope edit and create plays of that scope only', () => {
    expect(canEditPlay(editorA, { scopeId: A })).toEqual(allowed);
    expect(canCreatePlay(editorA, { scopeId: A })).toEqual(allowed);
    expect(canEditPlay(editorA, { scopeId: B })).toEqual(refused('out_of_scope'));
    expect(canEditPlay(editorA, { scopeId: null })).toEqual(refused('out_of_scope'));
    expect(canEditPlay(globalEditor, { scopeId: B })).toEqual(allowed);
    expect(canEditPlay(memberA, { scopeId: A })).toEqual(refused('insufficient_role'));
    expect(canEditPlay(viewer, { scopeId: null })).toEqual(refused('insufficient_role'));
  });

  it('needs manager to publish and delete', () => {
    expect(canPublishPlay(editorA, { scopeId: A })).toEqual(refused('insufficient_role'));
    expect(canPublishPlay(managerA, { scopeId: A })).toEqual(allowed);
    expect(canPublishPlay(managerA, { scopeId: B })).toEqual(refused('out_of_scope'));
    expect(canDeletePlay(managerA, { scopeId: A })).toEqual(allowed);
    expect(canDeletePlay(editorA, { scopeId: A })).toEqual(refused('insufficient_role'));
  });

  it('lets an editor delete only their own drafts', () => {
    const subject = { scopeId: A };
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
    expect(canChangePlayScope(admin, { scopeId: A }, { scopeId: B })).toEqual(allowed);
    expect(canChangePlayScope(managerA, { scopeId: A }, { scopeId: B })).toEqual(
      refused('out_of_scope'),
    );
    expect(canChangePlayScope(editorA, { scopeId: A }, { scopeId: A })).toEqual(
      refused('insufficient_role'),
    );
  });

  it('caps the minimum role at the rank of the actor', () => {
    expect(canSetPlayMinRole(editorA, { scopeId: A }, 'editor')).toEqual(allowed);
    expect(canSetPlayMinRole(editorA, { scopeId: A }, 'manager')).toEqual(
      refused('above_own_rank'),
    );
    expect(canChangePlayMinRole(editorA, { scopeId: A }, 'manager', 'manager')).toEqual(allowed);
    expect(canChangePlayMinRole(editorA, { scopeId: A }, 'manager', 'public')).toEqual(
      refused('above_own_rank'),
    );
    expect(canChangePlayMinRole(editorA, { scopeId: A }, 'public', 'manager')).toEqual(
      refused('above_own_rank'),
    );
  });

  it('shows a play to those whose role on its scope reaches its minimum', () => {
    expect(canViewPlay(null, { scopeId: A, minRole: 'public' })).toBe(true);
    expect(canViewPlay(null, { scopeId: A, minRole: 'viewer' })).toBe(false);
    expect(canViewPlay(viewer, { scopeId: A, minRole: 'viewer' })).toBe(true);
    expect(canViewPlay(memberA, { scopeId: A, minRole: 'member' })).toBe(true);
    expect(canViewPlay(memberA, { scopeId: B, minRole: 'member' })).toBe(false);
  });

  it('shows a play on the public site only when it is published', () => {
    const play = { scopeId: null, minRole: 'public' } as const;
    expect(canViewPublishedPlay(null, { ...play, publicationStatus: 'published' })).toBe(true);
    expect(canViewPublishedPlay(null, { ...play, publicationStatus: 'draft' })).toBe(false);
    expect(canViewPublishedPlay(admin, { ...play, publicationStatus: 'withdrawn' })).toBe(false);
  });
});
