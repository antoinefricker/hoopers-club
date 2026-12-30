import { describe, expect, it } from 'vitest';

import type { Actor, Assignment } from '../access/types';
import {
  canChangeMinRole,
  canChangeScope,
  canCreatePage,
  canDeleteDraft,
  canDeletePage,
  canEditPage,
  canHaveChild,
  canMovePage,
  canPublish,
  canSetMinRole,
  canViewPage,
  isPubliclyVisible,
  normalizePagePath,
  type PageDenialReason,
  RESERVED_SLUGS,
  resolveEffective,
  scopeChangesOnMove,
  validateSlug,
} from './rules';
import type { PageNode } from './types';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';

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

const refused = (reason: PageDenialReason) => ({ allowed: false, reason });
const allowed = { allowed: true };

describe('canEditPage and canCreatePage', () => {
  it.each<[string, Actor, string | null, object]>([
    ['a global editor with no scope', globalEditor, null, allowed],
    ['a global editor on a scope', globalEditor, A, allowed],
    ['a scoped editor on their scope', editorA, A, allowed],
    ['a scoped editor with no scope', editorA, null, refused('out_of_scope')],
    ['a scoped editor on another scope', editorA, B, refused('out_of_scope')],
    ['a member', member, null, refused('insufficient_role')],
    ['a viewer', viewer, A, refused('insufficient_role')],
  ])('%s edits: %j', (_label, actor, scopeId, expected) => {
    expect(canEditPage(actor, { scopeIds: scopeId === null ? [] : [scopeId] })).toEqual(expected);
  });

  it('lets a scoped editor edit a page that has several scopes, one of which is theirs', () => {
    expect(canEditPage(editorA, { scopeIds: [A, B] })).toEqual(allowed);
    expect(canEditPage(editorA, { scopeIds: [B, A] })).toEqual(allowed);
    expect(canEditPage(editorA, { scopeIds: [B, C] })).toEqual(refused('out_of_scope'));
  });

  it('lets a scoped editor create under a parent in their scope and not at the root', () => {
    expect(canCreatePage(editorA, { scopeIds: [A] })).toEqual(allowed);
    expect(canCreatePage(editorA, { scopeIds: [B] })).toEqual(refused('out_of_scope'));
    expect(canCreatePage(editorA, null)).toEqual(refused('out_of_scope'));
  });

  it('lets a global editor create a root page', () => {
    expect(canCreatePage(globalEditor, null)).toEqual(allowed);
  });

  it('refuses a viewer and a member everywhere', () => {
    expect(canCreatePage(viewer, null)).toEqual(refused('insufficient_role'));
    expect(canCreatePage(member, { scopeIds: [A] })).toEqual(refused('insufficient_role'));
  });
});

describe('canPublish', () => {
  it.each<[string, Actor, string | null, object]>([
    ['an editor cannot publish', globalEditor, null, refused('insufficient_role')],
    ['a global manager can', globalManager, null, allowed],
    ['a scoped manager can on their scope', managerA, A, allowed],
    ['a scoped manager cannot on another scope', managerA, B, refused('out_of_scope')],
    ['an admin can', admin, A, allowed],
  ])('%s', (_label, actor, scopeId, expected) => {
    expect(canPublish(actor, { scopeIds: scopeId === null ? [] : [scopeId] })).toEqual(expected);
  });
});

describe('canDeletePage and canDeleteDraft', () => {
  const draft = (createdBy: string, path = 'club') => ({
    createdBy,
    path,
    publicationStatus: 'draft' as const,
  });

  it('lets a manager delete a page and refuses an editor', () => {
    expect(canDeletePage(managerA, { scopeIds: [A] }, { path: 'club' })).toEqual(allowed);
    expect(canDeletePage(editorA, { scopeIds: [A] }, { path: 'club' })).toEqual(
      refused('insufficient_role'),
    );
  });

  it('keeps the home page from everyone below a global admin', () => {
    expect(canDeletePage(globalManager, { scopeIds: [] }, { path: '' })).toEqual(
      refused('home_page'),
    );
    expect(canDeletePage(admin, { scopeIds: [] }, { path: '' })).toEqual(allowed);
  });

  it('lets an editor delete their own draft only', () => {
    expect(canDeleteDraft(editorA, { scopeIds: [A] }, draft('ea'))).toEqual(allowed);
    expect(canDeleteDraft(editorA, { scopeIds: [A] }, draft('someone'))).toEqual(
      refused('not_own_draft'),
    );
    expect(
      canDeleteDraft(
        editorA,
        { scopeIds: [A] },
        { ...draft('ea'), publicationStatus: 'published' },
      ),
    ).toEqual(refused('not_own_draft'));
    expect(canDeleteDraft(editorA, { scopeIds: [B] }, draft('ea'))).toEqual(
      refused('out_of_scope'),
    );
    expect(canDeleteDraft(globalEditor, { scopeIds: [] }, draft('ge', ''))).toEqual(
      refused('home_page'),
    );
  });
});

describe('canChangeScope', () => {
  const own = (...scopeIds: string[]) => ({ mode: 'own' as const, scopeIds });
  const inheritChoice = { mode: 'inherit' as const, scopeIds: [] };
  const managerAB = person('mab', on('manager', A), on('manager', B));
  const managerAEditorB = person('mae', on('manager', A), on('editor', B));

  it('needs a manager', () => {
    expect(canChangeScope(globalEditor, { scopeIds: [] }, own(A))).toEqual(
      refused('insufficient_role'),
    );
  });

  it('lets a scoped manager change the scopes only to ones they hold', () => {
    expect(canChangeScope(managerA, { scopeIds: [A] }, own(A))).toEqual(allowed);
    expect(canChangeScope(managerA, { scopeIds: [A] }, own(B))).toEqual(refused('out_of_scope'));
  });

  it('lets a manager of two scopes swap one for the other', () => {
    expect(canChangeScope(managerAB, { scopeIds: [A] }, own(B))).toEqual(allowed);
    expect(canChangeScope(managerAB, { scopeIds: [A] }, own(A, B))).toEqual(allowed);
  });

  it('refuses to add a scope the manager does not hold', () => {
    expect(canChangeScope(managerA, { scopeIds: [A] }, own(A, B))).toEqual(refused('out_of_scope'));
    expect(canChangeScope(managerAEditorB, { scopeIds: [A] }, own(A, B))).toEqual(
      refused('out_of_scope'),
    );
  });

  it('refuses to remove a scope the manager does not hold, and keeps it when it stays', () => {
    expect(canChangeScope(managerA, { scopeIds: [A, B] }, own(A))).toEqual(refused('out_of_scope'));
    // B is not a scope of this manager: it stays as it is, so the save is allowed.
    expect(canChangeScope(managerA, { scopeIds: [A, B] }, own(A, B))).toEqual(allowed);
    expect(canChangeScope(managerAB, { scopeIds: [A, B] }, own(A))).toEqual(allowed);
  });

  it('does not depend on the order of the scopes', () => {
    expect(canChangeScope(managerA, { scopeIds: [A, B] }, own(B, A))).toEqual(allowed);
  });

  it('needs a global role for inherit and an empty list', () => {
    expect(canChangeScope(managerA, { scopeIds: [A] }, own())).toEqual(refused('out_of_scope'));
    expect(canChangeScope(managerA, { scopeIds: [A] }, inheritChoice)).toEqual(
      refused('out_of_scope'),
    );
    expect(canChangeScope(managerAB, { scopeIds: [A, B] }, own())).toEqual(refused('out_of_scope'));
    expect(canChangeScope(globalManager, { scopeIds: [A] }, own())).toEqual(allowed);
    expect(canChangeScope(admin, { scopeIds: [] }, inheritChoice)).toEqual(allowed);
  });

  it('needs the manager role on the page itself, on any of its scopes', () => {
    expect(canChangeScope(managerA, { scopeIds: [B] }, own(A))).toEqual(refused('out_of_scope'));
    expect(canChangeScope(managerA, { scopeIds: [B, A] }, own(B, A))).toEqual(allowed);
  });
});

describe('canSetMinRole', () => {
  it('goes up to the role the actor holds on the page', () => {
    expect(canSetMinRole(globalEditor, { scopeIds: [] }, 'editor')).toEqual(allowed);
    expect(canSetMinRole(globalEditor, { scopeIds: [] }, 'manager')).toEqual(
      refused('above_own_rank'),
    );
    expect(canSetMinRole(editorA, { scopeIds: [A] }, 'editor')).toEqual(allowed);
    expect(canSetMinRole(editorA, { scopeIds: [B] }, 'editor')).toEqual(refused('above_own_rank'));
    expect(canSetMinRole(editorA, { scopeIds: [B] }, 'viewer')).toEqual(allowed);
  });
});

describe('canChangeMinRole', () => {
  const effective = (
    minRole: 'public' | 'viewer' | 'member' | 'editor' | 'manager',
    scopeId: string | null = null,
  ) => ({
    scopeIds: scopeId === null ? [] : [scopeId],
    minRole,
  });

  it('allows a change that leaves the effective role as it is', () => {
    expect(canChangeMinRole(editorA, effective('manager', A), effective('manager', A))).toEqual(
      allowed,
    );
  });

  it('refuses to lower a restriction above the actor rank, and to remove it', () => {
    expect(canChangeMinRole(editorA, effective('manager', A), effective('public', A))).toEqual(
      refused('above_own_rank'),
    );
    expect(canChangeMinRole(editorA, effective('manager', A), effective('member', A))).toEqual(
      refused('above_own_rank'),
    );
  });

  it('refuses to restrict a page above the actor rank', () => {
    expect(canChangeMinRole(editorA, effective('public', A), effective('manager', A))).toEqual(
      refused('above_own_rank'),
    );
  });

  it('lets an actor change a restriction up to the role they hold', () => {
    expect(canChangeMinRole(editorA, effective('editor', A), effective('public', A))).toEqual(
      allowed,
    );
    expect(canChangeMinRole(editorA, effective('public', A), effective('editor', A))).toEqual(
      allowed,
    );
    expect(canChangeMinRole(managerA, effective('manager', A), effective('public', A))).toEqual(
      allowed,
    );
  });

  it('measures each side on its own scope', () => {
    // Moved out of scope A: the new role is measured on scope B, where the editor holds nothing.
    expect(canChangeMinRole(editorA, effective('public', A), effective('editor', B))).toEqual(
      refused('above_own_rank'),
    );
    expect(canChangeMinRole(editorA, effective('editor', B), effective('public', A))).toEqual(
      refused('above_own_rank'),
    );
  });
});

describe('canMovePage', () => {
  it('needs the edit right on the page and on the new parent', () => {
    const page = { path: 'club' };
    expect(canMovePage(editorA, page, { scopeIds: [A] }, { scopeIds: [A] })).toEqual(allowed);
    expect(canMovePage(editorA, page, { scopeIds: [A] }, { scopeIds: [B] })).toEqual(
      refused('out_of_scope'),
    );
    expect(canMovePage(editorA, page, { scopeIds: [B] }, { scopeIds: [A] })).toEqual(
      refused('out_of_scope'),
    );
    expect(canMovePage(editorA, page, { scopeIds: [A] }, null)).toEqual(refused('out_of_scope'));
    expect(canMovePage(globalEditor, page, { scopeIds: [A] }, null)).toEqual(allowed);
  });

  it('never moves the home page', () => {
    expect(canMovePage(admin, { path: '' }, { scopeIds: [] }, null)).toEqual(refused('home_page'));
  });
});

describe('scopeChangesOnMove', () => {
  it('only matters for a page that inherits its scopes', () => {
    expect(scopeChangesOnMove({ scopeMode: 'inherit' }, [A], [B])).toBe(true);
    expect(scopeChangesOnMove({ scopeMode: 'inherit' }, [A], [])).toBe(true);
    expect(scopeChangesOnMove({ scopeMode: 'inherit' }, [A], [A])).toBe(false);
    expect(scopeChangesOnMove({ scopeMode: 'own' }, [A], [B])).toBe(false);
  });

  it('compares the scope sets, whatever their order', () => {
    expect(scopeChangesOnMove({ scopeMode: 'inherit' }, [A, B], [B, A])).toBe(false);
    expect(scopeChangesOnMove({ scopeMode: 'inherit' }, [A, B], [A])).toBe(true);
    expect(scopeChangesOnMove({ scopeMode: 'inherit' }, [A], [A, B])).toBe(true);
    expect(scopeChangesOnMove({ scopeMode: 'inherit' }, [], [])).toBe(false);
  });
});

describe('canHaveChild', () => {
  it('goes 3 levels deep and no further', () => {
    expect(canHaveChild({ path: 'club' }, 1)).toEqual(allowed);
    expect(canHaveChild({ path: 'club/teams' }, 2)).toEqual(allowed);
    expect(canHaveChild({ path: 'club/teams/u13' }, 3)).toEqual(refused('max_depth'));
  });

  it('keeps the home page without children', () => {
    expect(canHaveChild({ path: '' }, 1)).toEqual(refused('home_page'));
  });
});

describe('resolveEffective', () => {
  type Level = Pick<PageNode, 'scopeMode' | 'scopeIds' | 'minRole'>;
  const inherit: Level = { scopeMode: 'inherit', scopeIds: [], minRole: null };
  const scoped = (...scopeIds: string[]): Level => ({ scopeMode: 'own', scopeIds, minRole: null });
  const none: Level = { scopeMode: 'own', scopeIds: [], minRole: null };
  const role = (minRole: PageNode['minRole']): Level => ({ ...inherit, minRole });

  it('defaults to no scope and the public role', () => {
    expect(resolveEffective([inherit])).toEqual({ scopeIds: [], minRole: 'public' });
    expect(resolveEffective([inherit, inherit, inherit])).toEqual({
      scopeIds: [],
      minRole: 'public',
    });
  });

  it.each<[string, Level[], string[]]>([
    ['its own scope', [scoped(A)], [A]],
    ['the parent scope when it inherits', [inherit, scoped(A)], [A]],
    ['the grandparent scope through two inherits', [inherit, inherit, scoped(A)], [A]],
    ['its own scope over the parent', [scoped(B), scoped(A)], [B]],
    ['no scope over a parent scope', [none, scoped(A)], []],
    ['the parent without scope over the grandparent scope', [inherit, none, scoped(A)], []],
    ['a scope under a parent without scope', [scoped(A), none], [A]],
    ['all the own scopes', [scoped(A, B)], [A, B]],
    ['the whole parent set when it inherits', [inherit, scoped(A, B)], [A, B]],
    ['its own list replacing the parent set', [scoped(B), scoped(A, B)], [B]],
    ['its own list replacing a smaller parent set', [scoped(A, B), scoped(A)], [A, B]],
  ])('resolves the scopes: %s', (_label, chain, expected) => {
    expect(resolveEffective(chain).scopeIds).toEqual(expected);
  });

  it.each<[string, Level[], string]>([
    ['its own role', [role('member')], 'member'],
    ['the parent role when unset', [inherit, role('editor')], 'editor'],
    ['the grandparent role through two unsets', [inherit, inherit, role('viewer')], 'viewer'],
    ['its own role over the parent', [role('public'), role('admin')], 'public'],
  ])('resolves the role: %s', (_label, chain, expected) => {
    expect(resolveEffective(chain).minRole).toBe(expected);
  });

  it('resolves the scopes and the role independently', () => {
    expect(resolveEffective([role('member'), scoped(A), role('admin')])).toEqual({
      scopeIds: [A],
      minRole: 'member',
    });
  });
});

describe('isPubliclyVisible', () => {
  const start = new Date('2026-06-01T10:00:00Z');
  const end = new Date('2026-07-01T10:00:00Z');
  const page = (
    publicationStatus: PageNode['publicationStatus'],
    publicationStartDate: Date | null = null,
    publicationEndDate: Date | null = null,
  ) => ({ publicationStatus, publicationStartDate, publicationEndDate });

  it('shows a published page with no dates', () => {
    expect(isPubliclyVisible(page('published'), new Date())).toBe(true);
  });

  it('never shows a draft or a withdrawn page', () => {
    expect(isPubliclyVisible(page('draft'), start)).toBe(false);
    expect(isPubliclyVisible(page('withdrawn'), start)).toBe(false);
    expect(isPubliclyVisible(page('draft', start, end), new Date('2026-06-15T00:00:00Z'))).toBe(
      false,
    );
  });

  it('respects the dates at their edges', () => {
    const p = page('published', start, end);
    expect(isPubliclyVisible(p, new Date(start.getTime() - 1))).toBe(false);
    expect(isPubliclyVisible(p, start)).toBe(true);
    expect(isPubliclyVisible(p, new Date(end.getTime() - 1))).toBe(true);
    expect(isPubliclyVisible(p, end)).toBe(false);
    expect(isPubliclyVisible(p, new Date('2027-01-01T00:00:00Z'))).toBe(false);
  });

  it('works with only one date', () => {
    expect(isPubliclyVisible(page('published', start), new Date('2030-01-01T00:00:00Z'))).toBe(
      true,
    );
    expect(isPubliclyVisible(page('published', start), new Date('2026-01-01T00:00:00Z'))).toBe(
      false,
    );
    expect(isPubliclyVisible(page('published', null, end), new Date('2026-01-01T00:00:00Z'))).toBe(
      true,
    );
  });
});

describe('canViewPage', () => {
  it('compares the viewer role on the effective scope with the page role', () => {
    expect(canViewPage(null, { scopeIds: [], minRole: 'public' })).toBe(true);
    expect(canViewPage(null, { scopeIds: [], minRole: 'viewer' })).toBe(false);
    expect(canViewPage(viewer, { scopeIds: [], minRole: 'viewer' })).toBe(true);
    expect(canViewPage(viewer, { scopeIds: [], minRole: 'member' })).toBe(false);
    expect(canViewPage(editorA, { scopeIds: [A], minRole: 'editor' })).toBe(true);
    expect(canViewPage(editorA, { scopeIds: [B], minRole: 'editor' })).toBe(false);
  });

  it('lets someone who holds the role on any one of several scopes view the page', () => {
    expect(canViewPage(editorA, { scopeIds: [A, B], minRole: 'editor' })).toBe(true);
    expect(canViewPage(editorA, { scopeIds: [B, A], minRole: 'editor' })).toBe(true);
    expect(canViewPage(editorA, { scopeIds: [B], minRole: 'editor' })).toBe(false);
  });
});

describe('validateSlug', () => {
  it.each(['club', 'u13', 'a', 'equipe-1', 'a-b-c', 'x'.repeat(60)])('accepts %s', (slug) => {
    expect(validateSlug(slug, { atRoot: false })).toEqual({ valid: true });
  });

  it.each(['', 'Club', 'équipe', 'a--b', '-a', 'a-', 'a b', 'a_b', 'a/b', 'a.b', 'x'.repeat(61)])(
    'refuses %j',
    (slug) => {
      expect(validateSlug(slug, { atRoot: false })).toEqual({
        valid: false,
        reason: 'invalid_slug',
      });
    },
  );

  it.each(RESERVED_SLUGS.filter((slug) => !slug.includes('.')))(
    'reserves %s at the root only',
    (slug) => {
      expect(validateSlug(slug, { atRoot: true })).toEqual({
        valid: false,
        reason: 'reserved_slug',
      });
      expect(validateSlug(slug, { atRoot: false })).toEqual({ valid: true });
    },
  );

  it('refuses the file-like reserved slugs as malformed', () => {
    expect(validateSlug('sitemap.xml', { atRoot: true }).valid).toBe(false);
    expect(validateSlug('rss.xml', { atRoot: true }).valid).toBe(false);
  });
});

describe('normalizePagePath', () => {
  it.each([
    ['', ''],
    ['/', ''],
    ['club', 'club'],
    ['/club/', 'club'],
    ['/Club//Teams/U13/', 'club/teams/u13'],
  ])('turns %j into %j', (raw, expected) => {
    expect(normalizePagePath(raw)).toBe(expected);
  });
});
